An implementation of a self-resolving prediction platform as described in [Self-Resolving Prediction Markets for Unverifiable Outcomes](https://arxiv.org/abs/2306.04305) by Srinivasan, Karger, and Chen. Also an experiment in heavily coding with AI.

# Setup

## Prerequisites
- Node.js 22 (22.22 or later) or 24
- MongoDB

## Installation

1. Clone the repository and install the dependencies:
   ```
   git clone https://github.com/mbriemer/prediction-platform.git
   cd prediction-platform
   npm install
   ```

2. Start MongoDB:
   ```
   mongod
   ```

3. Start the servers, each in its own terminal:
   ```
   npm run dev:backend
   npm run dev:frontend
   ```

4. Access the application at http://localhost:3001

## Creating an admin

Only admins can create questions. Register an account on the website, then set `isAdmin` to `true` for it in the `users` collection. You can do this in the Atlas web interface, or with `mongosh <connection string>`:

```
db.users.updateOne({ username: "your-username" }, { $set: { isAdmin: true } })
```

## Other commands

```
npm test        # needs a running MongoDB, uses its own temporary database
npm run lint
npm run build && npm start    # serve everything from http://localhost:3000, as in production
```

# Configuration

Questions have three key parameters:
- **R**: Points awarded to last k users
- **k**: Number of users who receive R points
- **alpha**: Probability of question ending after each prediction

The environment variables for the server are listed in [backend/.env.example](backend/.env.example).

# Deployment

The backend serves the built frontend, so the whole application is a single web service plus a MongoDB database. [render.yaml](render.yaml) describes it for [Render](https://render.com):

1. Create a free cluster on [MongoDB Atlas](https://www.mongodb.com/atlas) with a database user, and allow access from anywhere (`0.0.0.0/0`) under Network Access.
2. In Render, choose New → Blueprint and select this repository. When asked for `MONGODB_URI`, enter the Atlas connection string, including the database name: `mongodb+srv://<username>:<password>@<cluster>.mongodb.net/prediction-platform`

Any other host for Node.js applications works too: install with `npm ci --include=dev`, build with `npm run build`, start with `npm start`, and set the variables from `.env.example`.

# Code structure

- `backend/scoring.js`: the scoring rule from the paper
- `backend/app.js`: the API
- `backend/models.js`: the database schema
- `frontend/src/`: the React application, one file per page
