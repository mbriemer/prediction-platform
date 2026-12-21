import path from 'node:path';
import bcrypt from 'bcrypt';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import session from 'express-session';
import mongoose from 'mongoose';
import { Question, User } from './models.js';
import { scoreQuestion, totalPoints } from './scoring.js';

// A question also ends when it reaches this many predictions.
const MAX_PREDICTIONS = 100;
const DAY = 24 * 60 * 60 * 1000;

/** An error whose message is meant for the user. */
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ===== MIDDLEWARE =====

// Loads the user on every request, so that revoking admin rights or deleting a
// user takes effect immediately instead of when their session expires.
async function requireUser(req, res, next) {
  const user = req.session.userId && (await User.findById(req.session.userId));
  if (!user) throw new HttpError(401, 'Login required');
  req.user = user;
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user.isAdmin) throw new HttpError(403, 'Admin access required');
  next();
}

// Keyed by username rather than IP address, because behind a hosting provider's
// proxies many users can appear to share one address.
const limitFailedLogins = () =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => readCredentials(req.body).username,
    message: { error: 'Too many failed logins, please try again in 15 minutes' },
  });

// ===== HELPERS =====

// Insisting on strings matters: an object such as {"$gt": ""} would otherwise
// be interpreted as a MongoDB query operator.
function readCredentials(body) {
  const { username, password } = body ?? {};
  if (typeof username !== 'string' || typeof password !== 'string') {
    throw new HttpError(400, 'Username and password are required');
  }
  return { username: username.trim(), password };
}

function readQuestion(body) {
  const { text, R, k, alpha } = body ?? {};
  if (typeof text !== 'string' || !text.trim() || text.length > 500) {
    throw new HttpError(400, 'Question text must be between 1 and 500 characters');
  }
  if (!Number.isFinite(R) || R <= 0) throw new HttpError(400, 'R must be a positive number');
  if (!Number.isInteger(k) || k < 1) throw new HttpError(400, 'k must be a positive whole number');
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    throw new HttpError(400, 'Alpha must be between 0 and 1');
  }
  return { text: text.trim(), parameters: { R, k, alpha } };
}

// Points are always derived from the completed questions instead of being stored
// on the user, so they cannot get out of sync with what the question pages show.
async function loadTotalPoints(filter = {}) {
  return totalPoints(await Question.find({ ...filter, completed: true }).lean());
}

async function describeUser(user) {
  const points = await loadTotalPoints({ 'predictions.user': user._id });
  return {
    username: user.username,
    isAdmin: user.isAdmin,
    points: points.get(user.id) ?? 0,
  };
}

async function submitPrediction({ questionId, userId, value, random }) {
  // If somebody else's prediction is saved between our load and our save, save()
  // throws a VersionError. Start over then, as the question might have ended.
  for (;;) {
    const question = await Question.findById(questionId);
    if (!question || !question.isActive || question.completed) {
      throw new HttpError(400, 'Question is not active');
    }
    if (question.predictions.some((prediction) => prediction.user.equals(userId))) {
      throw new HttpError(400, 'You have already made a prediction for this question');
    }

    question.predictions.push({ user: userId, value });
    question.completed =
      random() < question.parameters.alpha || question.predictions.length >= MAX_PREDICTIONS;

    try {
      await question.save();
      return question;
    } catch (error) {
      if (!(error instanceof mongoose.Error.VersionError)) throw error;
    }
  }
}

// ===== APP =====

/**
 * @param sessionSecret Signs the session cookies
 * @param sessionStore  express-session store
 * @param secureCookies Only send cookies over HTTPS
 * @param frontendDir   Built frontend to serve; leave out to serve only the API
 * @param random        Decides whether a question ends; tests replace it
 */
