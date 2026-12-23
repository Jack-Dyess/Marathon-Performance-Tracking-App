// Turns a runner's setup answers into paces and a week-by-week plan. No DOM in here.
const MI = 1609.344;
const pad = n => String(n).padStart(2, "0");
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const day = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, 12); };
const add = (s, n) => { const d = day(s); d.setDate(d.getDate() + n); return iso(d); };
const diff = (a, b) => Math.round((day(b) - day(a)) / 864e5);
const clock = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`; };
const secs = t => String(t).trim().split(":").reduce((a, b) => a * 60 + Number(b), 0);
const half = n => Math.round(n * 2) / 2;
const goalText = s => clock(s).replace(/^(\d+:\d\d):00$/, "$1");
const monday = d => add(d, -((day(d).getDay() + 6) % 7));

const DIST = { marathon: { mi: 26.2188, name: "Marathon", test: "Half marathon", testMi: 13.1094, lo: 7200, hi: 25200 }, half: { mi: 13.1094, name: "Half marathon", test: "10K", testMi: 6.2137, lo: 3500, hi: 12600 } };
const MIN_WEEKS = 4, MAX_WEEKS = 30;
const riegel = (t, from, to) => t * (to / from) ** 1.06;

// Profile: {name, dist, race, goal, weekly, longest, days, longDay, lift, recent: {mi, s} | null, thrHr, start, made}
function checkProfile(p, now) {
  const bad = [], D = DIST[p.dist];
  if (!String(p.name || "").trim()) bad.push("Enter your name.");
  if (!D) bad.push("Pick a race distance.");
  const okDate = /^\d{4}-\d\d-\d\d$/.test(p.race || "") && iso(day(p.race)) === p.race, w = okDate ? Math.floor(diff(monday(now), p.race) / 7) + 1 : 0;
  if (!okDate) bad.push("Enter your race date.");
  else if (w < MIN_WEEKS) bad.push("Your race is less than four weeks away, which is too close to build a plan.");
  else if (w > MAX_WEEKS) bad.push("Your race is more than 30 weeks away. Come back closer to it.");
  if (D && !(p.goal >= D.lo && p.goal <= D.hi)) bad.push(`Enter a ${D.name.toLowerCase()} goal from ${goalText(D.lo)} to ${goalText(D.hi)}, as h:mm or h:mm:ss.`);
  if (!(p.weekly >= 0 && p.weekly <= 120)) bad.push("Enter your weekly miles, from 0 to 120.");
  if (!(p.longest >= 0 && p.longest <= 35)) bad.push("Enter your longest recent run, from 0 to 35 miles.");
  if (![3, 4, 5, 6].includes(p.days)) bad.push("Pick 3 to 6 running days.");
  if (![0, 2, 3].includes(p.lift)) bad.push("Pick your lifting days.");
  if (p.recent && !(p.recent.s / p.recent.mi >= 230 && p.recent.s / p.recent.mi <= 1200)) bad.push("Check your recent race time.");
  return bad;
}

// Paces come from current fitness when it is known. Only goal pace comes from the goal.
function makePaces(p) {
  const D = DIST[p.dist], goal = Math.floor(p.goal / D.mi);
  const fit = p.recent ? riegel(p.recent.s, p.recent.mi, 26.2188) / 26.2188 : riegel(p.goal * 1.03, D.mi, 26.2188) / 26.2188;
  const z = (a, b) => ({ lo: Math.round(fit * a), hi: Math.round(fit * b) }), h = (a, b) => p.thrHr ? `about ${Math.round(p.thrHr * a)} to ${Math.round(p.thrHr * b)} bpm` : null;
  const cap = p.thrHr ? Math.round(p.thrHr * .83) : null;
  return { fit, cap, zones: {
    e: { name: "Easy", ...z(1.125, 1.22), hr: cap ? `under ${cap} bpm` : "slow enough to speak in full sentences" },
    m: { name: "Goal pace", lo: goal - 5, hi: goal + 5, hr: p.dist === "half" ? h(.93, .99) || "comfortably hard" : h(.86, .92) || "steady, short sentences only" },
    t: { name: "Threshold", ...z(.905, .927), hr: h(.96, 1.01) || "hard, a few words at a time" },
    i: { name: "Interval", ...z(.845, .865), hr: "go by pace, not heart rate" },
    s: { name: "Stride", ...z(.72, .81), hr: "too short to matter" },
    j: { name: "Recovery jog", ...z(1.19, 1.5), hr: "let it fall" } } };
}

// A segment is [zone, miles] or ["x", reps, amount, "mi"|"s", zone, recovery seconds].
const E = (mi, strides = 0) => ({ k: "easy", mi, t: strides ? `${mi} easy + ${strides} strides` : `${mi} easy`,
  segs: strides ? [["e", mi], ["x", strides, 20, "s", "s", 60]] : [["e", mi]],
  why: strides ? "Easy volume, then short fast strides so your legs remember quick turnover." : "Easy volume. This is what everything else is built on." });
const L = (mi, why, gp = 0) => { const end = gp && mi - gp >= 4 ? (mi >= 12 ? 2 : 1) : 0; return { k: "long", mi, t: gp ? `${mi} long with ${gp} at goal pace` : `${mi} long`, segs: gp ? [["e", mi - gp - end], ["m", gp], ...(end ? [["e", end]] : [])] : [["e", mi]], why }; };

// The midweek session. o is weeks to the race.
function keyRun(mi, o, i, kind) {
  if (kind === "strides" || mi < 4) return E(mi, mi < 3 ? 4 : 6);
  if (kind === "quick") return { k: "key", mi, t: "8 × 30 seconds quick", segs: [["e", mi - 1], ["x", 8, 30, "s", "i", 90], ["e", 1]], why: "A gentle introduction to speed before threshold work starts." };
  if (kind === "short") { const r = Math.max(4, Math.min(6, Math.floor((mi - 2) / .5))), e = mi - r * .5 - 1; return { k: "key", mi, t: `${r} × 800 m`, segs: [["e", e], ["x", r, .5, "mi", "i", 120], ["e", 1]], why: "Quicker than threshold, with full control. Stop if your form goes." }; }
  if (kind === "goal") { const g = Math.floor(mi * .7 - .01) || 1; return { k: "key", mi, t: `${g} ${g === 1 ? "mile" : "miles"} at goal pace`, segs: [["e", mi - g - 1], ["m", g], ["e", 1]], why: "Make goal pace feel ordinary." }; }
  const room = Math.min(6, Math.floor(mi - 2)), style = i % 3;
  const [r, a] = style === 1 && room >= 4 ? [2, room >= 6 ? 3 : 2] : style === 2 && room >= 3 ? [Math.floor(room / 1.5), 1.5] : [Math.min(room, 5), 1], left = mi - r * a;
  return { k: "key", mi, t: `${r} × ${a} ${a === 1 ? "mile" : "miles"} at threshold`, segs: [["e", left - 1], ["x", r, a, "mi", "t", a > 1 ? 120 : 90], ["e", 1]], why: "Raises the pace you can hold before fatigue climbs. Controlled, not all out." };
}

const DAY_CAP = { 3: 30, 4: 42, 5: 52, 6: 64 };
// Easy-run weekdays by running days a week. Slot 6 is the long run, 2 the midweek session, 0 is always off.
const SLOTS = { 3: [4], 4: [1, 5], 5: [1, 3, 5], 6: [1, 3, 4, 5] };

function buildPlan(p) {
  const n = Math.floor(diff(p.start, p.race) / 7) + 1, full = p.dist === "marathon", pace = makePaces(p), easy = (pace.zones.e.lo + pace.zones.e.hi) / 2;
  const peakO = full ? 3 : 2, cut = o => o > peakO && o % 4 === (full ? 0 : 3), testO = full ? 6 : 5;
  const slot = k => (k + (p.longDay === "sat" ? 1 : 0)) % 7;
  const longCap = Math.min(full ? 20 : 13, Math.floor(11700 / easy)), cap = Math.max(p.weekly, DAY_CAP[p.days]); // long runs stop at about 3:15
  const share = p.days === 3 ? .55 : .5, weeks = [];
  let base = Math.max(p.weekly, p.days * 2 + 1), long = Math.max(3, Math.min(p.longest || 3, longCap)), peak = base, peakLong = long, grown = false;
  for (let i = 0; i < n; i++) {
    const o = n - 1 - i, w = { d: {}, o }, light = cut(o) && i > 1;
    if (o === 0) { w.p = "Race week"; weeks.push(w); continue; }
    let miles, lr;
    if (o < peakO) { const f = full ? (o === 2 ? .78 : .55) : .65; w.p = o === peakO - 1 ? "Taper begins" : "Taper"; miles = peak * f; lr = peakLong * (full ? (o === 2 ? .68 : .42) : .7); }
    else {
      if (grown && !light) { base = Math.min(cap, base + Math.max(1.5, base * .1)); }
      miles = light ? base * .78 : base;
      const top = Math.max(3, Math.min(longCap, miles * share));
      if (light) lr = Math.min(top, long * .7);
      else { long = Math.min(top, grown ? long + (long >= 8 ? 2 : 1) : long); lr = long; grown = true; }
      peak = Math.max(peak, miles); peakLong = Math.max(peakLong, lr);
      const early = i < Math.min(4, Math.floor(n / 4));
      w.p = o === peakO ? "Peak week" : early ? "Base" : o > (full ? 7 : 5) ? "Threshold" : "Race strength";
      if (light) w.p += ", lighter week";
      w.early = early;
    }
    lr = Math.max(3, Math.round(lr)); w.light = light;
    const test = o === testO && n >= (full ? 12 : 10) && lr >= (full ? 11 : 7);
    let key = Math.max(w.early ? 3 : 4, Math.min(9, half(miles * (p.days === 3 ? .27 : .2)))), rest = Math.max(0, miles - lr - key), slots = SLOTS[p.days];
    const kind = test ? "strides" : w.early ? (i >= 2 || i === Math.min(4, Math.floor(n / 4)) - 1 && i > 0 ? "quick" : "strides") : light ? "short" : o === 2 && full || o === 1 && !full ? "goal" : "threshold";
    w.d[2] = keyRun(key, o, i, kind);
    // The day before the long run is the shortest.
    const wt = slots.map(s => s === 5 && slots.length > 1 ? .7 : 1), sum = wt.reduce((a, b) => a + b, 0);
    slots.forEach((s, q) => { const m = Math.max(2, Math.min(9, half(rest * wt[q] / sum))); w.d[s] = E(m, s === slots[0] && w.early && i % 2 === 0 ? 4 : 0); });
    const gpShare = (full ? { 7: .25, 4: .55, 3: .3, 2: .5, 1: .25 } : { 6: .25, 3: .35, 2: .3, 1: .25 })[o] || 0, gp = lr >= 8 && i > 1 ? Math.round(lr * gpShare) : 0;
    if (test) { const tm = full ? 13 : 6, D = DIST[p.dist]; w.p = "Test week"; w.test = true;
      w.d[6] = { k: "test", mi: tm + 2, t: `${D.test} test`, segs: [["e", 1], ["m", tm], ["e", 1]], why: `Race a local ${full ? "half" : "10K"} or run ${full ? "13.1 miles" : "6.2 miles"} hard, after a mile of warm-up. ${clock(p.goal / (D.mi / D.testMi) ** 1.06)} or faster points to your goal. Start at goal pace and press once you are settled.` }; }
    else w.d[6] = L(lr, gp ? "Goal-pace miles on tired legs. Rehearse your shoes, fuel and pacing." : light ? "A lighter week so the hard ones can sink in." : o === peakO ? "The key run of the build. Take the start slowly." : lr >= 12 ? "Durability work. Eat 40 to 60 g of carbs an hour." : "Slower than feels natural. Finish feeling you could do more.", gp);
    weeks.push(w);
  }
  // Move from training slots to calendar weekdays, then lay the last week out backwards from the race.
  const runs = {}, D = DIST[p.dist];
  weeks.forEach((w, i) => { for (let k = 0; k < 7; k++) { const x = w.d[slot(k)]; if (x) runs[add(p.start, i * 7 + k)] = x; } });
  for (let r = 0; r <= 6; r++) delete runs[add(p.race, -r)];
  runs[add(p.race, -1)] = E(2);
  runs[add(p.race, -3)] = E(3, 4);
  runs[add(p.race, -5)] = { k: "key", mi: 3, t: "3 with 1 at goal pace", segs: [["e", 1], ["m", 1], ["e", 1]], why: "A short reminder of goal pace." };
  runs[p.race] = { k: "race", mi: half(D.mi * 10) / 10, t: `${D.name}: ${goalText(p.goal)}`, segs: [["m", Math.round(D.mi * 10) / 10]], why: "Start a little slower than goal pace, settle, and save something for the end." };
  for (const d in runs) if (d > p.race) delete runs[d];
  weeks.forEach((w, i) => { w.mi = 0; w.long = null; for (let k = 0; k < 7; k++) { const x = runs[add(p.start, i * 7 + k)]; if (x) { w.mi += x.mi; if (["long", "test", "race"].includes(x.k)) w.long = x; } } delete w.d; });
  return { n, weeks, runs, pace, peakO, testO, peakMiles: Math.max(...weeks.slice(0, -1).map(w => w.mi)), peakLong: Math.max(...weeks.slice(0, -1).map(w => w.long?.k === "long" ? w.long.mi : 0)) };
}

// Honest read of the goal. level: ok | stretch | risky
function assess(p, plan) {
  const D = DIST[p.dist], out = []; let level = "ok"; const worse = l => { if (l === "risky" || level === "ok") level = l; };
  if (p.recent) {
    const src = p.recent.coros ? "COROS's half marathon prediction" : "Your recent race", eq = riegel(p.recent.s, p.recent.mi, D.mi), gap = eq / p.goal - 1;
    if (gap > .08) { worse("risky"); out.push(`${src} points to about ${goalText(Math.round(eq / 60) * 60)}, so ${goalText(p.goal)} is too big a jump for this build. A goal near ${goalText(Math.round(eq * .97 / 60) * 60)} would still be ambitious.`); }
    else if (gap > .015) { worse("stretch"); out.push(`${src} points to about ${goalText(Math.round(eq / 60) * 60)}. ${goalText(p.goal)} is ambitious but not out of reach.`); }
    else out.push(`${src} points to about ${goalText(Math.round(eq / 60) * 60)}, so you have the speed for ${goalText(p.goal)}.`);
  } else out.push("Without a recent race time I can't judge the goal, so your training paces are an estimate. Add one when you have it.");
  if (p.weekly < 8) { worse("risky"); out.push("You are running very little now. Spend a month or two building up to 10 or more easy miles a week before you follow this."); }
  const need = p.dist === "marathon" ? 14 : 9;
  if (plan.peakLong < need) { worse("risky"); out.push(`There is only room to build safely to a ${plan.peakLong}-mile long run. I would pick a later race${p.dist === "marathon" ? " or a half marathon" : ""}.`); }
  else if (p.dist === "marathon" && plan.peakMiles < 30) { worse("stretch"); out.push(`The plan peaks at ${Math.round(plan.peakMiles)} miles a week, which is light for a marathon. Expect the last six miles to be the hard part.`); }
  return { level, notes: out };
}
if (typeof module !== "undefined") module.exports = { MI, pad, iso, day, add, diff, clock, secs, half, goalText, monday, DIST, MIN_WEEKS, riegel, checkProfile, makePaces, buildPlan, assess };
