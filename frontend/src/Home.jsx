import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { get } from './api';
import CreateQuestionForm from './CreateQuestionForm';

function QuestionListItem({ question }) {
  const { R, k, alpha } = question.parameters;
  return (
    <div className="list-group-item">
      <div className="d-flex w-100 justify-content-between">
        <h5 className="mb-1">{question.text}</h5>
        <small className="text-nowrap ms-2">{question.predictionCount} predictions</small>
      </div>
      <p className="mb-1">
        Parameters: R={R}, k={k}, α={alpha}
      </p>
      <div className="d-flex justify-content-between align-items-center mt-2">
        <div>
          {question.completed ? (
            <span className="badge bg-secondary me-2">Completed</span>
          ) : (
            <span className="badge bg-success me-2">Active</span>
          )}
          {question.userHasPredicted && <span className="badge bg-info me-2">You predicted</span>}
        </div>
        <Link to={`/questions/${question._id}`} className="btn btn-primary btn-sm">
          View Details
        </Link>
      </div>
    </div>
  );
}

function Leaderboard({ users }) {
  return (
    <table className="table table-striped">
      <thead>
        <tr>
          <th>Rank</th>
          <th>User</th>
          <th>Points</th>
        </tr>
      </thead>
      <tbody>
        {users.map(({ _id, username, points }, index) => (
          <tr key={_id}>
            <td>{index + 1}</td>
            <td>{username}</td>
            <td>{points.toFixed(2)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Home({ user }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const [questions, leaderboard] = await Promise.all([get('/questions'), get('/leaderboard')]);
      setData({ questions, leaderboard });
      setError(null);
    } catch (error) {
      setError(error.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <p className="text-danger">{error}</p>;
  if (!data) return <p>Loading...</p>;

  return (
    <>
      {user.isAdmin && <CreateQuestionForm onCreated={load} />}
      <div className="row">
        <div className="col-md-7">
          <h3>Questions</h3>
          {data.questions.length === 0 ? (
            <p>No questions available.</p>
          ) : (
            <div className="list-group mb-4">
              {data.questions.map((question) => (
                <QuestionListItem key={question._id} question={question} />
              ))}
            </div>
          )}
        </div>
        <div className="col-md-5">
          <h3>Leaderboard</h3>
          <Leaderboard users={data.leaderboard} />
        </div>
      </div>
    </>
  );
}
