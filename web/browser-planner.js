// Public starter mode. The Python build solves the Bellman table once.
// Each visitor replays their own reviews and compares days on their device.
function browserForecast({word, history, method, override, goal}) {
  const {grid, cost, target, base, minRecall, costs, increment} = memoryPolicy;
  const suggested = word.toLowerCase() === "serendipity" ? 7 : 6;
  const band = override ?? suggested;
  const initial = -1 / Math.log2(Math.max(.925 - .05 * band, .025));
  let difficulty = band, half = initial;
  const harder = d => Math.min(cost.length, d + increment);

  function outcomes(days) {
    const q = -Math.expm1(-Math.LN2 * days / half);
    const yes = half * (1 + Math.exp(3.81) * difficulty ** (-.534) *
      half ** (-.127) * q ** .97);
    const no = Math.exp(-.041) * difficulty ** (-.041) * half ** .377 * q ** (-.227);
    return {p: 1 - q, yes, no};
  }

  const trace = history.map(({days, recalled}) => {
    if (!(days > 0 && days <= 36500)) throw Error("Invalid review gap");
    const {p, yes, no} = outcomes(days);
    const capped = days < 1 && !recalled && no > half;
    if (!recalled) difficulty = harder(difficulty);
    if (!capped) half = recalled ? yes : no;
    return {d: difficulty, h: half, probability: p, capped};
  });
  const common = {word, band, suggested, source: "starter", method, half,
    capped: trace.some(step => step.capped)};
  if (method === "threshold") {
    return {...common, fit: null, steps: 0, stats: {}, interval: -half * Math.log2(goal / 100)};
  }

  // Round successor states down, keeping the current state at full precision.
  function future(d, h) {
    let lo = 0, hi = grid.length;
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (grid[mid] <= h) lo = mid;
      else hi = mid;
    }
    return {half: h, grid: grid[lo], future: cost[d - 1][lo]};
  }

  const lapse = harder(difficulty);
  const plan = {...common, initial, difficulty, lapse_difficulty: lapse, trace, target,
    costs, base, grid_size: grid.length, candidates: [], interval: null, seconds: 0};
  if (half >= target) return plan;
  const last = Math.max(1, Math.round(-Math.log2(minRecall) * half));
  for (let day = 1; day <= last; day++) {
    const {p, yes, no} = outcomes(day);
    const success = future(difficulty, yes), failure = future(lapse, no);
    const seconds = p * (costs[0] + success.future) + (1 - p) * (costs[1] + failure.future);
    plan.candidates.push({day, p, seconds, success, failure});
    if (plan.interval === null || seconds <= plan.seconds) {
      plan.interval = day;
      plan.seconds = seconds;
    }
  }
  return plan;
}
