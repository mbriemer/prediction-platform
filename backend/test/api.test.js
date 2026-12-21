// These tests need a running MongoDB. They use a database of their own, which is
// deleted afterwards.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import MongoStore from 'connect-mongo';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { Question, User } from '../models.js';
import { crossEntropyScore } from '../scoring.js';

const MONGODB_URI = process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017';
const PASSWORD = 'correct horse';

let server;
let randomNumber = 0.99; // below a question's alpha, the question ends

before(async () => {
  await mongoose.connect(MONGODB_URI, {
    dbName: `prediction-platform-test-${process.pid}`,
    serverSelectionTimeoutMS: 3000,
  });
  await User.init();
  const app = createApp({
    sessionSecret: 'test',
    sessionStore: MongoStore.create({
      client: mongoose.connection.getClient(),
      dbName: mongoose.connection.name,
    }),
    secureCookies: true,
    random: () => randomNumber,
  });
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
});

after(async () => {
  server?.close();
  if (mongoose.connection.readyState === mongoose.ConnectionStates.connected) {
    await mongoose.connection.dropDatabase();
  }
  await mongoose.disconnect();
});

/** A browser: remembers its session cookie, and reaches the app through an HTTPS proxy. */
class Client {
  cookie = '';

  async request(method, path, body) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-Proto': 'https',
        Cookie: this.cookie,
      },
      body: body === undefined || typeof body === 'string' ? body : JSON.stringify(body),
    });
    this.setCookie = response.headers.get('set-cookie');
    if (this.setCookie) this.cookie = this.setCookie.split(';')[0];
    return { status: response.status, body: await response.json() };
  }

  get = (path) => this.request('GET', path);
  post = (path, body) => this.request('POST', path, body);
}

let userCount = 0;

async function loggedInClient({ isAdmin = false } = {}) {
  const client = new Client();
  client.username = `user${++userCount}`;
  const credentials = { username: client.username, password: PASSWORD };
  assert.equal((await client.post('/register', credentials)).status, 201);
  if (isAdmin) await User.updateOne({ username: client.username }, { isAdmin });
  assert.equal((await client.post('/login', credentials)).status, 200);
  return client;
}

const loggedInClients = (n) => Promise.all(Array.from({ length: n }, () => loggedInClient()));

async function createQuestion(parameters) {
  const { id } = await Question.create({
    text: 'Will it work?',
    parameters: { R: 10, k: 1, alpha: 0.5, ...parameters },
  });
  return id;
}

async function predict(client, questionId, value, { ends = false } = {}) {
  randomNumber = ends ? 0 : 0.99;
  return client.post(`/questions/${questionId}/predict`, { value });
}

// ===== Accounts =====

test('logging in sets a secure cookie behind an HTTPS proxy', async () => {
  const client = await loggedInClient();
  assert.match(client.setCookie, /HttpOnly/);
  assert.match(client.setCookie, /Secure/);
  assert.match(client.setCookie, /SameSite=Lax/);
  const { status, body } = await client.get('/users/points');
  assert.equal(status, 200);
  assert.deepEqual(body, { username: client.username, isAdmin: false, points: 0 });
});

test('logging out ends the session', async () => {
  const client = await loggedInClient();
  const { cookie } = client;
  await client.post('/logout');
  client.cookie = cookie; // even if somebody kept the cookie
  assert.equal((await client.get('/users/points')).status, 401);
});

test('registration rejects invalid input', async () => {
  const client = new Client();
  for (const credentials of [
    undefined,
    {},
    { username: 'someone' },
    { username: '   ', password: PASSWORD },
    { username: 'x'.repeat(31), password: PASSWORD },
    { username: 'someone', password: 'short' },
    { username: 'someone', password: 'x'.repeat(73) },
    { username: { $gt: '' }, password: PASSWORD },
  ]) {
    assert.equal((await client.post('/register', credentials)).status, 400);
  }
});

test('nobody can register as an admin', async () => {
  const client = new Client();
  await client.post('/register', { username: 'sneaky', password: PASSWORD, isAdmin: true });
  assert.equal((await User.findOne({ username: 'sneaky' })).isAdmin, false);
});

test('a username can only be taken once, even simultaneously', async () => {
  const credentials = { username: 'popular', password: PASSWORD };
  const responses = await Promise.all(
    Array.from({ length: 5 }, () => new Client().post('/register', credentials)),
  );
  assert.deepEqual(responses.map(({ status }) => status).sort(), [201, 400, 400, 400, 400]);
  assert.equal(await User.countDocuments({ username: 'popular' }), 1);
});

test('login rejects MongoDB operators', async () => {
  await loggedInClient();
  const credentials = { username: { $gt: '' }, password: PASSWORD };
  assert.equal((await new Client().post('/login', credentials)).status, 400);
});

test('login is blocked after too many failures, but only for that user', async () => {
  const [victim, other] = await loggedInClients(2);
  const attempt = ({ username }, password) => new Client().post('/login', { username, password });
  for (let i = 0; i < 10; i++) {
    assert.equal((await attempt(victim, 'wrong password')).status, 400);
  }
  assert.equal((await attempt(victim, PASSWORD)).status, 429);
  assert.equal((await attempt(other, PASSWORD)).status, 200);
});

