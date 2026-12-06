(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const STORAGE_KEY = "rbg-game-state-v1";
  const SPECIAL_IDS = [1, 2, 4, 6, 11, 12];
  const MAX_TOPICS = 50;
  const state = {
    topics: [], active: [], history: [], spinCount: 0, specialSequence: [],
    started: false, paused: false, spinning: false, rotation: 0
  };
  const canvas = $("wheelCanvas");
  const ctx = canvas.getContext("2d");
  const palette = ["#1d4b78","#274f91","#245f83","#344d9c","#265e9d","#3b4c91","#176a83","#354a79"];
  let spinTimer = null;

  function saveState() {
    const safe = {topics:state.topics, active:state.active, history:state.history, spinCount:state.spinCount,
      specialSequence:state.specialSequence, started:state.started, paused:state.paused, rotation:state.rotation};
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(safe)); } catch (e) { toast("Could not save this session in your browser.", "error"); }
  }
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (!Array.isArray(data.topics) || !Array.isArray(data.active) || !Array.isArray(data.history)) return;
      state.topics = data.topics.filter(t => Number.isInteger(t.id) && typeof t.name === "string").slice(0, MAX_TOPICS);
      const ids = new Set(state.topics.map(t => t.id));
      state.active = data.active.filter(id => ids.has(id));
      state.history = data.history;
      state.spinCount = Math.max(0, Number(data.spinCount) || 0);
      state.specialSequence = Array.isArray(data.specialSequence) ? data.specialSequence : [];
      state.started = !!data.started; state.paused = !!data.paused;
      state.rotation = Number(data.rotation) || 0;
      if (state.started && state.specialSequence.length !== 7) state.specialSequence = prepareSpecialSequence();
    } catch (_) { localStorage.removeItem(STORAGE_KEY); }
  }
  function toast(message, type="") {
    const el = document.createElement("div"); el.className = `toast ${type}`; el.textContent = message;
    $("toastRegion").appendChild(el); setTimeout(() => el.remove(), 3400);
  }
  function escapeText(value) { return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
  function shuffle(array) {
    const a = array.slice();
    for (let i=a.length-1;i>0;i--) { const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; }
    return a;
  }
  function validateTopics(lines) {
    const cleaned = lines.map(s => s.trim()).filter(Boolean);
    const seen = new Set(), unique = [];
    for (const name of cleaned) {
      const key = name.toLocaleLowerCase();
      if (seen.has(key)) continue;
      seen.add(key); unique.push(name);
    }
    return {unique, duplicates: cleaned.length - unique.length, empty: lines.length - cleaned.length};
  }
  function nextId() {
    return state.topics.reduce((max, topic) => Math.max(max, topic.id), 0) + 1;
  }
  function prepareSpecialSequence() {
    const shuffled = shuffle(SPECIAL_IDS);
    const seq = shuffled.slice(0,4).concat(21, shuffled.slice(4));
    return seq;
  }
  function addTopics() {
    if (state.started) return toast("Reset the game before editing the topic library.", "error");
    const raw = $("topicInput").value.split(/\r?\n/);
    const {unique, duplicates} = validateTopics(raw);
    if (!unique.length) return toast("Enter at least one valid topic.", "error");
    const existing = new Set(state.topics.map(t => t.name.toLocaleLowerCase()));
    const fresh = unique.filter(n => !existing.has(n.toLocaleLowerCase()));
    const available = MAX_TOPICS - state.topics.length;
    if (!fresh.length) return toast("These topics are already in your library.", "error");
    if (fresh.length > available) return toast(`Only ${available} more topic(s) can be added. Maximum is 50.`, "error");
    fresh.forEach(name => state.topics.push({id:nextId(), name}));
    state.active = state.topics.map(t => t.id);
    $("topicInput").value = ""; $("charCount").textContent = "0 characters";
    renderAll(); saveState();
    toast(`${fresh.length} topic(s) added${duplicates ? ` · ${duplicates} duplicate(s) skipped` : ""}.`, "success");
  }
  function removeTopic(id) {
    if (state.started) return toast("Reset the game before editing the topic library.", "error");
    state.topics = state.topics.filter(t => t.id !== id); state.active = state.topics.map(t => t.id);
    renderAll(); saveState();
  }
  function editTopic(id) {
    if (state.started) return toast("Reset the game before editing the topic library.", "error");
    const topic = state.topics.find(t => t.id === id); if (!topic) return;
    const name = prompt("Edit topic name:", topic.name);
    if (name === null) return;
    const trimmed = name.trim();
    if (!trimmed) return toast("A topic name cannot be empty.", "error");
    if (state.topics.some(t => t.id !== id && t.name.toLowerCase() === trimmed.toLowerCase())) return toast("That topic already exists.", "error");
    topic.name = trimmed; renderAll(); saveState();
  }
  function renderTopics() {
    const list = $("topicList"); $("topicBadge").textContent = `${state.topics.length} / 50`;
    if (!state.topics.length) {
      list.innerHTML = '<div class="empty-list"><span>✧</span><b>Your library is empty</b><small>Add up to 50 topics to build your wheel.</small></div>'; return;
    }
    list.innerHTML = "";
    state.topics.forEach(topic => {
      const row = document.createElement("div"); row.className = "topic-item";
      const num = document.createElement("span"); num.className="topic-num"; num.textContent=topic.id;
      const name = document.createElement("span"); name.className="topic-name"; name.textContent=topic.name; name.title=topic.name;
      const actions = document.createElement("div"); actions.className="topic-actions";
      const edit = document.createElement("button"); edit.className="mini-btn"; edit.textContent="✎"; edit.title="Edit topic"; edit.addEventListener("click",()=>editTopic(topic.id));
      const del = document.createElement("button"); del.className="mini-btn"; del.textContent="×"; del.title="Delete topic"; del.addEventListener("click",()=>removeTopic(topic.id));
      actions.append(edit,del); row.append(num,name,actions); list.append(row);
    });
  }
  function renderWheel() {
    const active = state.active.map(id => state.topics.find(t => t.id === id)).filter(Boolean);
    const w=canvas.width, h=canvas.height, cx=w/2, cy=h/2, r= w*.47;
    ctx.clearRect(0,0,w,h);
    if (!active.length) {
      ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.fillStyle="#172747"; ctx.fill();
      ctx.strokeStyle="#8ab9e866"; ctx.lineWidth=5; ctx.stroke();
      ctx.fillStyle="#8da3d0"; ctx.font="600 25px DM Sans"; ctx.textAlign="center"; ctx.fillText("ADD TOPICS",cx,cy+9);
      canvas.style.transform=`rotate(${state.rotation}deg)`; return;
    }
    const step=Math.PI*2/active.length;
    active.forEach((topic,i)=>{
      const start=-Math.PI/2+i*step, end=start+step;
      const grad=ctx.createLinearGradient(cx-r,cy-r,cx+r,cy+r);
      grad.addColorStop(0,palette[i%palette.length]); grad.addColorStop(1, i%2 ? "#182e60" : "#183b62");
      ctx.beginPath(); ctx.moveTo(cx,cy); ctx.arc(cx,cy,r,start,end); ctx.closePath(); ctx.fillStyle=grad; ctx.fill();
      ctx.strokeStyle="#a8d8ff9c"; ctx.lineWidth=3; ctx.stroke();
      const mid=start+step/2, rr=r*.69;
      ctx.save(); ctx.translate(cx+Math.cos(mid)*rr,cy+Math.sin(mid)*rr);
      ctx.rotate(mid+Math.PI/2);
      ctx.fillStyle="#ffffff"; ctx.textAlign="center"; ctx.textBaseline="middle";
      ctx.font=`800 ${Math.max(14,Math.min(26, 390/active.length))}px Space Grotesk`;
      ctx.shadowColor="#0009"; ctx.shadowBlur=5; ctx.fillText(String(topic.id),0,0);
      ctx.restore();
    });
    ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.strokeStyle="#d8edff"; ctx.lineWidth=9; ctx.stroke();
    canvas.style.transform=`rotate(${state.rotation}deg)`;
  }
  function renderHistory() {
    const list=$("historyList"), items=state.history.slice().reverse();
    if (!items.length) { list.innerHTML='<div class="empty-history"><span>◷</span><b>No draws yet</b><small>Your selected topics will appear here.</small></div>'; }
    else {
      list.innerHTML="";
      items.slice(0,12).forEach(item=>{
        const row=document.createElement("div"); row.className="history-entry";
        const num=document.createElement("span"); num.className="topic-num"; num.textContent=item.id;
        const body=document.createElement("div"); const title=document.createElement("b"); title.textContent=item.name;
        const meta=document.createElement("small"); meta.textContent=`SPIN #${String(item.spin).padStart(2,"0")}`;
        const tag=document.createElement("em"); tag.textContent="RANDOM";
        body.append(title,meta); row.append(num,body,tag); list.append(row);
      });
    }
    $("fullHistoryList").innerHTML = state.history.length ? state.history.map(item=>`<div class="full-history-row"><span class="topic-num">${item.id}</span><div><strong>${escapeText(item.name)}</strong><small>SPIN #${String(item.spin).padStart(2,"0")} · ${"RANDOM DRAW"}</small></div></div>`).join("") : '<div class="empty-history"><b>No history available</b></div>';
  }
  function updateStatistics() {
    $("totalCount").textContent=state.topics.length;
    $("remainingCount").textContent=state.active.length;
    $("completedCount").textContent=state.history.length;
    $("currentSpin").textContent=state.spinCount;
    $("gameStatus").textContent=!state.started?"Not started":state.paused?"Paused":state.active.length?"In progress":"Completed";
    $("spinLabel").textContent=!state.started?"READY TO SET UP":state.paused?"GAME PAUSED":state.active.length?"SPIN "+String(state.spinCount+1).padStart(2,"0"):"ALL TOPICS DRAWN";
    $("wheelCaption").textContent=state.active.length?`${state.active.length} topic${state.active.length===1?"":"s"} on the wheel · each topic can be selected once.`:"Your topics will appear here once added.";
    $("startBtn").disabled=state.started||!state.topics.length;
    $("spinBtn").disabled=!state.started||state.paused||state.spinning||!state.active.length;
    $("wheelCenterBtn").disabled=!state.started||state.paused||state.spinning||!state.active.length;
    $("pauseBtn").disabled=!state.started||!state.active.length||state.spinning;
    $("pauseBtn").textContent=state.paused?"▶ RESUME":"Ⅱ PAUSE";
    $("resetBtn").disabled=!state.topics.length&&!state.history.length;
    $("addTopicsBtn").disabled=state.started;
    $("clearAllBtn").disabled=state.started||!state.topics.length;
  }
  function renderAll() { renderTopics(); renderWheel(); renderHistory(); updateStatistics(); }
  function getNextTopic() {
    const nextSpin=state.spinCount+1;
    const active=state.active.map(id=>state.topics.find(t=>t.id===id)).filter(Boolean);
    if (!active.length) return {error:"There are no topics remaining."};
    if (nextSpin<=7) {
      const required=state.specialSequence[nextSpin-1];
      if (required===21) {
        const target=active.find(t=>t.id===21);
        if (!target) return {error:"Spin #5 requires topic #21. Topic #21 is not available, so this spin is blocked. Add topic #21 and reset the game to continue."};
        return {topic:target,kind:"special",rule:"RANDOM RULE COMPLETED"};
      }
      const exact=active.find(t=>t.id===required);
      if (exact) return {topic:exact,kind:"special",rule:"RANDOM RULE COMPLETED"};
      const fallback=active.filter(t=>t.id!==21 && !SPECIAL_IDS.includes(t.id));
      if (!fallback.length) return {error:`Required topic #${required} is missing. There is no unused topic available to replace this slot without breaking the random sequence.`};
      const replacement=fallback[Math.floor(Math.random()*fallback.length)];
      return {topic:replacement,kind:"fallback",rule:`RANDOM SLOT #${required} · RANDOM SUBSTITUTE`};
    }
    const chosen=active[Math.floor(Math.random()*active.length)];
    return {topic:chosen,kind:"random",rule:"STANDARD RANDOM DRAW"};
  }
  function startGame() {
    if (!state.topics.length) return toast("Add topics before starting the game.", "error");
    if (state.topics.length < 1) return;
    state.active=state.topics.map(t=>t.id); state.spinCount=0; state.history=[];
    state.specialSequence=prepareSpecialSequence(); state.started=true; state.paused=false; state.rotation=0;
    renderAll(); saveState(); toast("Game started. The random wheel is ready.", "success");
  }
  function spinWheel() {
    if (state.spinning||!state.started||state.paused) return;
    const result=getNextTopic();
    if (result.error) { toast(result.error,"error"); return; }
    const active=state.active.map(id=>state.topics.find(t=>t.id===id)).filter(Boolean);
    const index=active.findIndex(t=>t.id===result.topic.id);
    if (index<0) return toast("Selection validation failed. Please reset the game.", "error");
    state.spinning=true; updateStatistics();
    const step=360/active.length, center=-90+(index+.5)*step;
    const normalized=(((-90-center)%360)+360)%360;
    const current=((state.rotation%360)+360)%360;
    const delta=((normalized-current)+360)%360;
    const target=state.rotation+360*(5+Math.floor(Math.random()*3))+delta;
    canvas.style.transition="transform 5.2s cubic-bezier(.12,.76,.12,1)";
    requestAnimationFrame(()=>{canvas.style.transform=`rotate(${target}deg)`;});
    spinTimer=setTimeout(()=>{
      state.rotation=target%360; state.spinCount++;
      state.active=state.active.filter(id=>id!==result.topic.id);
      const record={spin:state.spinCount,id:result.topic.id,name:result.topic.name,kind:result.kind,rule:result.rule,time:Date.now()};
      state.history.push(record); state.spinning=false;
      renderAll(); saveState(); showResult(record);
    },5300);
  }
  function showResult(record) {
    $("resultSpin").textContent=`SPIN #${String(record.spin).padStart(2,"0")}`;
    $("resultNumber").textContent=record.id; $("resultName").textContent=record.name;
    $("resultRule").textContent=record.rule; $("resultRemaining").textContent=`${state.active.length} topic${state.active.length===1?"":"s"} remaining`;
    $("resultKicker").textContent="RANDOM DRAW COMPLETE";
    $("resultModal").classList.add("show"); $("resultModal").setAttribute("aria-hidden","false");
  }
  function closeResult() { $("resultModal").classList.remove("show"); $("resultModal").setAttribute("aria-hidden","true"); }
  function resetGame() {
    if (!state.topics.length) return;
    if (!confirm("Reset this game? All topics will be available again and the draw history will be cleared.")) return;
    clearTimeout(spinTimer); state.active=state.topics.map(t=>t.id); state.history=[]; state.spinCount=0;
    state.specialSequence=prepareSpecialSequence(); state.started=false; state.paused=false; state.spinning=false; state.rotation=0;
    canvas.style.transition="transform .5s ease"; canvas.style.transform="rotate(0deg)";
    closeResult(); renderAll(); saveState(); toast("Game reset. Ready for a new session.","success");
  }
  function clearAllTopics() {
    if (state.started) return toast("Reset the game before clearing topics.","error");
    if (!state.topics.length) return;
    if (!confirm("Delete every topic from the library?")) return;
    state.topics=[]; state.active=[]; state.history=[]; state.spinCount=0; state.specialSequence=[];
    renderAll(); saveState();
  }
  function togglePause() {
    if (!state.started||state.spinning) return;
    state.paused=!state.paused; renderAll(); saveState();
    toast(state.paused?"Game paused.":"Game resumed.", "success");
  }
  function openHistory() { renderHistory(); $("historyModal").classList.add("show"); $("historyModal").setAttribute("aria-hidden","false"); }
  function closeHistory() { $("historyModal").classList.remove("show"); $("historyModal").setAttribute("aria-hidden","true"); }
  function clearHistory() {
    if (!state.history.length) return;
    if (!confirm("Clear the draw history? This does not restore selected topics.")) return;
    state.history=[]; renderAll(); saveState();
  }

  $("addTopicsBtn").addEventListener("click",addTopics);
  $("clearInputBtn").addEventListener("click",()=>{$("topicInput").value="";$("charCount").textContent="0 characters";});
  $("topicInput").addEventListener("input",()=>{$("charCount").textContent=`${$("topicInput").value.length} characters`;});
  $("startBtn").addEventListener("click",startGame);
  $("spinBtn").addEventListener("click",spinWheel);
  $("wheelCenterBtn").addEventListener("click",spinWheel);
  $("pauseBtn").addEventListener("click",togglePause);
  $("resetBtn").addEventListener("click",resetGame);
  $("clearAllBtn").addEventListener("click",clearAllTopics);
  $("clearHistoryBtn").addEventListener("click",clearHistory);
  $("historyToggle").addEventListener("click",openHistory);
  $("viewHistoryBtn").addEventListener("click",openHistory);
  $("closeHistory").addEventListener("click",closeHistory);
  $("closeResult").addEventListener("click",closeResult);
  $("continueBtn").addEventListener("click",closeResult);
  $("historyModal").addEventListener("click",e=>{if(e.target===$("historyModal"))closeHistory();});
  $("resultModal").addEventListener("click",e=>{if(e.target===$("resultModal"))closeResult();});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"){closeResult();closeHistory();}});
  loadState(); renderAll();
})();