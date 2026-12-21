try {
  // Does not override variables that are already set
  process.loadEnvFile(new URL('.env', import.meta.url));
} catch (error) {
  if (error.code !== 'ENOENT') throw error; // the file is optional
}

const isProduction = process.env.NODE_ENV === 'production';

// Development gets a working default; in production a missing value is a
// deployment mistake, and falling back would be unsafe (this repo is public, so
// a default session secret would let anyone forge a login).
function setting(name, developmentDefault) {
  const value = process.env[name];
  if (value) return value;
  if (isProduction) throw new Error(`Environment variable ${name} must be set in production`);
  return developmentDefault;
}

export default {
  isProduction,
  port: process.env.PORT || 3000,
  mongoUri: setting('MONGODB_URI', 'mongodb://127.0.0.1:27017/prediction-platform'),
  sessionSecret: setting('SESSION_SECRET', 'development-only-secret'),
};
