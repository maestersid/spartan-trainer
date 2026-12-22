# Spartan Trainer

An installable web app that trains for the Spartan Beast on May 1, 2027. Plain HTML and JavaScript, no dependencies, no build step.

## Run on this PC

```powershell
node server.js
```

Open http://localhost:8123. In Chrome or Edge, use the install icon in the address bar to get a desktop app.

## Install on Android

Android only installs web apps served over **HTTPS**, so the folder has to be hosted (GitHub Pages works and is free). Then open the address in Chrome and choose **Add to Home screen > Install**. It works offline after the first load.

Workout data is kept on each device and is never uploaded. Move it with **Profile > Export backup / Import backup**.

## The plan

- Jan 1-2: baseline tests. Jan 4 to May 1: 17 weeks (Base, Build, Strength, Peak, Taper), with cutback weeks 4, 8 and 12.
- Mon pull and grip, Tue speed or hills, Wed legs and carries, Thu easy run and rope, Fri home circuit, Sat long run, Sun rest.

## How it adapts

| Signal | Change |
|---|---|
| Effort 7 or lower on a lift | Suggests 5 lb more |
| Effort 9 or higher | Suggests 5 lb less |
| Latest max pull-ups and hang | Sets the working reps and hold times |
| Recent easy and long run times | Sets run pace targets |
| Longest recent run | Caps this week's long run |
| Average effort 8.5 or higher, or 3 missed days in a week | One set fewer, shorter long run |
| Average effort 5.5 or lower with nothing missed | One set more |
| Weigh-in trend | Food advice |

## Tests

```powershell
node --test
```

This is general training guidance, not medical advice.
