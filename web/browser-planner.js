// The Python solver exports the policy and aggregated MaiMemo estimates.
// No raw logs or learner IDs are required to forecast in the browser.
const sample = memoryPolicy.sample;
const ratings = new Map(sample.words);
const foldedRatings = new Map(sample.words.map(([w,d])=>[w.toLowerCase(),d]));

function wordRating(word) {
  const folded = word.toLowerCase();
  const listed = ratings.get(word) ?? ratings.get(folded) ?? foldedRatings.get(folded);
  if (listed !== undefined) return [listed, "dataset"];
  if (folded.length < 2 || folded.length > 25 || !/^[a-z]+(?:['-][a-z]+)*$/.test(folded))
    return [6, "default"];
  const padded = "^" + folded + "$";
  const counts = new Map();
  for (const size of [2,3]) {
    for (let i=0; i+size<=padded.length; i++) {
      const fragment = padded.slice(i,i+size);
      counts.set(fragment, (counts.get(fragment) ?? 0) + 1);
    }
  }
  let sum = 0, matches = 0;
  for (const [fragment, count] of counts) {
    if (!Object.hasOwn(sample.weights,fragment)) continue;
    matches++;
    sum += sample.weights[fragment] * count;
  }
  if (matches * 2 < counts.size) return [6,"default"];
  const estimate = sample.center + sum;
  const band = estimate % 2 === 0.5 ? Math.floor(estimate) : Math.round(estimate);
  return [Math.min(10,Math.max(1,band)), "spelling"];
}

function groupFit(band, gaps, answers) {
  const values = sample.groups[band+"|"+gaps+"|"+answers];
  if (!values) return null;
  const [h, count, points] = values;
  return {h, count, points};
}

function browserForecast({word, history, method, override, goal}) {
  const {grid, cost, target, base, minRecall, costs, increment} = memoryPolicy;
  word = word.normalize("NFKC").trim().replace(/\s+/g," ").replaceAll("’","'");
  const [suggested, source] = wordRating(word);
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

  let times = "0", answers = "0", steps = 0, capped = false;
  let comparison = groupFit(band, times, answers);
  const empirical = method === "threshold" && comparison !== null;
  let fit = empirical ? comparison : null;
  if (fit) half = fit.h;
  const trace = history.map(({days, recalled}) => {
    if (!(days > 0 && days <= 36500)) throw Error("Invalid review gap");
    times += "," + days;
    answers += recalled ? ",1" : ",0";
    comparison = groupFit(band, times, answers);
    const {p, yes, no} = outcomes(days);
    if (!recalled) difficulty = harder(difficulty);
    if (empirical && comparison) {
      fit = comparison;
      half = fit.h;
      steps = 0;
      capped = false;
      return null;
    }
    if (empirical) steps++;
    const limited = !recalled && no > half && (empirical || days < 1);
    if (limited) capped = true;
    else half = recalled ? yes : no;
    return {d: difficulty, h: half, probability: p, capped: limited};
  });
  const common = {word, band, suggested, source, method, half, capped, stats: sample.stats};
  if (method === "threshold") {
    return {...common, fit, steps, interval: -half * Math.log2(goal / 100)};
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
  const plan = {...common, comparison, initial, difficulty, lapse_difficulty: lapse, trace, target,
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
