import { useId, useState } from 'react';
import { post } from './api';

function CredentialsForm({ title, buttonClass, newAccount = false, onSubmit }) {
  const id = useId();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await onSubmit({ username, password });
      setUsername('');
      setPassword('');
    } catch (error) {
      alert(`${title} failed: ${error.message}`);
    }
  };

  return (
    <div className="col-md-6 mb-4">
      <h2>{title}</h2>
      <form onSubmit={handleSubmit}>
        <div className="mb-3">
          <label className="form-label" htmlFor={`${id}-username`}>Username</label>
          <input
            id={`${id}-username`}
            type="text"
            className="form-control"
            autoComplete="username"
            maxLength={newAccount ? 30 : undefined}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />
        </div>
        <div className="mb-3">
          <label className="form-label" htmlFor={`${id}-password`}>Password</label>
          <input
            id={`${id}-password`}
            type="password"
            className="form-control"
            autoComplete={newAccount ? 'new-password' : 'current-password'}
            minLength={newAccount ? 8 : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          {newAccount && <div className="form-text">At least 8 characters</div>}
        </div>
        <button type="submit" className={`btn ${buttonClass}`}>{title}</button>
      </form>
    </div>
  );
}

export default function AuthPage({ onLogin }) {
  const handleLogin = async (credentials) => {
    const { user } = await post('/login', credentials);
    onLogin(user);
  };

  const handleRegister = async (credentials) => {
    await post('/register', credentials);
    alert('Registration successful! You can now log in.');
  };

  return (
    <div className="row">
      <CredentialsForm title="Login" buttonClass="btn-primary" onSubmit={handleLogin} />
      <CredentialsForm
        title="Register"
        buttonClass="btn-success"
        newAccount
        onSubmit={handleRegister}
      />
    </div>
  );
}
