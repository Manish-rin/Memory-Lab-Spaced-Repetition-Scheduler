// Display the backend's candidate values. The slider explores alternatives
// locally and never changes the learner's saved plan.
function explainSSP(a) {
  const pct = p => (100*p).toFixed(1)+"%";
  const fixed = n => n.toFixed(3);
  const source = a.override ? "You chose the starting difficulty." : {
    starter:"Starter mode uses an example rating for Serendipity and 6 for other words. You can edit the rating.",
    dataset:"MaiMemo grouped words by how often learners remembered them the next day.",
    spelling:"We estimated the starting difficulty from letter pairs and triples. This is a rough guess.",
    default:"We used a starting difficulty of 6 because we had no reliable match."
  }[a.source];
  const rows = a.trace.map((s,i)=>`<tr>
    <td>${Number(a.history[i].days.toPrecision(4))} d</td>
    <td>${pct(s.probability)}</td>
    <td>${a.history[i].recalled?"Recalled":"Forgot"}</td>
    <td>${s.d}</td><td>${fixed(s.h)} d</td>
  </tr>`).join("");
  const done = a.interval===null;
  const [yes,no]=a.costs;
  const count=a.candidates.length;
  const ranked=[...a.candidates].sort((x,y)=>x.seconds-y.seconds||y.day-x.day);
  const best=ranked[0], runner=ranked[1];
  const buttons=ranked.slice(0,3).map((s,i)=>`<button data-day="${s.day}" type="button">Day ${s.day} · ${s.seconds.toFixed(2)} s${i===0?" ✓":""}</button>`).join("");
  $("math").innerHTML=`
  <div class="lesson">
    <div>
      <h3>1. Estimate memory strength</h3>
      <p>${source} Your word starts at <b>${a.band}/10</b>. We use the published memory model to replay your reviews in order.</p>
      <p>Your current half-life is <b>${fixed(a.half)} days</b>. Wait that long without practising and the model puts your chance of remembering at 50%.</p>
      ${a.comparison?`<p class="benchmark"><b>MaiMemo comparison</b><br>${fmt(a.comparison.count)} reviews with the same starting difficulty, gaps and answers give a fitted half-life of <b>${fixed(a.comparison.h)} days</b>. Recall goal uses this fit. SSP-MMC uses the paper’s model above.</p>`:""}
      <details><summary>Trace my study history ${icon("down")}</summary>
        <p>Starting half-life · ${fixed(a.initial)} days</p>
        ${rows?`<div class="steps"><table><thead><tr><th>Gap</th><th>Chance</th><th>Result</th><th>Level</th><th>New half-life</th></tr></thead><tbody>${rows}</tbody></table></div>`:"<p>No later reviews yet.</p>"}
        <p>A miss adds two difficulty levels up to 18. The model was built for whole days. Sub-day estimates are approximate.</p>
        ${a.capped?"<p>We capped an early lapse at its previous half-life to avoid lengthening it after a miss.</p>":""}
      </details>
    </div>
    <div>
      <h3>2. Decide what counts as success</h3>
      <p>The aim is to reach a <b>${a.target}-day half-life</b> with the least total time spent reviewing. Once there, scheduling stops. You can still forget.</p>
      <p>${done?"You have reached that target, so this plan has no remaining review cost.":`A correct answer costs about ${yes} seconds. Forgetting and relearning costs about ${no} seconds. Waiting days costs no study time. We also count all the practice you may need after this review.`}</p>
    </div>
  </div>
  ${done?"":`
  <div class="trial">
    <h3>3. Try a different review day</h3>
    <p>${count>1?`We checked ${count} possible delays. Compare the lowest estimated totals or move the slider. The saved plan stays the same.`:"Only day 1 falls in the model’s search range for this short half-life."}</p>
    <div class="choices">${buttons}</div>
    <div class="pair" style="margin-top:16px"><label for="trialDay" id="trialLabel"></label><span id="trialRate"></span></div>
    <input type="range" id="trialDay" min="1" max="${count}" value="${a.interval}" ${count===1?"hidden":""}>
    <div id="trialOutcome" aria-live="polite"></div>
  </div>
  <h3>4. Choose the lowest total</h3>
  <p><b>Day ${best.day}</b> has the lowest expected remaining study time, <b>${fixed(best.seconds)} seconds</b>.${runner?` Day ${runner.day} comes next at ${fixed(runner.seconds)} seconds. The difference is ${fixed(runner.seconds-best.seconds)} seconds.`:""} These are model estimates. Small differences can change with rounding and individual learning habits.</p>
  <p>For comparison, an 80% recall rule applied to this same memory strength would suggest ${duration(-a.half*Math.log2(.8))}. Recall goal mode can also use fitted review data when available.</p>
  `}
  <details><summary>Show the equations ${icon("down")}</summary>
    <h3>Starting point</h3>
    <p>Let d be difficulty, h the half-life in days and t the wait in days. The initial probability of a correct answer tomorrow is p₁. Solve p₁ = 2<sup>−1/h</sup> for h.</p>
    <div class="formula">p₁ = max(0.925 − 0.05 × ${a.band}, 0.025) = ${fixed(Math.max(.925-.05*a.band,.025))}<br>h₀ = −1 / log₂(p₁) = ${fixed(a.initial)} days</div>
    <h3>What a review changes</h3>
    <p>The chance of remembering is p. Its complement q is the chance of forgetting. The authors fitted two different equations to review histories. Both use the difficulty before the review.</p>
    <div class="formula">p = 2<sup>−t/h</sup> &nbsp;·&nbsp; q = 1 − p<br>
    Remembered → h₊ = h(1 + e<sup>3.81</sup> d<sup>−0.534</sup> h<sup>−0.127</sup> q<sup>0.97</sup>)<br>
    Forgot → h₋ = e<sup>−0.041</sup> d<sup>−0.041</sup> h<sup>0.377</sup> q<sup>−0.227</sup></div>
    <h3>How we know the cost of later reviews</h3>
    <p>J(d,h) means the least expected study time left. At h ≥ ${a.target}, J = 0. Otherwise, try each whole day from 1 to the day nearest 30% recall, with at least one choice.</p>
    <div class="formula">Last day tested = max(1, round(−h log₂ 0.30))<br>
    Q(t) = p[${yes} + J(d, h₊)] + q[${no} + J(min(d + 2, 18), h₋)]<br>
    J(d,h) = min over t of Q(t)</div>
    <p>To look up J, we round each future half-life down to a nearby value in a table with 18 difficulty levels and ${a.grid_size} half-life entries. The regular entries are powers of ${a.base}, starting at exponent −30. The last entry is exactly ${a.target} days. The current half-life stays precise.</p>
    <p>Start with zero seconds for future reviews. One pass estimates one review, the next includes a second, and so on. We solve the hardest level first because misses can only increase difficulty. We repeat until the largest change within a level is less than 10<sup>−10</sup> seconds.</p>
  </details>
  <p class="small"><a href="https://doi.org/10.1145/3534678.3539081" target="_blank" rel="noreferrer">Ye, Su &amp; Cao (2022), Sections 3–5</a> · <a href="https://github.com/maimemo/SSP-MMC" target="_blank" rel="noreferrer">Reference implementation</a></p>`;
  if(done)return;
  function show(day){
    const c=a.candidates[day-1];
    $("trialDay").value=day;
    $("trialLabel").textContent="Wait "+amount(day,"day");
    $("trialRate").textContent=pct(c.p)+" chance of recall";
    $("math").querySelectorAll("[data-day]").forEach(b=>b.setAttribute("aria-pressed",+b.dataset.day===day));
    function branch(result,prob,cost,next,d){
      return `<div class="branch"><b>${result} · ${pct(prob)}</b>
        <p>New half-life · ${fixed(next.half)} days<br>Difficulty · ${d}</p>
        <p>${cost} s now + ${fixed(next.future)} s later</p>
        <div class="small">${next.grid===a.target?"Target reached":"Future cost from the "+fixed(next.grid)+"-day table entry"}</div></div>`;
    }
    $("trialOutcome").innerHTML=`
      <div class="paths">${branch("Remembered",c.p,yes,c.success,a.difficulty)}${branch("Forgot",1-c.p,no,c.failure,a.lapse_difficulty)}</div>
      <p>Multiply each time by its chance, then add the two results.</p>
      <code>${c.p.toFixed(5)} × (${yes} + ${fixed(c.success.future)}) + ${(1-c.p).toFixed(5)} × (${no} + ${fixed(c.failure.future)}) ≈ ${fixed(c.seconds)} s</code>
      <div class="pair"><span class="cost">${fixed(c.seconds)} seconds expected</span><span>${day===best.day?"Lowest cost":fixed(c.seconds-best.seconds)+" s above the minimum"}</span></div>`;
  }
  $("trialDay").oninput=e=>show(+e.target.value);
  $("math").querySelectorAll("[data-day]").forEach(b=>b.onclick=()=>show(+b.dataset.day));
  show(best.day);
}
