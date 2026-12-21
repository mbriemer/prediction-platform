import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  password: { type: String, required: true }, // bcrypt hash
  isAdmin: { type: Boolean, default: false },
});

const questionSchema = new mongoose.Schema(
  {
    text: { type: String, required: true },
    isActive: { type: Boolean, default: true }, // set to false in the database to hide a question
    parameters: {
      R: { type: Number, required: true }, // Points for each of the last k users
      k: { type: Number, required: true }, // Number of users who get R points
      alpha: { type: Number, required: true }, // Probability of ending after each prediction
    },
    predictions: [
      {
        user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        value: { type: Number, min: 1, max: 99 },
        timestamp: { type: Date, default: Date.now },
      },
    ],
    completed: { type: Boolean, default: false },
  },
  // save() fails with a VersionError if the document changed since it was loaded.
  // Submitting a prediction relies on this, see submitPrediction in app.js.
  { optimisticConcurrency: true },
);

export const User = mongoose.model('User', userSchema);
export const Question = mongoose.model('Question', questionSchema);