export function createApp({
  sessionSecret,
  sessionStore,
  secureCookies = false,
  frontendDir,
  random = Math.random,
}) {
  const app = express();
  app.disable('x-powered-by');

  // The hosting provider terminates HTTPS and forwards plain HTTP. Without this,
  // express-session thinks the connection is insecure and never sets its cookie.
  app.set('trust proxy', 1);

  const api = express.Router();
  api.param('id', (req, res, next, id) => {
    next(mongoose.isObjectIdOrHexString(id) ? undefined : new HttpError(404, 'Question not found'));
  });

  api.use(express.json());
  api.use(
    session({
      secret: sessionSecret,
      store: sessionStore,
      resave: false,
      saveUninitialized: false,
      cookie: { secure: secureCookies, sameSite: 'lax', maxAge: 30 * DAY },
    }),
  );

  // ----- Accounts -----

  api.post('/register', async (req, res) => {
    const { username, password } = readCredentials(req.body);
    if (username.length < 1 || username.length > 30) {
      throw new HttpError(400, 'Username must be between 1 and 30 characters');
    }
    // bcrypt ignores everything after 72 bytes
    if (password.length < 8 || Buffer.byteLength(password) > 72) {
      throw new HttpError(400, 'Password must be between 8 and 72 characters');
    }

    try {
      await User.create({ username, password: await bcrypt.hash(password, 10) });
    } catch (error) {
      if (error.code === 11000) throw new HttpError(400, 'Username already exists');
      throw error;
    }
    res.status(201).json({ message: 'User registered successfully' });
  });

  api.post('/login', limitFailedLogins(), async (req, res) => {
    const { username, password } = readCredentials(req.body);
    const user = await User.findOne({ username });
    if (!user || !(await bcrypt.compare(password, user.password))) {
      throw new HttpError(400, 'Invalid credentials');
    }

    // Use a fresh session id, so that one planted before the login is worthless
    await new Promise((resolve, reject) => {
      req.session.regenerate((error) => (error ? reject(error) : resolve()));
    });
    req.session.userId = user.id;
    res.json({ user: await describeUser(user) });
  });

  api.post('/logout', (req, res, next) => {
    req.session.destroy((error) => {
      if (error) return next(error);
      res.clearCookie('connect.sid').json({ message: 'Logout successful' });
    });
  });

  api.get('/users/points', requireUser, async (req, res) => {
    res.json(await describeUser(req.user));
  });

  api.get('/leaderboard', requireUser, async (req, res) => {
    const [users, points] = await Promise.all([
      User.find().select('username').lean(),
      loadTotalPoints(),
    ]);
    const ranking = users
      .map(({ _id, username }) => ({ _id, username, points: points.get(String(_id)) ?? 0 }))
      .sort((a, b) => b.points - a.points);
    res.json(ranking.slice(0, 10));
  });

  // ----- Questions -----

  api.post('/questions', requireUser, requireAdmin, async (req, res) => {
    const question = await Question.create(readQuestion(req.body));
    res.status(201).json({ _id: question._id });
  });

  api.get('/questions', requireUser, async (req, res) => {
    // Open questions first, then the newest ones
    const questions = await Question.find({ isActive: true }).sort({ completed: 1, _id: -1 }).lean();
    res.json(
      questions.map(({ _id, text, parameters, completed, predictions }) => ({
        _id,
        text,
        parameters,
        completed,
        predictionCount: predictions.length,
        userHasPredicted: predictions.some(({ user }) => req.user._id.equals(user)),
      })),
    );
  });

  api.get('/questions/:id', requireUser, async (req, res) => {
    const question = await Question.findById(req.params.id)
      .populate('predictions.user', 'username')
      .lean();
    if (!question) throw new HttpError(404, 'Question not found');

    const { _id, text, parameters, completed, predictions } = question;
    const scores = completed ? scoreQuestion(question) : [];
    res.json({
      _id,
      text,
      parameters,
      completed,
      predictions: predictions.map(({ user, value, timestamp }, i) => ({
        username: user?.username ?? '[deleted user]',
        value,
        timestamp,
        ...scores[i], // points and reason, once the question is completed
      })),
    });
  });

  api.post('/questions/:id/predict', requireUser, async (req, res) => {
    const value = req.body?.value;
    if (!Number.isInteger(value) || value < 1 || value > 99) {
      throw new HttpError(400, 'Prediction must be a whole number between 1 and 99');
    }
    const question = await submitPrediction({
      questionId: req.params.id,
      userId: req.user._id,
      value,
      random,
    });
    res.json({ completed: question.completed });
  });

  api.use((req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.use('/api', api);

  // ----- Frontend -----

  if (frontendDir) {
    app.use(express.static(frontendDir));
    // Every other path is a page of the single-page app, e.g. /questions/123
    app.get('/{*path}', (req, res) => {
      res.sendFile(path.join(frontendDir, 'index.html'));
    });
  }

  // Express recognizes error handlers by their four parameters
  app.use((error, req, res, _next) => {
    // Errors from Express itself, e.g. for malformed JSON, also have a 4xx status
    if (error.status >= 400 && error.status < 500) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error(error);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
