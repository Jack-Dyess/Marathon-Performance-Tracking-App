# HERMES

A running coach page that builds a plan from a setup screen. It holds no personal data: never commit anyone's runs, health data or saved profile here.

## Making someone their own copy
1. Publish the three files in `site/` as one new private artifact, at the paths `index.html`, `plan.js` and `engine.js`, unchanged. Title: "HERMES running coach".
2. Declare these capabilities on it:
   ```json
   {
     "mcp": {"servers": [{"server": "COROS", "tools": ["querySportRecords", "queryDailyHealthData", "queryEvoLab", "createScheduledWorkout", "queryTrainingPlanLibrary", "createTrainingPlan", "updateTrainingPlan"]}]},
     "db": {"rules": [{"path": "log", "read": "admin", "write": "admin"}]},
     "sample": {}, "tts": {}, "dictation": {}
   }
   ```
   `server` must match the name of their COROS connector. Leave `mcp` out if they don't use COROS.
3. Give them the link and tell them to fill in the setup screen. Don't fill it in for them.

## Files
- `site/plan.js`: setup checks (`checkProfile`), paces (`makePaces`), the plan generator (`buildPlan`) and the goal check (`assess`).
- `site/engine.js`: the daily recommendation (`directive`), COROS text parsing, lifting (`lift`), COROS uploads and the read of the runner's history (`weakSpot`). `setProfile` must run first.
- `site/index.html`: the page, setup screen, charts and connections. Everything lives in the `log` collection: `profile`, `plan` (what COROS holds), `lifts`, and one document per date. Outside Claude it uses the browser's localStorage.
- `test/plan.test.js`: run with `node --test`.

## Rules the code relies on
- Weeks run Monday to Sunday. Weeks are counted back from the race, so lighter weeks, the test, the peak and the taper always land in the same place.
- The day after the long run is always off. The last six days before the race are laid out by date.
- Training paces come from a recent race or COROS's prediction, not from the goal. Only goal pace comes from the goal.
- COROS rejects a warm-up or cool-down over 10,000 m, and plans outside 4 to 16 weeks.
- The COROS connector can't create strength workouts, so lifts stay in the page.
