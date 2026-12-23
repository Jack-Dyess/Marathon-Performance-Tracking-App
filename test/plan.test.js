// Run with: node --test
const test = require("node:test"), assert = require("node:assert/strict");
const g = require("../site/plan.js"), e = require("../site/engine.js");
const NOW = "2026-12-22", START = g.monday(NOW);
const make = o => ({ name: "Sam", dist: "marathon", race: "2027-04-11", goal: 14400, weekly: 20, longest: 8, days: 4, longDay: "sun", lift: 3, recent: null, thrHr: null, start: START, made: NOW, ...o });
const empty = () => ({ runs: [], health: [], lifts: [], log: {} });
function* runners() {
  for (const dist of ["marathon", "half"]) for (const weeks of [4, 5, 7, 10, 13, 16, 22, 30]) for (const wd of [0, 5, 6]) for (const weekly of [0, 5, 13, 30, 60, 110]) for (const days of [3, 4, 5, 6]) for (const longDay of ["sat", "sun"])
    yield make({ dist, race: g.add(START, (weeks - 1) * 7 + wd), weekly, days, longDay, longest: Math.min(20, weekly / 3), goal: dist === "half" ? 7200 : 14400 });
}
test("every plan is complete, climbs gently and protects race week", () => {
  let count = 0;
  for (const p of runners()) {
    if (g.checkProfile(p, NOW).length) continue; count++;
    const plan = e.setProfile(p), tag = JSON.stringify(p), long = [];
    assert.equal(plan.runs[p.race].k, "race", tag);
    for (const [d, x] of Object.entries(plan.runs)) {
      assert.ok(d >= p.start && d <= p.race, tag);
      assert.ok(x.mi >= 2 && Number.isInteger(x.mi * 2) || x.k === "race", `${tag} ${d} ${x.t}`);
      assert.ok(x.segs.every(s => s[0] === "x" ? s[1] >= 2 && s[2] > 0 : s[1] > 0), `${tag} ${JSON.stringify(x)}`);
      if (x.k !== "race") assert.ok(Math.abs(x.segs.reduce((a, s) => a + (s[0] === "x" ? (s[3] === "mi" ? s[1] * s[2] : 0) : s[1]), 0) - x.mi) < .01, `${tag} segments do not add up: ${JSON.stringify(x)}`);
      const left = g.diff(d, p.race); if (left > 0 && left < 7) assert.ok(x.mi <= 3, `${tag} ${d} ${x.t}`);
    }
    plan.weeks.slice(0, -1).forEach((w, i) => { if (w.long?.k === "long") long.push(w.long.mi); if (i) assert.ok(w.mi <= Math.max(...plan.weeks.slice(0, i).map(q => q.mi)) * 1.22 + 4, `${tag} week ${i + 1} jumps to ${w.mi}`); });
    assert.ok(Math.max(0, ...long) <= 20, tag);
  }
  assert.ok(count > 500);
});
test("COROS uploads stay inside its limits", () => {
  for (const p of runners()) {
    if (g.checkProfile(p, NOW).length) continue; const plan = e.setProfile(p), c = e.corosPlan(empty(), NOW);
    if (plan.n > 16) { assert.equal(c, null); continue; }
    const { planInfo, phaseInfo, courseList } = c.body, tag = JSON.stringify(p);
    assert.equal(phaseInfo.periodization.reduce((a, q) => a + q.durationWeeks, 0), planInfo.totalWeeks, tag);
    for (const x of courseList) { assert.ok(x.courseName.length <= 100); for (const s of x.sections) { if ([1, 4].includes(s.sectionType)) assert.ok(s.targetValue <= 10000, tag); if (s.sets) assert.ok(s.repeats <= 20 && s.sets.every(q => q.targetValue > 0)); else assert.ok(s.targetValue > 0 && s.intensityValueStart >= 120 && s.intensityValueEnd <= 1499, tag + JSON.stringify(s)); } }
  }
});
test("lifting never lands close to the race or on the day after the long run", () => {
  for (const p of runners()) {
    if (g.checkProfile(p, NOW).length) continue; e.setProfile(p);
    for (let d = p.start; d <= p.race; d = g.add(d, 1)) { const l = e.lift(empty(), d); if (!l) continue; assert.ok(!/undefined|NaN/.test(JSON.stringify(l)));
      const left = g.diff(d, p.race); assert.ok(left >= 4 && (l.k === "upper" || left >= 11)); assert.notEqual(g.day(d).getDay(), p.longDay === "sat" ? 0 : 1); }
  }
  e.setProfile(make({ lift: 0 })); assert.equal(e.lift(empty(), g.add(START, 1)), null);
});
test("goals are read honestly", () => {
  const read = o => { const p = make(o); return g.assess(p, e.setProfile(p)).level; };
  assert.equal(read({ weekly: 35, longest: 14, days: 5, goal: 12600, recent: { mi: 13.1094, s: 5800 } }), "ok");
  assert.equal(read({ weekly: 35, longest: 14, days: 5, goal: 10800, recent: { mi: 13.1094, s: 6300 } }), "risky");
  assert.equal(read({ weekly: 3, longest: 2 }), "risky");
  assert.ok(g.checkProfile(make({ race: "2027-01-05" }), NOW).length); assert.ok(g.checkProfile(make({ race: "2027-02-31" }), NOW).length); assert.deepEqual(g.checkProfile(make({}), NOW), []);
});
test("check-ins change today's run, and missed volume trims the week", () => {
  const p = make({}); e.setProfile(p); const d = g.add(START, 6), s = empty();
  s.log[d] = { feel: "sore" }; assert.equal(e.directive(s, d).status, "rest");
  s.log[d] = { feel: "tired" }; assert.ok(e.directive(s, d).x.mi < e.planDay(d).mi);
  const late = empty(); late.now = g.add(START, 57); late.health = [{ d: g.add(START, 60) }]; assert.ok(e.weekScale(late, 8) < .7);
});
test("COROS text is parsed", () => {
  const r = e.parseRuns(JSON.stringify("Records\n\n1. Outdoor Run — 2026-12-20\n   Duration: 1:00:00 | Distance: 10.00 km\n   Avg HR: 141 bpm\n   LabelId: 1 | SportType: 100"));
  assert.deepEqual(r.map(x => [x.d, x.s, x.hr, x.in]), [["2026-12-20", 3600, 141, false]]);
  assert.equal(e.parseFitness("VO2max: 50\nHalf Marathon Prediction: 1:50:00\nMarathon Prediction: 3:55:00\nThreshold HR: 170 bpm").thrHr, 170);
});
