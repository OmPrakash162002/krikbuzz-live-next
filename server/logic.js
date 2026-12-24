export const BUCKETS = ['0-5', '6-10', '11+'];
export const bucketOf = runs => BUCKETS[runs <= 5 ? 0 : runs <= 10 ? 1 : 2];
export const points = (guess, actual) => [10, 3, 0][Math.abs(BUCKETS.indexOf(guess) - BUCKETS.indexOf(actual))];
export const overs = legal => `${Math.floor(legal / 6)}.${legal % 6}`;
export const scorecard = b => b ? { innings: b.innings, runs: b.score, wickets: b.wickets, overs: overs(b.legal),
  runRate: b.legal ? +(b.score * 6 / b.legal).toFixed(2) : 0, lastSeq: b.seq }
  : { innings: 1, runs: 0, wickets: 0, overs: '0.0', runRate: 0, lastSeq: 0 };
export function stats(balls) {
  const bat = {}, wk = {};
  for (const b of balls) {
    bat[b.batter] = (bat[b.batter] || 0) + b.offBat;
    if (b.wicket) wk[b.bowler] = (wk[b.bowler] || 0) + 1;
  }
  return { bat, wk, sixes: balls.filter(b => b.offBat === 6).length };
}
