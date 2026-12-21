import { useCallback, useEffect, useState } from 'react';
import { Link, Route, Routes } from 'react-router';
import { get, post } from './api';
import AuthPage from './AuthPage';
import FAQ from './FAQ';
import Home from './Home';
import QuestionDetail from './QuestionDetail';

function Header({ user, onLogout }) {
  return (
    <header className="d-flex flex-wrap gap-2 justify-content-between align-items-center mb-4">
      <h1>
        <Link to="/" className="text-reset text-decoration-none">Prediction Platform</Link>
      </h1>
      <div>
        {user && (
          <span className="me-3">
            {user.username}: {user.points.toFixed(2)} points
          </span>
        )}
        <Link to="/faq" className="btn btn-info btn-sm me-2">FAQ</Link>
        {user && (
          <button onClick={onLogout} className="btn btn-outline-secondary btn-sm">Logout</button>
        )}
      </div>
    </header>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const refreshUser = useCallback(async () => {
    try {
      setUser(await get('/users/points'));
      setError(null);
    } catch (error) {
      if (error.status === 401) setUser(null); // not logged in, that's okay
      else setError(error.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const handleLogout = async () => {
    try {
      await post('/logout');
      setUser(null);
    } catch (error) {
      alert(`Logout failed: ${error.message}`);
    }
  };

  // Pages that need a user show the login form in place, so that a shared link
  // to a question still leads to that question after logging in.
  const requireUser = (page) => {
    if (loading) return <p>Loading...</p>;
    if (error) return <p className="text-danger">{error}</p>;
    return user ? page : <AuthPage onLogin={setUser} />;
  };

  return (
    <div className="container mt-4">
      <Header user={user} onLogout={handleLogout} />
      <Routes>
        <Route path="/" element={requireUser(<Home user={user} />)} />
        <Route
          path="/questions/:id"
          element={requireUser(<QuestionDetail user={user} onPointsChanged={refreshUser} />)}
        />
        <Route path="/faq" element={<FAQ />} />
        <Route path="*" element={<p>Page not found.</p>} />
      </Routes>
    </div>
  );
}
