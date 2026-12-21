import { useState } from 'react';
import { post } from './api';

const DEFAULTS = { text: '', R: '10', k: '3', alpha: '0.2' };

function Field({ label, ...inputProps }) {
  return (
    <label className="form-label w-100">
      {label}
      <input className="form-control mt-2" required {...inputProps} />
    </label>
  );
}

export default function CreateQuestionForm({ onCreated }) {
  // Numbers are kept as strings while editing, so that the fields can be cleared
  const [values, setValues] = useState(DEFAULTS);

  const field = (name) => ({
    value: values[name],
    onChange: (e) => setValues({ ...values, [name]: e.target.value }),
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await post('/questions', {
        text: values.text,
        R: Number(values.R),
        k: Number(values.k),
        alpha: Number(values.alpha),
      });
      setValues(DEFAULTS);
      onCreated();
    } catch (error) {
      alert(`Failed to create question: ${error.message}`);
    }
  };

  return (
    <div className="card mb-4">
      <div className="card-header">
        <h3>Create New Question (Admin)</h3>
      </div>
      <div className="card-body">
        <form onSubmit={handleSubmit}>
          <Field label="Question Text" type="text" maxLength={500} {...field('text')} />
          <div className="row">
            <div className="col-md-4 mb-3">
              <Field
                label="R (Points for last k users)"
                type="number"
                min="0"
                step="any"
                {...field('R')}
              />
            </div>
            <div className="col-md-4 mb-3">
              <Field
                label="k (Number of users to reward)"
                type="number"
                min="1"
                step="1"
                {...field('k')}
              />
            </div>
            <div className="col-md-4 mb-3">
              <Field
                label="Alpha (End probability)"
                type="number"
                min="0"
                max="1"
                step="any"
                {...field('alpha')}
              />
            </div>
          </div>
          <button type="submit" className="btn btn-primary">Create Question</button>
        </form>
      </div>
    </div>
  );
}
