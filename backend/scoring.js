// Scoring from "Self-Resolving Prediction Markets for Unverifiable Outcomes"
// (Srinivasan, Karger & Chen, https://arxiv.org/abs/2306.04305).
//
// When a question ends, the last k users get a flat R points. Everybody before
// them is paid by the cross-entropy market scoring rule: how much closer did
// their prediction move the market to the final prediction, compared to the
// prediction right before theirs?

// The market's starting point, which the first prediction is compared to.
const INITIAL_PREDICTION = 50;

/**
 * S(r, q_t, q_{t-1}) = Σ_i r_i · log(q_t,i / q_{t-1},i) for a yes/no question.
 *
 * All arguments are percentages from 1 to 99, so the logarithms are finite.
 * Positive if `prediction` is a better forecast of `reference` than `previous`.
 */
export function crossEntropyScore(reference, prediction, previous) {
  const r = reference / 100;
  const q = prediction / 100;
  const p = previous / 100;
  return r * Math.log(q / p) + (1 - r) * Math.log((1 - q) / (1 - p));
}

/** Returns `{ points, reason }` for every prediction of a completed question, in order. */
export function scoreQuestion({ predictions, parameters: { R, k } }) {
  const finalPrediction = predictions.at(-1)?.value;

  return predictions.map(({ value }, i) => {
    if (i >= predictions.length - k) {
      return { points: R, reason: `Last ${k} users bonus` };
    }
    const previous = i > 0 ? predictions[i - 1].value : INITIAL_PREDICTION;
    return {
      points: crossEntropyScore(finalPrediction, value, previous),
      reason: 'Cross-entropy score',
    };
  });
}

/** Adds up every user's points. Returns a Map from user id (string) to points. */
export function totalPoints(completedQuestions) {
  const totals = new Map();
  for (const question of completedQuestions) {
    scoreQuestion(question).forEach(({ points }, i) => {
      const userId = String(question.predictions[i].user);
      totals.set(userId, (totals.get(userId) ?? 0) + points);
    });
  }
  return totals;
}
