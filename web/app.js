const $ = id => document.getElementById(id);
const DAY = 86400000;
const storageKey = "memorylab.words.v1";
const preset = {
  new: [],
  learning: [{days:1, recalled:true}],
  familiar: [{days:1, recalled:true},{days:3, recalled:true}]
};
const fmt = n => n.toLocaleString("en-US");
const date = t => new Date(t).toLocaleDateString("en-US",{weekday:"short", month:"short", day:"numeric",year:new Date(t).getFullYear()===new Date().getFullYear()?undefined:"numeric"});
const clock = t => new Date(t).toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit"});
const localInput = t => new Date(t - new Date(t).getTimezoneOffset()*60000).toISOString().slice(0,16);
const clean = text => text.normalize("NFKC").trim().replace(/\s+/g," ").replaceAll("’","'");
const key = word => clean(word).toLowerCase();
const byId = word => words.find(item=>key(item.word)===key(word));
const amount = (n,unit) => n+" "+unit+(n===1?"":"s");
function duration(days){
  if(days<1/24) return amount(Math.max(1,Math.round(days*1440)),"minute");
  if(days>=.999&&days<=1.001)return "1 day";
  if(days<1.95) return amount(Math.round(days*24),"hour");
  if(days>730) return amount(Math.round(days/365),"year");
  return amount(Math.round(days),"day");
}
let method="ssp";
let words=[], level="learning", historyRows=preset.learning, override=null, lastTime=null;
let active=null, requestNo=0, timer, dirty=false, msgTimer;
try{ words=JSON.parse(localStorage.getItem(storageKey)||'[]'); if(!Array.isArray(words))words=[]; }catch{}
function notify(text,link=false){
  const toast=$("toast");
  toast.textContent=text;
  if(link) toast.insertAdjacentHTML("beforeend",'<a href="#words">View list</a>');
  toast.hidden=false;
  clearTimeout(msgTimer);msgTimer=setTimeout(()=>toast.hidden=true,3500);
}
function store(list){
  try{localStorage.setItem(storageKey,JSON.stringify(list))}
  catch{notify("Browser storage is unavailable. Changes could not be saved.");return false}
  words=list;
  refreshCount();
  return true;
}
function refreshCount(){
  $("count").hidden=!words.length;$("count").textContent=words.length;
}
function mode(dark){
  document.documentElement.dataset.mode=dark?"dark":"light";
  $("theme").innerHTML=icon(dark?"sun":"moon");
  $("theme").setAttribute("aria-label",dark?"Switch to light mode":"Switch to dark mode");
}
try{mode(localStorage.getItem("memorylab.theme")==="dark")}catch{}
$("theme").onclick=()=>{
  mode(document.documentElement.dataset.mode!=="dark");
  try{localStorage.setItem("memorylab.theme",document.documentElement.dataset.mode)}catch{}
};
function modal(title,html){
  $("modalTitle").textContent=title;
  $("body").innerHTML=html;
  $("modal").setAttribute("aria-labelledby","modalTitle");
  $("modal").showModal();
}
$("close").onclick=()=>$("modal").close();
$("modal").onclick=e=>{if(e.target===$("modal")){
  const b=$("modal").getBoundingClientRect();
  if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)$("modal").close();
}};
$("aboutData").onclick=()=>{
  const stats=active?.stats ?? (typeof memoryPolicy !== "undefined" ? memoryPolicy.sample.stats : null);
  const numbers=stats?.pooled_reviews ? `<p>We grouped <b>${fmt(stats.pooled_reviews)} reviews</b> from a sample of MaiMemo study logs. The planner has ${fmt(stats.word_count)} word ratings and ${fmt(stats.group_count)} fitted curves with at least 30 reviews each.</p>` : "";
  modal("About the data",`${numbers}
    <h3>How ratings work</h3><p>For a listed word, the starting difficulty reflects how often learners remembered it the next day. For unfamiliar English words, we look at letter patterns. When there’s too little evidence, we suggest 6 out of 10. You can edit any rating.</p>
    <h3>What the two methods use</h3><p>SSP-MMC uses that rating and your answers to predict how much practice you’ll need. Recall goal uses the fitted half-life of a matching group when available. Both give estimates for similar learners. Your experience may differ.</p>
    <p>Adapted ratings and group estimates from <a href="https://huggingface.co/datasets/Maimemo/student-memory-logs" target="_blank" rel="noreferrer">MaiMemo Student Memory Logs</a>, Ye, Su &amp; Cao (2022). For noncommercial use under <a href="https://creativecommons.org/licenses/by-nc/4.0/" target="_blank" rel="noreferrer">CC BY-NC 4.0</a>.</p>`);
};
$("help").onclick=()=>modal("How it works",`
<h3>1. Choose something to remember</h3><p>Enter a word or short phrase. We look up its MaiMemo difficulty where available. For an unfamiliar word we may estimate it from spelling or suggest a default.${typeof browserForecast === "function" ? " Your forecast is calculated on this device." : ""} Click the rating to adjust it.</p>
<h3>2. Tell us how you studied</h3><p>New means you just learned it. Learning assumes you remembered it once after a day. Familiar assumes a second success three days later. Use Edit history to enter your own results instead.</p>
<h3>3. Choose how to plan</h3><p>SSP-MMC compares possible review days and estimates your total time spent practising until your memory reaches a 360-day half-life. Recall goal lets you pick a percentage instead. An 80% goal means about an 8 in 10 chance of remembering at review time.</p>
<h3>4. Come back to practise</h3><p>Calculate and save the word. In My words, test yourself and log whether you remembered. Your next review will adjust. Saved words stay in this browser. There are no automatic notifications.</p>
<p>Open “How was this calculated?” for the numbers behind your estimate. All dates use your device’s time zone.</p>`);
$("goalHelp").onclick=e=>{e.preventDefault();modal("Recall goal","<p>At 80%, the model expects about 8 successful recalls in 10 similar attempts. Increase the goal to review sooner, or lower it to space reviews farther apart.</p>")};
$("halfHelp").onclick=()=>modal("What does 50% recall mean?","<p>Imagine flipping a fair coin. Remembering and forgetting are equally likely at this point. This is called the memory half-life.</p><p>It’s an estimate for similar learners, not a deadline when your memory disappears.</p>");
$("curveHelp").onclick=()=>modal("Reading the curve","<p>Start on the left when you last studied. Moving right shows how the estimated chance of remembering falls over time if you don’t practise.</p><p>The blue dot shows the predicted chance of remembering on the selected review day. Completed words have no next review. The teal dot marks a 50% chance. Move along the curve to see an estimate for any point.</p>");
function updateLevels(){
  document.querySelectorAll("[data-level]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.level===level));
  $("historyNote").textContent=({new:"Just learned, with no reviews yet.",learning:"Remembered once after 1 day.",familiar:"Remembered after 1 day, then 3 days."})[level] ||
   "Custom history · "+amount(historyRows.length,"review");
}
function setMethod(next){
  method=next;
  document.querySelectorAll("[data-method]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.method===method));
  $("targetControls").hidden=method==="ssp";
  $("methodNote").hidden=method!=="ssp";
}
document.querySelectorAll("[data-method]").forEach(b=>b.onclick=()=>{
  if(method!==b.dataset.method){setMethod(b.dataset.method);change()}
});
$("methodHelp").onclick=()=>modal("Which schedule fits you?",`
  <h3>SSP-MMC · Minimize practice time</h3>
  <p>For long-term study, the planner weighs the time spent reviewing against the chance of forgetting. It uses the paper’s memory model and stops scheduling when the estimated half-life reaches 360 days.</p>
  <h3>Recall goal · Pick a percentage</h3>
  <p>Use this if you want a specific chance of remembering. This option fits a curve to MaiMemo reviews with a matching difficulty and study history. Gaps without a close match use the paper’s memory model.</p>
  <p>Your saved words keep their own method. Open a plan, change the method and choose Update word to switch it.</p>`);
$("why").onclick=()=>{
  $("explanation").open=true;
  $("explanation").scrollIntoView({behavior:"smooth",block:"start"});
};
function updateGoal(){
  const goal=+$("goal").value;
  $("goalLabel").textContent=goal+"%";
  $("goal").style.setProperty("--position",((goal-60)/35*100)+"%");
}
function displayDate(){
  $("lastText").textContent=lastTime===null?"Today":date(lastTime)+" · "+clock(lastTime);
}
$("last").onclick=()=>{
  const now=Date.now();
  modal("When did you last study?",`<form id="dateForm">
  <label for="chosenDate">Local date and time</label>
  <input type="datetime-local" id="chosenDate" min="1900-01-01T00:00" max="${localInput(now)}" value="${localInput(lastTime??now)}" required>
  <button type="button" id="now" class="outline">Use current time</button>
  <button class="primary">Apply</button></form>`);
  function apply(t){lastTime=t;displayDate();$("modal").close();change()}
  $("now").onclick=()=>apply(null);
  $("dateForm").onsubmit=e=>{e.preventDefault();apply(new Date($("chosenDate").value).getTime())};
};
$("editHistory").onclick=()=>{
  modal("Your review history",`<p>Start with the day you first learned this word. For each later review, enter how long you waited and whether you remembered. The last entry ends at “Last studied”.</p>
    <form id="historyForm"><div id="historyList"></div>
    <button type="button" class="outline" id="addRow">${icon('plus')}Add review</button>
    <button class="primary">Apply history</button></form>`);
  const list=$("historyList");
  function row(entry){
    const div=document.createElement("div");div.className="historyRow";
    div.innerHTML=`<input type="number" min="0.000001" max="36500" step="any" required aria-label="Days since previous study"> days
    <select aria-label="Review result"><option value="yes">Remembered</option><option value="no">Forgot</option></select>
    <button type="button" aria-label="Remove this review">${icon("x")}</button>`;
    div.querySelector("input").value=entry.days;
    div.querySelector("select").value=entry.recalled?"yes":"no";
    div.querySelector("button").onclick=()=>div.remove(); list.append(div);
  }
  historyRows.forEach(row);
  $("addRow").onclick=()=>{if(list.children.length<300)row({days:1,recalled:true})};
  $("historyForm").onsubmit=e=>{
    e.preventDefault();
    historyRows=Array.from(list.children,div=>({days:+div.querySelector("input").value,recalled:div.querySelector("select").value==="yes"}));
    level=Object.keys(preset).find(k=>JSON.stringify(preset[k])===JSON.stringify(historyRows))||"custom";
    $("modal").close(); updateLevels();change();
  };
};
$("difficulty").onclick=()=>{
  if(!active)return;
  const a=active;
  const reason={dataset:"This rating comes from how often learners remembered the word after one day.",
   starter:"The MaiMemo word list isn’t installed. Serendipity starts at 7 to match the worked example. All other entries start at 6. Pick a rating based on your experience.",
   spelling:"We estimated this unfamiliar word from letter pairs and triples in the word list. Spelling gives only a rough clue.",
   default:"We don’t have enough spelling evidence for this entry. We start at 6 out of 10. Choose a rating that fits you."};
  modal("Word difficulty",`<p>${reason[a.source]}</p>
    ${a.source==="dataset" ? `<p>MaiMemo rating · <b>${a.suggested}/10</b></p>` : ""}
    <p>1 is very easy and 10 is very hard.</p><div class="pair"><label for="rating">Difficulty</label>
    <select id="rating"><option value="">Automatic (${a.suggested}/10)</option>${Array.from({length:10},(_,i)=>'<option>'+(i+1)+'</option>').join("")}</select></div>
    <button id="applyRating" class="primary">Apply rating</button>`);
  $("rating").value=override??"";
  $("applyRating").onclick=()=>{override=+$("rating").value||null;$("modal").close();change()};
};
function details(){
  return {method,word:clean($("word").value),goal:+$("goal").value,history:historyRows,override};
}
async function predict(data){
  if(typeof browserForecast === "function") return browserForecast(data);
  const res=await fetch("/api/forecast",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
  if(!res.ok)throw Error("Could not calculate. Check the word and review history.");
  return res.json();
}
function blank(){
  active=null;
  $("decision").hidden=true;
  $("match").textContent="";
  $("difficulty").hidden=true;
  $("resultWord").textContent="Your forecast";
  for(const id of ["reviewTime","reviewDate","halfTime","halfDate"])$(id).textContent="—";
  chart.innerHTML="";$("math").textContent="Enter a word to see the calculation.";
  $("status").textContent="Enter a word to begin.";saveState();
}
function change(delay=0){
  clearTimeout(timer);
  requestNo++;
  dirty=true;$("save").disabled=true;
  $("status").textContent="Updating forecast…";
  timer=setTimeout(()=>calculate(false),delay);
}
$("word").oninput=()=>{
  override=null;
  $("match").textContent="";$("difficulty").hidden=true;
  $("clear").hidden=!$("word").value;
  change(280);
};
$("clear").onclick=()=>{$("word").value="";$("word").oninput();$("word").focus()};
document.querySelectorAll("[data-level]").forEach(b=>b.onclick=()=>{
  level=b.dataset.level;historyRows=preset[level];updateLevels();change()
});
$("goal").oninput=()=>{updateGoal();change(100)};
$("study").onsubmit=e=>{e.preventDefault();calculate(true)};
function saveState(){
  const existing=active&&byId(active.word);
  const saved=existing&&(existing.method??"threshold")===active.method&&existing.interval===active.interval&&existing.last===active.last&&existing.half===active.half&&existing.goal===active.goal&&
    JSON.stringify(existing.history)===JSON.stringify(active.history)&&existing.override===active.override;
  $("save").classList.toggle("active",!!saved);
  $("save").innerHTML=icon(saved?"done":"bookmark")+(saved?"Saved":existing?"Update word":"Save word");
  $("save").disabled=!active||dirty;
}
async function calculate(explicit){
  clearTimeout(timer);const id=++requestNo;
  const data=details();
  dirty=true;$("save").disabled=true;
  $("error").hidden=true;
  if(!data.word){
    blank();
    if(explicit){$("error").textContent="Enter a word or phrase.";$("error").hidden=false}
    return;
  }
  try{
    const result=await predict(data);
    if(id!==requestNo)return;
    active={...result,...data,last:lastTime??Date.now(),level};
    dirty=false;
    render();
    if(explicit){
      if(innerWidth<=860)$("result").scrollIntoView({behavior:"smooth"});
      else {notify("Schedule calculated");$("result").animate([{opacity:.65},{opacity:1}],{duration:320})}
    }
  }catch{
    if(id!==requestNo)return;
    blank(); $("status").textContent="Forecast unavailable.";
    $("error").textContent=typeof browserForecast === "function" ? "Check the review history or reload the page to try again." : "Check your entry and make sure the local server is running.";
    $("error").hidden=false;
  }
}
function timing(prefix,when){
  const gap=(when-Date.now())/DAY;
  $(prefix+"Time").textContent=gap>0?"In "+duration(gap):prefix==="review"?"Review now":"Already passed";
  $(prefix+"Date").textContent= date(when)+" · "+clock(when);
}
function updateTimes(a){
  if(a.interval===null){
    $("reviewTime").textContent="Goal reached";
    $("reviewDate").textContent="No review scheduled";
  }else timing("review",a.last+a.interval*DAY);
  timing("half",a.last+a.half*DAY);
}
function render(){
  const a=active;
  $("resultWord").textContent=a.word;
  const isKnown=a.source==="dataset";
  $("match").className=isKnown?"known":"guess";
  $("match").innerHTML=icon(isKnown?"done":"info")+({starter:"Starter mode",dataset:"MaiMemo match",spelling:"Spelling estimate",default:"Default estimate"})[a.source];
  $("dataMode").textContent=a.stats?.pooled_reviews
    ? "MaiMemo · "+fmt(a.stats.pooled_reviews)+" reviews"
    : a.source==="starter"?"Starter mode":"MaiMemo word list";
  $("difficulty").hidden=false;
  $("difficulty").innerHTML=(a.override?"Your rating ":"Difficulty ")+a.band+"/10"+icon("edit");
  updateTimes(a);
  $("decision").hidden=false;
  if(a.method==="ssp"){
    $("decisionText").textContent=a.interval===null?
      "Your estimated half-life has reached the 360-day target.":
      Math.round(a.candidates[a.interval-1].p*100)+"% recall at review · "+a.seconds.toFixed(1)+" s of expected practice left";
  }else{
    $("decisionText").textContent=a.goal+"% recall goal · "+(a.fit ?
      (a.steps?"Based on a prior group of ":"Based on ")+fmt(a.fit.count)+" reviews" : "Model estimate");
  }
  const messages=[];
  if(!isKnown&&!a.override)messages.push({
    starter:"This plan starts with a suggested difficulty. Select the rating beside the word to change it.",
    default:"Unlisted entry. We used a middle difficulty. Adjust the rating beside the word.",
    spelling:"Unlisted word. We estimated difficulty from spelling. You can change the rating."
  }[a.source]);
  if(a.capped)messages.push("An early lapse was capped to avoid extending the review interval.");
  if(a.steps)messages.push("We used the paper’s memory model for gaps without a reliable match.");
  if(a.interval!==null&&Date.now()>a.last+a.interval*DAY)messages.push("This review is due. Try recalling the word now.");
  $("status").textContent=messages.join(" ");
  saveState();if(a.method==="ssp")explainSSP(a);else explain(a);draw();
}
function explain(a){
  const {fit,stats}=a;
  if(!fit){
    $("math").innerHTML=`<h3>1. Estimate memory strength</h3>
      <p>We have no fitted review group for this starting difficulty. We used a rating of <b>${a.band}/10</b> and replayed your study history with the paper’s memory model. This gives a half-life of <b>${a.half.toFixed(3)} days</b>. At that point, remembering and forgetting are equally likely.</p>
      <h3>2. Find your recall goal</h3>
      <p>The curve reaches a ${a.goal}% chance of remembering about <b>${duration(a.interval)}</b> after your last study. Raise the goal to review sooner.</p>
      <details><summary>Show the equations ${icon("down")}</summary>
      <p>Let h be your half-life in days and t the number of days since your last study. Solve the recall equation for t using your chosen probability.</p>
      <code>Recall = 2^(−t / h)<br>t = −${a.half.toFixed(4)} × log₂(${a.goal/100}) = ${a.interval.toFixed(3)} days</code></details>`;
    return;
  }
  const sum=fn=>fit.points.reduce((total,[t,n,p])=>total+fn(t,n,p),0);
  const xy=sum((t,n,p)=>n*t*Math.log(p)), xx=sum((t,n)=>n*t*t);
  const why=a.override?"You chose the difficulty.":({dataset:"We used the published next-day difficulty for this word.",
    spelling:"This word is missing from the list. A regression trained on letter pairs and triples in known English words estimated its difficulty. Spelling can be misleading.",
    default:"There was no reliable match, so we started at a middle difficulty. You can set your own rating."})[a.source];
  const rows=fit.points.map(([t,n,p])=>`<tr><td>${amount(t,"day")}</td><td>${fmt(n)}</td><td>${(p*100).toFixed(2)}%</td></tr>`).join("");
  const history=a.history.length?a.history.map(({days,recalled})=>(recalled?"Remembered":"Forgot")+" after "+Number(days.toFixed(3))+" d").join(" → "):"First study only";
  $("math").innerHTML=`<h3>1. Find comparable reviews</h3>
  <p>${why} Your starting rating is <b>${a.band}/10</b>. A higher number means a harder word.</p>
  <p>Study history used · ${history}</p>
  <p>We grouped ${fmt(stats.pooled_reviews)} usable MaiMemo reviews by difficulty, previous gaps and past answers. The ${a.steps?"last matching":"matching"} group contributed ${fmt(fit.count)} reviews. These are group averages, so your memory may differ.</p>
  <table><thead><tr><th>Time waited</th><th>Reviews</th><th>Remembered</th></tr></thead><tbody>${rows}</tbody></table>
  <h3>2. Estimate when remembering gets harder</h3>
  <p>We fit a smooth curve to these rates. Delays with more reviews get more weight. The curve reaches a one-in-two chance of remembering after <b>${fit.h.toFixed(2)} days</b>.${fit.points.length===1?" Only one delay supports this estimate.":""}${fit.h>Math.max(...fit.points.map(row=>row[0]))?" This extends beyond the observed delays.":""}</p>
  ${a.steps?`<p>For the last ${amount(a.steps,"review")}, too few records matched your exact history. We applied the paper’s DHP equations using the time you waited and whether you remembered. That gives an updated half-life of <b>${a.half.toFixed(2)} days</b>. Sub-day updates are approximate. ${a.capped?"We capped a lapse estimate at the preceding half-life because a very early miss would otherwise extend the schedule.":""}</p>`:""}
  <h3>3. Plan the next review</h3>
  <p>Your goal is a ${a.goal}% chance of remembering. The curve reaches this about <b>${duration(a.interval)}</b> after your last study. A higher goal means an earlier review. This uses a recall threshold, separate from the paper’s cost-optimizing scheduler.</p>
  <details><summary>Show the equations ${icon("down")}</summary>
  <p>For each delay t, n is the review count and p is the fraction remembered. We leave out rates of 0% and 100% as in the reference implementation. Weighted least squares fits the log of recall through the origin.</p>
  <code>b = Σ(n × t × ln p) / Σ(n × t²) = ${xy.toFixed(3)} / ${xx} = ${(xy/xx).toFixed(6)}<br>Group half-life = ln(0.5) / b = ${fit.h.toFixed(4)} days</code>
  ${a.steps?'<p>For unmatched reviews, let h be the prior half-life, d the difficulty and q = 1 − 2^(−t/h). After success, h becomes h × (1 + exp(3.81) × d^(−0.534) × h^(−0.127) × q^0.97). After failure, h becomes exp(−0.041) × d^(−0.041) × h^0.377 × q^(−0.227), and difficulty rises by 2 up to 18.</p>':""}
  <code>Recall at day t = 2^(−t / ${a.half.toFixed(4)})<br>Review delay = −${a.half.toFixed(4)} × log₂(${(a.goal/100).toFixed(2)}) = ${a.interval.toFixed(3)} days</code>
  <p><a href="https://doi.org/10.1145/3534678.3539081" rel="noreferrer" target="_blank">Ye, Su &amp; Cao (KDD 2022)</a> · <a href="https://huggingface.co/datasets/Maimemo/student-memory-logs" target="_blank" rel="noreferrer">MaiMemo data</a></p></details>`;
}

const chart=$("chart");
let chartHover=null;
function draw(){
  if(!active||!chart.clientWidth)return;
  const w=chart.clientWidth,h=chart.clientHeight,L=42,R=w-12,T=17,B=h-29;
  const span=Math.max(active.half*1.28,active.interval*1.17);
  const auto=[1,2,3,7,14,21,30,60,90,180,365].find(v=>v>=span)||Math.ceil(span);
  const max=+$("period").value||auto;
  $("period").options[0].textContent="Auto · "+(auto===1?"24h":auto+"d");
  const x=t=>L+(R-L)*t/max,y=p=>B-(B-T)*p,p=t=>2**(-t/active.half);
  const label=(t)=>max<2?Math.round(t*24)+"h":Number(t.toFixed(1))+"d";
  let svg=`<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">
    <defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="var(--curve)" stop-opacity=".19"/><stop offset="1" stop-color="var(--curve)" stop-opacity=".015"/></linearGradient></defs>`;
  for(let q of [1,.75,.5,.25,0]){
    svg+=`<path d="M${L} ${y(q)}H${R}" stroke="var(--edge)" stroke-dasharray="${q?'4 4':'none'}"/><text x="${L-10}" y="${y(q)+4}" text-anchor="end">${q*100}%</text>`;
  }
  let ticks= max===14||max===7||max===21?7:max===1||max%3===0?6:5;
  if(w<380)ticks=4;
  for(let i=0;i<=ticks;i++){
    const t=i*max/ticks;
    svg+=`<text x="${x(t)}" y="${B+22}" text-anchor="${i===ticks?'end':'middle'}">${i?label(t):'0'}</text>`;
  }
  const line=Array.from({length:241},(_,i)=>`${i?'L':'M'}${x(max*i/240)} ${y(p(max*i/240))}`).join("");
  svg+=`<path d="${line}V${B}H${L}Z" fill="url(#shade)"/><path d="${line}" fill="none" stroke="var(--curve)" stroke-width="3.25" stroke-linecap="round"/>`;
  const recall=active.interval===null?null:Math.round(p(active.interval)*100);
  const near=active.interval!==null&&Math.abs(x(active.half)-x(active.interval))<98;
  for(let [t,clr,text,isReview] of [[active.interval,"#1963e6","Review · "+recall+"%",true],[active.half,"#008274","50% recall",false]]){
    if(t===null||t>max)continue;
    const X=x(t),Y=y(p(t)), width=w<380?86:100;
    const left=Math.min(R-width,Math.max(L,X-width/2+(isReview?11:6)));
    const below=near && (recall>=50?!isReview:isReview);
    const top=below?Y+13:Math.max(-6,Y-39);
    svg+=`<path d="M${X} ${Y}V${B}" stroke="${clr}" stroke-dasharray="4 4" stroke-width="1.6" opacity=".7"/>
      <circle cx="${X}" cy="${Y}" r="9" fill="${clr}" opacity=".16"/><circle cx="${X}" cy="${Y}" r="5.8" fill="${clr}" stroke="var(--paper)" stroke-width="2.5"/>
      <rect x="${left}" y="${top}" width="${width}" height="24" rx="12" fill="${clr}"/>
      <text class="marker" x="${left+width/2}" y="${top+16}" text-anchor="middle">${text}</text>`;
  }
  if(chartHover!==null){
    const t=max*chartHover,X=x(t),Y=y(p(t)),left=Math.max(L,Math.min(R-115,X-57));
    const value=(t<1?Math.round(t*24)+" hr":Number(t.toFixed(1))+" days")+" · "+(100*p(t)).toFixed(1)+"%";
    const top=Y<B-58?Y+14:Y-42;
    svg+=`<path d="M${X} ${T}V${B}" stroke="var(--soft)" stroke-dasharray="3 3"/><circle cx="${X}" cy="${Y}" r="4" fill="var(--ink)"/><rect x="${left}" y="${top}" width="115" height="28" rx="6" fill="var(--ink)"/><text style="fill:var(--paper)" text-anchor="middle" x="${left+57}" y="${top+18}">${value}</text>`;
  }
  const reviewText=active.interval===null?"No further reviews. ":`Recall is ${recall}% after ${duration(active.interval)}. `;
  chart.setAttribute("aria-label",reviewText+`50% after ${duration(active.half)}. Use arrow keys to explore.`+(chartHover!==null?" "+label(chartHover*max)+" "+(100*p(chartHover*max)).toFixed(1)+"%":""));
  chart.innerHTML=svg+"</svg>";
}
$("period").onchange=draw;
new ResizeObserver(draw).observe(chart);
chart.onpointermove=e=>{
  chartHover=Math.min(1,Math.max(0,(e.clientX-chart.getBoundingClientRect().left-42)/(chart.clientWidth-54)));draw();
};
chart.onkeydown=e=>{
  if(["ArrowLeft","ArrowRight"].includes(e.key)){
    e.preventDefault();chartHover=Math.min(1,Math.max(0,(chartHover||0)+(e.key==="ArrowRight"?.025:-.025)));draw()
  }
};
chart.onblur=chart.onpointerleave=()=>{chartHover=null;draw()};
function record(a){
  const {method,word,goal,history,override,last,level,half,interval}=a;
  return {method,word,goal,history,override,last,level,half,interval};
}
function upsert(a){
  return store([...words.filter(item=>key(item.word)!==key(a.word)),record(a)]);
}
$("save").onclick=()=>{
  if(!active||dirty)return;
  if($("save").classList.contains("active")){location.hash="words";return}
  if(upsert(active)){saveState();notify("Saved to My words",true)}
};
function start(a){
  clearTimeout(timer);requestNo++;
  $("word").value=a?.word??"";
  $("goal").value=a?.goal??80;
  setMethod(a?(a.method??"threshold"):"ssp");
  level=a?.level??"new";historyRows=a?.history??[];override=a?.override??null;
  lastTime=a?.last??null;
  $("clear").hidden=!a;
  updateGoal();updateLevels();displayDate();
  if(a)calculate(false);
  else{
    blank();
    $("error").hidden=true;
  }
  location.hash="planner";$("word").focus();
}
$("add").onclick=()=>start(null);
function renderList(){
  const list=$("list");list.replaceChildren();
  if(!words.length){
    list.innerHTML=`<div class="empty"><img src="book.svg" alt=""><h3>Start your review list</h3>
      <p>Plan a word and choose <b>Save word</b>. Your next review will appear here.</p>
      <button class="primary">Plan your first word</button></div>`;
    list.querySelector("button").onclick=()=>start(null);
    return;
  }
  const due=a=>a.interval===null?Infinity:a.last+a.interval*DAY;
  for(const item of [...words].sort((a,b)=>due(a)-due(b))){
    const el=document.createElement("div");el.className="row";
    el.innerHTML=`<div><h3></h3><p class="small"></p></div>
      <button class="outline">View plan</button><button class="primary">Review</button><button class="remove" aria-label="Remove word">${icon("trash")}</button>`;
    el.querySelector("h3").textContent=item.word;
    const gap=(due(item)-Date.now())/DAY;
    const tag=document.createElement("span");
    tag.className="tag "+(item.interval===null?"complete":gap<=0?"due":"scheduled");
    tag.textContent=item.interval===null?"Goal reached":gap<=0?"Due now":"Scheduled";
    el.querySelector("h3").append(tag);
    el.querySelector(".remove").setAttribute("aria-label","Remove "+item.word);
    const modeLabel=item.method==="ssp"?"SSP-MMC":item.goal+"% goal";
    el.querySelector("p").textContent=(item.interval===null?"No review scheduled":
      (gap<=0?"":"In "+duration(gap)+" · ")+date(due(item))+" · "+clock(due(item)))+" · "+modeLabel;
    el.querySelector(".primary").hidden=item.interval===null;
    el.querySelector(".outline").onclick=()=>start(item);
    el.querySelector(".primary").onclick=()=>review(item);
    el.querySelector(".remove").onclick=()=>{
      modal("Remove “"+item.word+"”?","<p>This removes its saved history from this browser.</p><button id='remove' class='primary'>Remove word</button>");
      $("remove").onclick=()=>{
        if(store(words.filter(w=>w!==item))){renderList();saveState();$("modal").close()}
      };
    };
    list.append(el);
  }
}
function review(item){
  modal(item.word,`<p>Try to recall the meaning without looking it up. How did you do?</p>
    <p class="small">Last studied ${date(item.last)} at ${clock(item.last)}. We’ll use the time since then to update your schedule.</p>
    <div class="row"><button class="outline" id="miss">I forgot</button><button class="primary" id="hit">I remembered</button></div><p id="reviewError" role="alert"></p>`);
  async function submit(recalled){
    $("miss").disabled=$("hit").disabled=true;
    const last=Date.now(),days=(last-item.last)/DAY;
    if(days<=0){$("reviewError").textContent="The last study time must come before this review.";return}
    const history=[...item.history,{days,recalled}];
    const data={method:item.method??"threshold",word:item.word,goal:item.goal,history,override:item.override};
    try{
      const result=await predict(data);
      const updated={...result,...data,last,level:"custom"};
      if(upsert(updated)){
        $("modal").close();renderList();
        if(active&&key(item.word)===key(active.word))start(record(updated));
        else route();
        notify(updated.interval===null?"Goal reached. No further reviews scheduled.":"Review logged. Next review in "+duration(updated.interval)+".");
      }
    }catch{
      $("reviewError").textContent="Could not save this review. Check your study history and try again.";
      $("miss").disabled=$("hit").disabled=false;
    }
  }
  $("miss").onclick=()=>submit(false);$("hit").onclick=()=>submit(true);
}
function route(){
  const list=location.hash==="#words";
  $("planner").hidden=list;$("words").hidden=!list;
  $("pageTitle").textContent=list?"My words":"Review planner";
  $("intro").textContent=list?"Your saved words, ordered by the next review time.":"See how long a word might stick and when to review it.";
  document.title=$("pageTitle").textContent+" · Memory Lab";
  document.querySelectorAll("nav a").forEach(a=>{
    if(a.hash===(list?"#words":"#planner"))a.setAttribute("aria-current","page");
    else a.removeAttribute("aria-current");
  });
  if(list)renderList();else draw();
  $("toast").hidden=true;window.scrollTo(0,0);
}
window.onhashchange=route;
setInterval(()=>{
  if(active&&!dirty)updateTimes(active);
  if(!$("words").hidden&&!$("modal").open)renderList();
},60000);
refreshCount();setMethod(method);updateLevels();updateGoal();displayDate();route();calculate(false);
