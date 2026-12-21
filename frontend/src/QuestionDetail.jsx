import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { get, post } from './api';

function PredictionForm({ onSubmit }) {
  const [value, setValue] = useState(50);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    await onSubmit(value);
    setSubmitting(false);
  };

  return (
    <form onSubmit={handleSubmit}>
      <div className="mb-3">
        <label className="form-label" htmlFor="prediction">Your prediction (1-99%)</label>
        <input
          id="prediction"
          type="range"
          className="form-range"
          min="1"
          max="99"
          value={value}
          onChange={(e) => setValue(Number(e.target.value))}
        />
        <div className="text-center">
          <strong>{value}%</strong>
        </div>
      </div>
      <button type="submit" className="btn btn-success" disabled={submitting}>
        Submit Prediction
      </button>
      <div className="mt-3">
        <small className="text-muted">Note: You can only make one prediction per question.</small>
      </div>
    </form>
  );
}

function PredictionTable({ predictions, completed }) {
  if (predictions.length === 0) return <p>No predictions yet.</p>;

  return (
    <div className="table-responsive">
      <table className="table table-striped">
        <thead>
          <tr>
            <th>#</th>
            <th>User</th>
            <th>Prediction</th>
            <th>Timestamp</th>
            {completed && <th>Points</th>}
            {completed && <th>Reason</th>}
          </tr>
        </thead>
        <tbody>
          {predictions.map(({ username, value, timestamp, points, reason }, index) => (
            <tr key={index}>
              <td>{index + 1}</td>
              <td>{username}</td>
              <td>{value}%</td>
              <td>{new Date(timestamp).toLocaleString()}</td>
              {completed && <td>{points.toFixed(2)}</td>}
              {completed && <td>{reason}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function QuestionDetail({ user, onPointsChanged }) {
  const { id } = useParams();
  const [question, setQuestion] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      setQuestion(await get(`/questions/${id}`));
      setError(null);
    } catch (error) {
      setError(error.message);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handlePrediction = async (value) => {
    try {
      const { completed } = await post(`/questions/${id}/predict`, { value });
      if (completed) {
        onPointsChanged();
        alert('Your prediction was submitted and the question has ended! Points have been distributed.');
      }
    } catch (error) {
      alert(`Failed to submit prediction: ${error.message}`);
    }
    // Also after an error, which can mean that the question has ended meanwhile
    await load();
  };

  if (error) return <p className="text-danger">{error}</p>;
  if (!question) return <p>Loading question details...</p>;

  const { text, parameters, completed, predictions } = question;
  const ownPrediction = predictions.find(({ username }) => username === user.username);

  return (
    <>
      <Link to="/" className="btn btn-secondary mb-4">← Back to All Questions</Link>

      <div className="card mb-4">
        <div className="card-header d-flex justify-content-between align-items-center">
          <h2>{text}</h2>
          <span className={`badge ${completed ? 'bg-secondary' : 'bg-success'}`}>
            {completed ? 'Completed' : 'Active'}
          </span>
        </div>
        <div className="card-body">
          <h5>Parameters:</h5>
          <ul>
            <li><strong>R:</strong> {parameters.R} points (awarded to last {parameters.k} users)</li>
            <li><strong>k:</strong> {parameters.k} users (number of users who get R points)</li>
            <li><strong>α:</strong> {parameters.alpha} (probability question ends after each prediction)</li>
          </ul>

          {!completed && (
            <div className="card mb-4">
              <div className="card-header">
                <h4>Make a Prediction</h4>
              </div>
              <div className="card-body">
                {ownPrediction ? (
                  <>
                    <div className="alert alert-info">
                      <strong>You've already predicted:</strong> {ownPrediction.value}%
                    </div>
                    <p>You can only make one prediction per question.</p>
                  </>
                ) : (
                  <PredictionForm onSubmit={handlePrediction} />
                )}
              </div>
            </div>
          )}

          <h4>Predictions</h4>
          <PredictionTable predictions={predictions} completed={completed} />

          {completed && (
            <div className="alert alert-info mt-4">
              <h5>Question Completed</h5>
              <p>Final prediction value: <strong>{predictions.at(-1)?.value}%</strong></p>
              <p className="mb-0">Points have been distributed to all participants.</p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