test('everything but registering and logging in requires a login', async () => {
  const id = await createQuestion();
  const client = new Client();
  for (const path of ['/users/points', '/leaderboard', '/questions', `/questions/${id}`]) {
    assert.equal((await client.get(path)).status, 401, path);
  }
  assert.equal((await predict(client, id, 50)).status, 401);
});

// ===== Questions =====

test('only admins can create questions, and losing the rights has immediate effect', async () => {
  const question = { text: 'New?', R: 10, k: 3, alpha: 0.2 };
  const user = await loggedInClient();
  assert.equal((await user.post('/questions', question)).status, 403);

  const admin = await loggedInClient({ isAdmin: true });
  assert.equal((await admin.post('/questions', question)).status, 201);
  await User.updateOne({ username: admin.username }, { isAdmin: false });
  assert.equal((await admin.post('/questions', question)).status, 403);
});

test('questions with invalid parameters are rejected', async () => {
  const admin = await loggedInClient({ isAdmin: true });
  for (const invalid of [
    { text: ' ' },
    { R: 0 },
    { R: '10' },
    { k: 0 },
    { k: 1.5 },
    { alpha: 0 },
    { alpha: 1 },
    { alpha: null },
  ]) {
    const question = { text: 'New?', R: 10, k: 3, alpha: 0.2, ...invalid };
    const { status } = await admin.post('/questions', question);
    assert.equal(status, 400, JSON.stringify(invalid));
  }
});

test('unknown questions and paths are not found', async () => {
  const client = await loggedInClient();
  assert.equal((await client.get('/questions/nonsense')).status, 404);
  assert.equal((await client.get(`/questions/${new mongoose.Types.ObjectId()}`)).status, 404);
  assert.equal((await client.get('/nonsense')).status, 404);
});

test('malformed JSON is a client error', async () => {
  assert.equal((await new Client().post('/login', '{"username":')).status, 400);
});

test('the question list shows which questions the user has predicted on', async () => {
  const [a, b] = await loggedInClients(2);
  const id = await createQuestion();
  await predict(a, id, 70);
  const find = async (client) => (await client.get('/questions')).body.find((q) => q._id === id);
  assert.equal((await find(a)).userHasPredicted, true);
  assert.equal((await find(b)).userHasPredicted, false);
  assert.equal((await find(b)).predictionCount, 1);
});

// ===== Predictions =====

test('predictions must be whole numbers from 1 to 99', async () => {
  const client = await loggedInClient();
  const id = await createQuestion();
  for (const value of [0, 100, 50.5, '50', null, undefined]) {
    assert.equal((await predict(client, id, value)).status, 400, String(value));
  }
});

test('points shown for a question equal the points awarded', async () => {
  const [a, b, c] = await loggedInClients(3);
  const id = await createQuestion({ R: 10, k: 1 });
  await predict(a, id, 90);
  await predict(b, id, 50);

  const running = (await a.get(`/questions/${id}`)).body;
  assert.equal(running.completed, false);
  assert.ok(running.predictions.every((prediction) => !('points' in prediction)));
  assert.equal((await a.get('/users/points')).body.points, 0);

  assert.deepEqual((await predict(c, id, 90, { ends: true })).body, { completed: true });

  const expected = [crossEntropyScore(90, 90, 50), crossEntropyScore(90, 50, 90), 10];
  const { predictions } = (await a.get(`/questions/${id}`)).body;
  const { body: leaderboard } = await a.get('/leaderboard');
  for (const [i, client] of [a, b, c].entries()) {
    assert.equal(predictions[i].username, client.username);
    assert.equal(predictions[i].points, expected[i]);
    assert.equal((await client.get('/users/points')).body.points, expected[i]);
  }
  assert.equal(leaderboard.find(({ username }) => username === c.username).points, 10);
  assert.ok(leaderboard.every(({ points }, i) => i === 0 || points <= leaderboard[i - 1].points));

  const late = await loggedInClient();
  assert.equal((await predict(late, id, 50)).status, 400);
});

test('a user can only predict once, even simultaneously', async () => {
  const client = await loggedInClient();
  const id = await createQuestion();
  const responses = await Promise.all(Array.from({ length: 8 }, () => predict(client, id, 70)));
  assert.equal(responses.filter(({ status }) => status === 200).length, 1);
  assert.equal((await Question.findById(id)).predictions.length, 1);
});

test('simultaneous predictions by different users are all counted', async () => {
  const clients = await loggedInClients(8);
  const id = await createQuestion();
  const responses = await Promise.all(clients.map((client) => predict(client, id, 70)));
  assert.ok(responses.every(({ status }) => status === 200));
  assert.equal((await Question.findById(id)).predictions.length, 8);
});

test('nobody can predict anymore while a question is ending', async () => {
  const clients = await loggedInClients(5);
  const id = await createQuestion();
  await Promise.all(clients.map((client) => predict(client, id, 70, { ends: true })));
  assert.equal((await Question.findById(id)).predictions.length, 1);
});

test('a question still works after one of its users was deleted', async () => {
  const [a, b] = await loggedInClients(2);
  const id = await createQuestion();
  await predict(a, id, 60);
  await predict(b, id, 70, { ends: true });
  await User.deleteOne({ username: a.username });
  assert.equal((await a.get('/users/points')).status, 401);
  const { status, body } = await b.get(`/questions/${id}`);
  assert.equal(status, 200);
  assert.equal(body.predictions[0].username, '[deleted user]');
});
