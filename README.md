# HERMES

**Health, Endurance and Running Mentor for Every Step**

HERMES is a personal running coach that lives in your Claude account. You tell it your name, race, goal time and current mileage, connect COROS if you have one, and it builds a training plan for you.

## What it does

- Builds a week-by-week plan for a **marathon or half marathon**, 4 to 30 weeks out, that starts from the miles you run now
- Shows today's run, and adjusts when you are tired, in pain or behind on mileage
- Tells you plainly when a goal looks too aggressive
- Reads your runs, sleep and fitness from COROS, and can send the plan to your watch
- Answers questions and moves runs when you ask, by text or voice
- Adds optional lifting, 2 or 3 days a week, based on the conjugate method

## Set up your own copy

You need a [Claude](https://claude.ai) account that can create artifacts. A COROS account is optional.

1. In Claude, open your connector settings and connect **COROS**. Skip this if you don't use COROS.
2. Start a new chat and paste this:

   > Make me my own private HERMES from https://github.com/Jack-Dyess/Marathon-Performance-Tracking-App. Follow the instructions in its CLAUDE.md.

3. Open the page Claude gives you, allow COROS when it asks, and fill in the setup screen.

Everyone needs their own copy. Opening someone else's link won't connect your watch.

## Try it without Claude

Download the repository and open `site/index.html` in a browser. You get the plan, lifting, pace targets and check-ins, saved in that browser. COROS, conversation and voice only work inside Claude.

## Your data

This repository contains no one's training data. What you enter is saved with your own copy in your Claude account, or in your browser if you open the file yourself. If you send a plan to COROS, it goes to the COROS account you connected.

## Limits

- Miles and pounds only.
- Garmin isn't supported yet.
- COROS accepts plans of 4 to 16 weeks. For a longer build, HERMES tells you when you can upload.
- Lifting sessions stay in HERMES and are not sent to COROS.
- HERMES was tested with made-up runners and stand-in COROS replies. Check your COROS calendar after your first upload.

HERMES gives training guidance, not medical advice. If you are injured, pregnant, have a health condition or are new to running, talk to a doctor first. Stop and get medical care for chest pain, dizziness or fainting.

## Lifting sources

The lifting is adapted, with much less volume, from Westside Barbell's [conjugate method](https://westside-barbell.com/pages/conjugate-method) and [basic three-day schedule](https://www.westside-barbell.com/a/blog/basic-three-day-conjugate-training-schedule). This project is not affiliated with Westside Barbell or COROS.

## Tests

With Node 22 or later, run `node --test`.
