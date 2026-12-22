# Spartan Trainer

An installable web app that trains for a Spartan Sprint, Super or Beast on your race date. Plain HTML and JavaScript, no dependencies, no build step.

## Run on this PC

```powershell
node server.js
```

Open http://localhost:8123. In Chrome or Edge, use the install icon in the address bar to get a desktop app.

## Install on Android

The app is hosted with GitHub Pages from the `main` branch, so a push updates it. Open https://maestersid.github.io/spartan-trainer/ in Chrome and choose **Add to Home screen > Install**. It works offline after the first load.

Workout data is kept on each device and is never uploaded. Move it with **Profile > Export backup / Import backup**.

## Garmin runs

On the Garmin Connect website (not the phone app), open **Activities**, scroll to the oldest run you want, and choose **Export CSV**. Then use **Progress > Import runs from your watch**. A run on a planned run day completes that session; runs on other days still count toward your longest recent run. Importing the same file twice does not duplicate anything.

## Apple Watch runs

On the iPhone, open the **Health** app, tap your picture, choose **Export All Health Data**, and save the file. Then use **Progress > Import runs from your watch > Choose export.zip**. The export holds all of your health data; the app reads only running workouts, on your device, and uploads nothing.

## Install on iPhone

Open the hosted address in Safari, tap **Share**, then **Add to Home Screen**. Set up your profile in the installed app, which keeps its own data.

## The plan

- On the Profile tab, set the race type, race date, plan start date and course terrain. The defaults are a Beast on May 1, 2027, starting January 1.
- The first two days are baseline tests. Then come weekly blocks through race day: Base, Build, Strength, Peak and Taper, with a lighter week every fourth week.
- Under 8 weeks, the build is very compressed, so long runs rise quickly.
- Mon pull and grip, Tue speed, hills or rough ground, Wed legs and carries, Thu easy run and rope, Fri home circuit, Sat long run, Sun rest.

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

## License

[MIT](LICENSE)
