// The daily recommendation, COROS text parsing, lifting and COROS uploads. No DOM in here. Needs plan.js.
if (typeof require !== "undefined" && typeof buildPlan === "undefined") Object.assign(globalThis, require("./plan.js"));
let P = null, PLAN = null, RACE = "", START = "", PACE = {}, N = 0;
function setProfile(p) { P = p; PLAN = buildPlan(p); RACE = p.race; START = p.start; PACE = PLAN.pace.zones; N = PLAN.n; return PLAN; }
const paceText = z => `${clock(PACE[z].lo)} to ${clock(PACE[z].hi)}/mi`;
const weekStart = i => add(START, i * 7);
const weekOf = d => Math.floor(diff(START, d) / 7);
const planMiles = i => PLAN.weeks[i].mi;
const planDay = d => PLAN.runs[d] || null;

// ---- COROS replies are formatted text ----
function asText(p) {
  if (p == null) return "";
  if (typeof p === "string") { if (/^\s*"/.test(p)) { try { return asText(JSON.parse(p)); } catch { /* already plain */ } } return p; }
  if (Array.isArray(p)) return p.map(asText).join("\n");
  return asText(p.text ?? p.result ?? p.data ?? p.content ?? "");
}
function parseRuns(p) {
  const out = [];
  for (const b of asText(p).split(/\n(?=\d+\. )/)) {
    const h = b.match(/^\d+\. .+? — (\d{4}-\d\d-\d\d)/m), km = b.match(/Distance: ([\d.]+) km/), t = b.match(/Duration: ([\d:]+)/),
      hr = b.match(/Avg HR: (\d+)/), sp = b.match(/SportType: (\d+)/);
    if (h && km && t && sp && ["100", "101", "102", "103"].includes(sp[1])) out.push({ d: h[1], mi: km[1] * 1000 / MI, s: secs(t[1]), hr: hr ? +hr[1] : null, in: sp[1] === "101" });
  }
  return out;
}
function parseHealth(p) {
  return asText(p).split(/--- (?=\d{8} ---)/).slice(1).map(b => {
    const s = b.match(/Total: (?:(\d+)h ?)?(?:(\d+)min)?/), r = b.match(/Test RHR: (\d+)/);
    return { d: `${b.slice(0, 4)}-${b.slice(4, 6)}-${b.slice(6, 8)}`, sleep: s && (s[1] || s[2]) ? (+(s[1] || 0)) + (+(s[2] || 0)) / 60 : null, rhr: r ? +r[1] : null };
  }).sort((a, b) => a.d < b.d ? 1 : -1);
}
function parseFitness(p) {
  const t = asText(p), g = r => (t.match(r) || [])[1];
  const o = { vo2: g(/VO2max: (\d+)/), marathon: g(/\nMarathon Prediction: ([\d:]+)/), half: g(/Half Marathon Prediction: ([\d:]+)/), thrHr: +g(/Threshold HR: (\d+)/) || null };
  return o.marathon ? o : null;
}

// ---- State: {runs, health, log:{date:{feel,done,ov}}} ----
const lastSync = s => [...s.runs.map(r => r.d), ...s.health.map(h => h.d)].sort().pop() || "";
function milesOn(s, d) {
  const r = s.runs.filter(x => x.d === d).reduce((a, x) => a + x.mi, 0);
  return r || (s.log[d]?.done ? Number(s.log[d].done) || 0 : 0);
}
const weekMiles = (s, i) => { let t = 0; for (let k = 0; k < 7; k++) t += milesOn(s, add(weekStart(i), k)); return t; };

// Hold back a week that would jump too far beyond what was really run.
function weekScale(s, i) {
  if (i < 0 || i >= N - 2 || i > weekOf(s.now || iso(new Date()))) return 1; // future weeks stay as planned
  const known = [i - 1, i - 2].filter(j => lastSync(s) >= add(weekStart(j), 6)).map(j => weekMiles(s, j));
  const ref = known.length === 2 ? Math.max(...known) : Math.max(P.weekly, ...known);
  return Math.max(.6, Math.min(1, Math.max(8, ref * 1.3 + 2) / planMiles(i)));
}
function eased(x, f, why) {
  if (!x || x.k === "race" || x.k === "test" || f >= .97) return x;
  if (x.k === "key" && f >= .8) return x;
  const mi = Math.max(2, half(x.mi * f));
  return { k: x.k === "long" ? "long" : "easy", mi, t: `${mi} ${x.k === "long" ? "long, all easy" : "easy"}`, segs: [["e", mi]], why: why || x.why };
}
function scheduled(s, d) {
  const o = s.log[d]?.ov;
  if (o) return o.k === "rest" ? null : { k: o.k, mi: +o.mi, t: o.t, segs: [["e", +o.mi]], why: o.why || "Changed at your request.", changed: true };
  return eased(planDay(d), weekScale(s, weekOf(d)), "Trimmed because recent weeks came in under plan. The load has to climb in steps.");
}
function directive(s, d) {
  const notes = [], ran = milesOn(s, d), sync = lastSync(s), yest = add(d, -1), log = s.log[d] || {};
  if (d > RACE) return { status: "post", notes };
  let x = scheduled(s, d);
  if (ran) return { status: "done", x, ran, notes };
  const wasted = scheduled(s, yest);
  const big = y => y && ["key", "long"].includes(y.k);
  if (yest >= P.made && !log.ov && big(wasted) && !milesOn(s, yest) && sync >= d && !big(x) && !(x && diff(d, RACE) <= 14) && !["race", "test"].includes(x?.k) && diff(d, RACE) > 14 && !["tired", "sore"].includes(s.log[yest]?.feel)) {
    x = { ...wasted, carried: true };
    notes.push("Yesterday's key run is not in your log, so it moves to today. If you did run it, sync your watch or mark it. If you skip it again, let it go.");
  }
  const h = s.health[0], usual = s.health.slice(1, 8).map(q => q.rhr).filter(Boolean);
  if (h && h.d === d && x && x.k !== "race") {
    if (h.sleep && h.sleep < 6) notes.push(`You slept ${h.sleep.toFixed(1)} hours. Cut this short if it feels hard early.`);
    if (h.rhr && usual.length > 3 && h.rhr - usual.reduce((a, b) => a + b, 0) / usual.length >= 6) notes.push("Resting heart rate is up on your recent normal. Keep today easy.");
  }
  if (log.feel === "sore") return { status: "rest", x: null, was: x, notes: ["Pain is a stop sign. Take today off. If it hurts to walk, or it is still there in three days, see a physio before you run again."] };
  if (log.feel === "tired" && x && x.k !== "race") { x = x.k === "test" ? x : eased(x, .7, "Shortened and easy because you are tired. Consistency beats one session."); notes.push("Cut back by about a third for today only."); }
  if (log.feel === "fresh" && x && x.k !== "race") notes.push("Good. Do the plan as written and bank the energy. Extra miles today cost more than they give.");
  const cap = PLAN.pace.cap, lastEasy = s.runs.filter(r => !r.in && r.hr && r.mi < 7).sort((a, b) => a.d < b.d ? 1 : -1)[0];
  if (cap && x && ["easy", "long"].includes(x.k) && lastEasy && lastEasy.hr > cap + 3) notes.push(`Your last short outdoor run averaged ${lastEasy.hr} bpm. If that was meant to be easy, slow down until you are under ${cap}.`);
  return { status: x ? "run" : "rest", x, notes };
}
const segText = g => g[0] === "x"
  ? `${g[1]} × ${g[3] === "s" ? g[2] + " seconds" : g[2] === .5 ? "800 m" : g[2] + (g[2] === 1 ? " mile" : " miles")} at ${paceText(g[4])}, ${g[5]} s jog between`
  : `${g[1]} ${g[1] === 1 ? "mile" : "miles"} ${g[0] === "e" ? "easy" : "at goal pace"}, ${paceText(g[0])}`;

// Same workout in the form COROS takes: metres, and seconds per km.
function corosCourse(x) {
  const sec = (type, zone, amount, unit) => ({ sectionType: type, targetType: unit === "s" ? 2 : 1, targetValue: Math.round(unit === "s" ? amount : amount * MI),
    intensityType: 2, intensityValueStart: Math.round(PACE[zone].lo * 1000 / MI), intensityValueEnd: Math.round(PACE[zone].hi * 1000 / MI) });
  return { sportType: 1, courseName: x.t, courseDescription: `${x.why} Pace targets are absolute paces.`, sections: x.segs.map((g, n) => g[0] === "x"
    ? { intervalGroup: true, repeats: g[1], sets: [sec(2, g[4], g[2], g[3]), sec(3, "j", g[5], "s")] } : sec(g[0] === "e" && g[1] * MI < 10000 && x.segs.some(q => q[0] !== "e" && q[4] !== "s") ? (n === 0 ? 1 : n === x.segs.length - 1 ? 4 : 2) : 2, g[0], g[1], "mi")) };
}
// ---- Lifting: the conjugate method, scaled down to sit beside marathon training ----
// Upper on slot 1, max effort lower on slot 2 after the key run, dynamic effort lower on slot 4. The day after the long run stays off.
const LIFT_DAY = { 1: "upper", 2: "heavy", 4: "speed" };
const ME_LOWER = ["Box squat", "Block or rack pull", "Front squat", "Deadlift", "Back squat", "Sumo or trap-bar deadlift"];
const ME_UPPER = ["Floor press", "Close-grip bench press", "Incline bench press", "Paused bench press"];
const liftWeek = i => {
  const w = PLAN.weeks[i], taper = w.o < PLAN.peakO, easy = taper || w.light || !!w.test;
  return { phase: w.p, low: easy ? "light" : "me", lowLift: ME_LOWER[i % 6], reps: i < N / 3 ? 5 : 3, up: i % 2 || easy ? "de" : "me", upLift: ME_UPPER[(i >> 1) % 4], wave: easy ? 50 : [50, 55, 60][i % 3], acc: w.o <= 1 ? 1 : easy || i < 2 ? 2 : 3 };
};
const LIFT_KINDS = { upper: "upper body", heavy: "max effort lower", speed: "dynamic effort lower" };
const LIFT_ACC = {
  upper: [["Barbell or dumbbell row", "8 to 10"], ["Pull-up or pulldown", "6 to 10"], ["Triceps extension", "10 to 12"], ["Face pull", "15 to 20"], ["Side plank", "30 seconds each side"]],
  heavy: [["Romanian deadlift, moderate", "8"], ["Reverse hyper or back extension", "15"], ["Standing calf raise", "12"], ["Standing cable abs or leg raise", "12 to 15"]],
  speed: [["Split squat, light", "8 each side"], ["Chest-supported row", "10 to 12"], ["Leg curl", "10 to 12"], ["Bent-knee calf raise", "15"], ["Side bend or Pallof press", "12 each side"]]
};
const liftKey = (s, d) => {
  const o = s.log[d]?.lov; if (o) return o === "none" ? null : o;
  const i = weekOf(d); if (!P.lift || i < 0 || i >= N) return null;
  const k = LIFT_DAY[(((diff(START, d) % 7) + 7) % 7 + (P.longDay === "sat" ? 1 : 0)) % 7], left = diff(d, RACE);
  return !k || (P.lift === 2 && k === "speed") || left < 4 || (k !== "upper" && left < 11) ? null : k; // no leg work close to the race
};
const oneRep = q => q && q[0] > 0 && q[1] >= 1 && q[1] <= 10 ? (q[1] === 1 ? q[0] : q[0] * (1 + q[1] / 30)) : 0;
const topSet = (l, r) => `${l}: work up in 4 to 6 sets to ${r === 1 ? "one heavy single" : `a top set of ${r}`}. ${r === 1 ? "No grinding and no misses" : `Stop with ${r === 5 ? "2 reps" : "1 rep"} left`}`;
function lift(s, d) {
  const k = liftKey(s, d); if (!k || s.log[d]?.feel === "sore") return null;
  const { phase, low, lowLift, reps, up, upLift, wave, acc } = liftWeek(weekOf(d)), tired = s.log[d]?.feel === "tired", easy = low !== "me";
  const load = (q, pct) => { const m = oneRep(s.log.lifts?.[q]), r = p => Math.round(m * p / 500) * 5; return m ? `${r(pct + 10)} lb, or ${r(pct)} lb plus light bands` : `${pct + 10}% of your max, or ${pct}% plus light bands`; };
  const light = (l, r) => `${l}: 3 × ${r}, light and smooth, 4 or more reps left`;
  let name, ex, why;
  if (k === "upper") {
    name = up === "me" ? "Max effort upper" : "Dynamic effort upper";
    ex = [`Medicine ball chest throw or fast push-up: 3 × 5`, up === "me" ? (tired ? light(upLift, 5) : topSet(upLift, reps || 3)) : `Speed bench: ${tired || easy ? 5 : 8} × 3 at ${load("bench", wave)}. Rest 60 seconds`];
    why = up === "me" ? "A different heavy press each time, so strength climbs without going stale." : "Every rep as fast as you can press it. Add weight only if speed holds.";
  } else if (k === "heavy") {
    name = low === "me" && !tired ? "Max effort lower" : "Light lower";
    ex = low === "me" && !tired ? [`Box jump, step down: 3 × 3`, topSet(lowLift, reps)] : [`Box jump, step down: 3 × 2`, light(lowLift || "Back squat", reps || 3)];
    why = "Do any run first, then lift, six hours later if you can. Hard work shares one day so the easy days stay easy.";
  } else {
    name = "Dynamic effort lower"; const cut = tired || easy;
    ex = [`Broad jump or kettlebell swing: 3 × ${cut ? 3 : 5}`, `Speed box squat: ${cut ? 4 : 6} × 2 at ${load("squat", wave)}. Rest 60 seconds`, `Speed deadlift: ${cut ? 3 : 5} × 1 at ${load("deadlift", wave)}`];
    why = "Fast, light and never near failure, so your legs are fresh for the long run. This is your explosiveness day.";
  }
  if (!tired) LIFT_ACC[k].forEach(a => ex.push(`${a[0]}: ${acc} × ${a[1]}`)); else why = "Cut down for today because you are tired.";
  return { k, name, phase, ex, why, main: ex[1], done: (s.lifts || []).includes(d) || !!s.log[d]?.lifted };
}
const parseLifts = p => asText(p).split(/\n(?=\d+\. )/).filter(b => /SportType: 402\b/.test(b)).map(b => (b.match(/— (\d{4}-\d\d-\d\d)/) || [])[1]).filter(Boolean);

// ---- What the runner's own history says ----
const weekTotals = (runs, now, n) => [...Array(n)].map((_, k) => { const a = add(monday(now), (k - n) * 7), b = add(a, 6); return { from: a, mi: runs.filter(r => r.d >= a && r.d <= b).reduce((q, r) => q + r.mi, 0), runs: runs.filter(r => r.d >= a && r.d <= b).length }; });
function fromHistory(runs, now) {
  const w = weekTotals(runs, now, 4), since = add(now, -42), recent = runs.filter(r => r.d >= since && r.d <= now);
  return recent.length ? { weekly: Math.round(w.reduce((a, x) => a + x.mi, 0) / 4), longest: half(Math.max(...recent.map(r => r.mi))) } : null;
}
function weakSpot(s, now) {
  if (!s.runs.length) return null;
  const w = weekTotals(s.runs, now, 8), quiet = w.filter(x => x.runs < 3).length, h = fromHistory(s.runs, now), cap = PLAN.pace.cap;
  const short = s.runs.filter(r => !r.in && r.hr && r.mi < 7 && r.d >= add(now, -56)), hr = short.length > 2 ? Math.round(short.reduce((a, r) => a + r.hr, 0) / short.length) : 0;
  const need = P.dist === "marathon" ? 12 : 8;
  if (quiet >= 4) return { t: "Consistency comes first.", b: `You ran fewer than three times in ${quiet} of the last 8 weeks. Regular easy running will do more for this goal than any single hard session.` };
  if (!h || h.longest < need) return { t: "Endurance is the gap to close.", b: `Your longest run in the last six weeks was ${h ? h.longest : 0} miles. The plan builds that to ${PLAN.peakLong}, one step at a time.` };
  if (cap && hr > cap + 3) return { t: "Your easy runs are too hard.", b: `Your short outdoor runs averaged ${hr} bpm over the last eight weeks. Keep easy days under ${cap} so the hard days can count.` };
  return { t: "Your base is in good shape.", b: `You have run regularly and your longest recent run was ${h.longest} miles. The plan adds goal-pace work on top of that.` };
}

// ---- The whole plan as one COROS training plan ----
const num = d => Number(d.replace(/-/g, ""));
const wanted = (s, d, now) => { if (d !== now) return scheduled(s, d); const r = directive(s, d); return r.status === "done" ? undefined : r.x; };
const course = (x, n) => ({ dayNo: n, ...(x ? corosCourse(x) : { sportType: 4, courseName: "Rest", courseDescription: "Recovery day.", sections: [] }) });
const planName = () => `HERMES ${DIST[P.dist].name.toLowerCase()} plan for ${P.race}`;
const canUpload = now => { const w = N - weekOf(now); return w >= 4 && w <= 16; }; // COROS plans run 4 to 16 weeks
function corosPlan(s, now) {
  const w = weekOf(now), names = {}, courseList = [], periodization = [];
  if (w < 0 || !canUpload(now)) return null;
  for (let d = now; d <= RACE; d = add(d, 1)) { const x = wanted(s, d, now); if (x) { names[d] = x.t; courseList.push(course(x, diff(now, d))); } }
  const type = i => { const { o } = PLAN.weeks[i]; return o <= 1 ? 5 : o <= PLAN.peakO ? 4 : i < N / 4 ? 2 : 3; };
  for (let i = w; i < N; i++) {
    const q = periodization.at(-1), end = num(add(weekStart(i), 6));
    if (q && q.phaseType === type(i)) { q.endDate = end; q.durationWeeks++; } else periodization.push({ phaseType: type(i), startDate: num(i === w ? now : weekStart(i)), endDate: end, durationWeeks: 1 });
  }
  return { names, body: { planInfo: { planName: planName(), planOverview: `Builds to a ${goalText(P.goal)} ${DIST[P.dist].name.toLowerCase()} on ${P.race}. Steady mileage, a weekly long run, threshold work and goal-pace miles.`, planStartDate: num(now), totalWeeks: N - w }, phaseInfo: { periodization }, courseList } };
}
// Days whose run no longer matches what COROS holds. sent = {start, names}.
function planChanges(s, sent, now) {
  const out = [];
  for (let d = now < sent.start ? sent.start : now; d <= RACE; d = add(d, 1)) { const x = wanted(s, d, now); if (x !== undefined && (x?.t || "") !== (sent.names[d] || "")) out.push({ d, x }); }
  return out;
}
const planUpdate = (id, sent, list) => ({ planInfo: { planId: id }, courseList: list.map(({ d, x }) => course(x, diff(sent.start, d))) });
const parsePlans = p => asText(p).split(/\n(?=\d+\. )/).map(b => ({ name: (b.match(/^\d+\. (.+?) \[/) || [])[1], id: (b.match(/Plan ID: (\d+)/) || [])[1], editable: /Editable via MCP: yes/.test(b),
  start: (b.match(/Dates: (\S+) to/) || [])[1], end: (b.match(/Dates: \S+ to (\S+)/) || [])[1] })).filter(x => x.name && x.id);
if (typeof module !== "undefined") module.exports = { setProfile, planMiles, planDay, directive, parseRuns, parseHealth, parseFitness, corosCourse, weekScale, weekStart, scheduled, segText, lastSync, corosPlan, canUpload, planName, planChanges, planUpdate, parsePlans, lift, parseLifts, oneRep, fromHistory, weakSpot, weekTotals };
