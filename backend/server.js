import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import MongoStore from 'connect-mongo';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import config from './config.js';
import { User } from './models.js';

const frontendDir = fileURLToPath(new URL('../frontend/dist', import.meta.url));

// If this fails, the process exits with an error and the host can restart it,
// rather than accepting requests it cannot answer.
await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 10_000 });
await User.init(); // make sure the unique index on usernames exists

const app = createApp({
  sessionSecret: config.sessionSecret,
  sessionStore: MongoStore.create({
    client: mongoose.connection.getClient(),
    dbName: mongoose.connection.name,
    touchAfter: 24 * 60 * 60, // extend a session at most once a day (in seconds)
  }),
  secureCookies: config.isProduction,
  frontendDir: existsSync(frontendDir) ? frontendDir : undefined,
});

app.listen(config.port, (error) => {
  if (error) throw error;
  console.log(`Server running on http://localhost:${config.port}`);
});
