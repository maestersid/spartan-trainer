// Training plan and adaptation rules. Pure functions: no DOM, no storage.
// A "state" is { profile, logs: { [date]: log }, weights: { [date]: lb } }.

export const START = '2027-01-01';
export const FIRST_MONDAY = '2027-01-04';
export const RACE = '2027-05-01';

export const DEFAULT_PROFILE = {
	startWeight: null, goalWeight: null, pullups: 4, hang: 20, pushups: 15,
	longestRun: 3, pace: '9:30', goalPace: '9:00', dbMax: null,
	knee: false, shoulder: false, back: false, heart: false, pullupBar: true,
};

// Saturday miles by week (index 0 is the baseline week). Week 17 is the race.
const LONG_MILES = [0, 3, 3.5, 4, 3, 4.5, 5.5, 6, 5, 7, 8, 9, 7, 10, 11, 12, 7, 0];
const CUTBACK_WEEKS = [4, 8, 12];

const DAY = 86400000;
const toMs = (d) => Date.parse(d + 'T00:00:00Z');
export const addDays = (d, n) => new Date(toMs(d) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((toMs(b) - toMs(a)) / DAY);
export const dayOfWeek = (d) => new Date(toMs(d)).getUTCDay();

export function weekOf(date) {
	if (date < FIRST_MONDAY) return 0;
	return Math.floor(daysBetween(FIRST_MONDAY, date) / 7) + 1;
}

export function phaseOf(week) {
	if (week === 0) return 'Baseline';
	if (week <= 4) return 'Base';
	if (week <= 8) return 'Build';
	if (week <= 12) return 'Strength';
	if (week <= 15) return 'Peak';
	return 'Taper';
}

export function parsePace(text) {
	const m = /^(\d{1,2}):([0-5]\d)$/.exec(String(text).trim());
	return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export function formatPace(seconds) {
	const s = Math.round(seconds);
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const median = (list) => {
	const s = [...list].sort((a, b) => a - b);
	const mid = Math.floor(s.length / 2);
	return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

function logsBefore(state, date) {
	return Object.keys(state.logs).filter((d) => d < date).sort().map((d) => ({ date: d, ...state.logs[d] }));
}

/** Logged values for one exercise field, oldest first. */
export function history(state, id, field, before = '9999-12-31') {
	return logsBefore(state, before)
		.filter((l) => l.status === 'done' && Number(l.entries?.[id]?.[field]) > 0)
		.map((l) => ({ date: l.date, value: Number(l.entries[id][field]), rpe: l.rpe }));
}

const RUN_IDS = ['testrun', 'speedrun', 'easyrun', 'longrun'];

function runs(state, before, ids = RUN_IDS) {
	return logsBefore(state, before)
		.filter((l) => l.status === 'done')
		.flatMap((l) => ids
			.map((id) => ({ date: l.date, id, miles: Number(l.entries?.[id]?.miles), minutes: Number(l.entries?.[id]?.minutes) }))
			.filter((r) => r.miles > 0));
}

/** Planned runs plus imported runs from other days, for judging distance. */
function allRuns(state, before) {
	const extra = Object.entries(state.extraRuns ?? {})
		.filter(([date]) => date < before)
		.map(([date, run]) => ({ date, ...run }));
	return [...runs(state, before), ...extra];
}

/** Pace in seconds per mile for every easy and long run with a time. */
export function paceHistory(state, before = '9999-12-31') {
	return runs(state, before, ['easyrun', 'longrun'])
		.filter((r) => r.minutes > 0)
		.map((r) => ({ date: r.date, value: (r.minutes * 60) / r.miles }));
}

/** Decide whether to back off, hold, or push, from recent effort and missed days. */
export function readiness(state, date, today = date) {
	const logs = logsBefore(state, date);
	if (!logs.length) return { level: 'normal', reason: '' };
	const recent = logs.filter((l) => l.status === 'done' && l.rpe).slice(-5);
	const avg = recent.length ? recent.reduce((t, l) => t + Number(l.rpe), 0) / recent.length : null;

	let missed = 0;
	for (let i = 1; i <= 7; i++) {
		const d = addDays(date, -i);
		// Days that have not happened yet are not missed.
		if (d >= today || d < logs[0].date || dayOfWeek(d) === 0) continue;
		if (state.logs[d]?.status !== 'done') missed++;
	}

	if (missed >= 3) return { level: 'easy', reason: `${missed} sessions missed in the last week. Volume is reduced so you can ramp back safely. Do not make up missed days.` };
	if (recent.length >= 3 && avg >= 8.5) return { level: 'easy', reason: `Recent effort averages ${avg.toFixed(1)}/10. Volume is reduced to let you recover.` };
	if (recent.length >= 4 && avg <= 5.5 && missed === 0) return { level: 'push', reason: `Recent effort averages ${avg.toFixed(1)}/10 with nothing missed. One set added.` };
	return { level: 'normal', reason: '' };
}

/** Weight trend in lb per week over the last 21 days, or null if too little data. */
export function weightTrend(state, today) {
	const points = Object.entries(state.weights)
		.filter(([d]) => d <= today && daysBetween(d, today) <= 21)
		.map(([d, w]) => [daysBetween(START, d), Number(w)])
		.sort((a, b) => a[0] - b[0]);
	if (points.length < 3 || points.at(-1)[0] - points[0][0] < 10) return null;
	const n = points.length;
	const mx = points.reduce((t, p) => t + p[0], 0) / n;
	const my = points.reduce((t, p) => t + p[1], 0) / n;
	const slope = points.reduce((t, p) => t + (p[0] - mx) * (p[1] - my), 0) / points.reduce((t, p) => t + (p[0] - mx) ** 2, 0);
	return slope * 7;
}

export function weightAdvice(state, today) {
	const rate = weightTrend(state, today);
	if (rate === null) return 'Weigh in 3 or more mornings a week. A trend shows after about 10 days.';
	if (rate < -1.75) return `Down ${(-rate).toFixed(1)} lb/week, which is too fast to keep your training quality. Add a snack of 200-300 kcal, mostly carbs around workouts.`;
	if (rate <= -0.5) return `Down ${(-rate).toFixed(1)} lb/week. On track, keep doing what you are doing.`;
	const direction = rate > 0 ? `Up ${rate.toFixed(1)}` : `Down only ${(-rate).toFixed(1)}`;
	return `${direction} lb/week. Trim about 250 kcal a day: liquid calories, late snacks and second helpings are the easy places.`;
}

// ---- Session building ----

const ex = (id, name, rx, track = null) => ({ id, name, rx, track });

function context(state, date, today) {
	const profile = { ...DEFAULT_PROFILE, ...state.profile };
	const week = weekOf(date);
	const ready = readiness(state, date, today);
	const phase = phaseOf(week);
	const cutback = CUTBACK_WEEKS.includes(week);
	let sets = { Baseline: 3, Base: 3, Build: 4, Strength: 4, Peak: 4, Taper: 2 }[phase];
	if (cutback) sets -= 1;
	if (ready.level === 'easy') sets -= 1;
	if (ready.level === 'push' && !cutback && phase !== 'Taper') sets += 1;
	sets = Math.max(2, sets);

	const best = (id, field, fallback) => history(state, id, field, date).at(-1)?.value ?? Number(fallback);
	const paces = paceHistory(state, date).slice(-3).map((p) => p.value);
	const comfortable = paces.length ? median(paces) : parsePace(profile.pace) ?? 570;
	const goal = parsePace(profile.goalPace) ?? 540;

	return { state, date, today, profile, week, phase, cutback, ready, sets, best, comfortable, goal };
}

/** A weighted exercise whose suggested load follows the last logged effort. */
function lift(c, id, name, reps, dumbbell = false) {
	const last = history(c.state, id, 'load', c.date).at(-1);
	let hint = 'pick a weight that leaves 2-3 reps in reserve';
	if (last) {
		let next = last.value;
		if (last.rpe && last.rpe <= 7 && !c.cutback && c.phase !== 'Taper') next += 5;
		if (last.rpe >= 9) next = Math.max(5, next - 5);
		const max = Number(c.profile.dbMax);
		if (dumbbell && max && next >= max) {
			next = max;
			hint = `${next} lb (your dumbbell max: slow the lowering to 3 s or add reps)`;
		} else {
			hint = `${next} lb (last time ${last.value} lb)`;
		}
	}
	return ex(id, name, `${c.sets} × ${reps}, ${hint}`, 'load');
}

function pullups(c) {
	if (c.profile.shoulder) return lift(c, 'assistpull', 'Assisted pull-up, pain-free range', '8');
	const max = c.best('pullup', 'reps', c.profile.pullups);
	if (max < 3) return ex('pullup', 'Pull-ups', `1 max set (log it), then ${c.sets} × 3 slow negatives, 5 s down`, 'reps');
	const work = Math.max(2, Math.round(max * 0.6));
	const extra = max >= 10 ? ', add 5-10 lb' : '';
	return ex('pullup', 'Pull-ups', `1 max set (log it), then ${c.sets} × ${work}${extra}, 90 s rest`, 'reps');
}

function hang(c) {
	if (c.profile.shoulder) return ex('hold', 'Heavy dumbbell hold at sides', `${c.sets} × 40 s (grip without hanging)`, 'secs');
	const best = c.best('hang', 'secs', c.profile.hang);
	return ex('hang', 'Dead hang', `1 max hang (log it), then ${c.sets - 1} × ${Math.max(10, Math.round(best * 0.7))} s`, 'secs');
}

const rope = (c, rx) => (c.profile.knee
	? ex('rope', 'March or bike (knee-friendly swap for rope)', rx)
	: ex('rope', 'Jump rope', rx));

const WARMUP = ex('warmup', 'Warm-up', '5-8 min: easy cardio, leg swings, arm circles, 10 squats');

function strengthPull(c, home) {
	const blocks = [WARMUP];
	const bar = c.profile.pullupBar && !c.profile.shoulder;
	if (home) {
		if (bar) blocks.push(pullups(c), hang(c));
		blocks.push(
			lift(c, 'dbrow', 'One-arm dumbbell row', '10 each side', true),
			lift(c, 'dbpullover', 'Dumbbell pullover', '12', true),
			lift(c, 'dbfly', 'Bent-over reverse fly', '12', true),
			lift(c, 'farmerhome', 'Dumbbell farmer carry', '45 s', true),
			ex('towel', 'Towel wring', `${c.sets} × 30 s each direction`),
		);
	} else {
		blocks.push(
			pullups(c),
			lift(c, 'pulldown', 'Lat pulldown', '8-10'),
			lift(c, 'seatrow', 'Seated cable row', '10'),
			lift(c, 'farmer', 'Farmer carry (per hand)', '40 m'),
			hang(c),
		);
		if (c.week >= 5 && !c.profile.shoulder) blocks.push(ex('pinch', 'Plate pinch or towel hang', `${c.sets} × 20-30 s`));
	}
	return { title: home ? 'Pull and grip (home)' : 'Pull and grip', minutes: 40, blocks };
}

function strengthLegs(c, home) {
	const squat = lift(c, home ? 'gobletsquat' : 'squat', home ? 'Goblet squat' : 'Squat (barbell or goblet)', home ? '12' : '8', home);
	const hinge = c.profile.back
		? ex('bridge', 'Glute bridge', `${c.sets} × 15`)
		: lift(c, home ? 'dbrdl' : 'rdl', 'Romanian deadlift', '10', home);
	const single = c.profile.knee
		? ex('stepup', 'Low step-up', `${c.sets} × 8 each leg, pain-free height`)
		: lift(c, 'lunge', 'Walking lunge (per hand)', '10 each leg', home);
	const carry = home
		? ex('ballcarry', 'Dumbbell bear-hug march', `${c.sets} × 60 s`)
		: lift(c, 'sandbag', 'Sandbag or plate bear-hug carry', '50 m');
	return {
		title: home ? 'Legs and carries (home)' : 'Legs and carries',
		minutes: 40,
		blocks: [WARMUP, squat, hinge, single, carry, ex('plank', 'Plank', '3 × 45 s')],
	};
}

function circuit(c) {
	const rounds = c.sets;
	const pushMax = c.best('pushup', 'reps', c.profile.pushups);
	const finisher = c.profile.pullupBar && !c.profile.shoulder
		? [ex('barfinish', 'Doorway bar finisher', '3 × half your max pull-ups, hanging 10 s after each set'), hang(c)]
		: [];
	return {
		title: 'Home obstacle circuit',
		minutes: finisher.length ? 42 : 35,
		blocks: [
			WARMUP,
			ex('rounds', 'Circuit', `${rounds} rounds, 40 s work and 20 s rest per move`),
			ex('slam', c.profile.shoulder ? 'Med ball Russian twist' : 'Med ball slam (6 lb)', '40 s, fast'),
			lift(c, 'renegade', 'Dumbbell renegade row', '40 s', true),
			rope(c, '40 s'),
			ex('burpee', c.profile.knee ? 'Step-back burpee, no jump' : 'Burpees', '40 s (the Spartan penalty move)'),
			ex('pushup', 'Push-ups', `first round max (log it), then ${Math.max(5, Math.round(pushMax * 0.6))} per round`, 'reps'),
			ex('crawl', 'Bear crawl', '40 s'),
			lift(c, 'suitcase', 'Suitcase hold, one dumbbell', '20 s each side', true),
			...finisher,
		],
	};
}

const miles = (n) => Math.round(n * 2) / 2;

function speedRun(c) {
	const fast = formatPace(Math.max(c.goal - 60, c.comfortable - 75));
	const tempo = formatPace(Math.max(c.goal - 15, c.comfortable - 30));
	const trim = c.ready.level === 'easy' || c.cutback ? 1 : 0;
	let title;
	let work;
	if (c.phase === 'Strength' && c.week % 2 === 0) {
		title = 'Rough ground intervals';
		work = `${7 - trim} × 90 s hard on grass or dirt (treadmill 3% if indoors), easy jog between`;
	} else if (c.week % 2 === 1) {
		title = 'Intervals';
		const long = c.phase === 'Peak';
		work = long
			? `${4 - trim} × 1000 m at ${tempo}/mi, 2 min jog between`
			: `${(c.phase === 'Base' ? 5 : 7) - trim} × 400 m at ${fast}/mi, 90 s jog between`;
	} else {
		title = 'Tempo run';
		const minutes = { Base: 15, Build: 20, Strength: 22, Peak: 25, Taper: 12 }[c.phase] - trim * 4;
		work = `${minutes} min at ${tempo}/mi, comfortably hard`;
	}
	return {
		title,
		minutes: 40,
		blocks: [
			ex('warmup', 'Warm-up jog', '10 min easy'),
			ex('speedrun', title, `${work}. Log total distance and time.`, 'run'),
			ex('cooldown', 'Cool-down', '5 min walk and calf stretch'),
		],
	};
}

function easyRun(c) {
	let distance = { Base: 2.5, Build: 3, Strength: 3, Peak: 3.5, Taper: 2 }[c.phase];
	if (c.ready.level === 'easy' || c.cutback) distance -= 0.5;
	return {
		title: 'Easy run and rope',
		minutes: 40,
		blocks: [
			ex('easyrun', 'Easy run', `${distance} mi at about ${formatPace(c.comfortable + 45)}/mi, able to talk`, 'run'),
			rope(c, '5 × 1 min, 30 s rest'),
			ex('mobility', 'Mobility', '5 min hips, ankles, shoulders'),
		],
	};
}

/** Longest logged run in the last three weeks, falling back to the profile. */
function recentLongest(c) {
	const all = allRuns(c.state, c.date);
	if (!all.length) return Number(c.profile.longestRun);
	const recent = all.filter((r) => daysBetween(r.date, c.date) <= 21);
	if (recent.length) return Math.max(...recent.map((r) => r.miles));
	return Math.max(2, Math.max(...all.map((r) => r.miles)) * 0.7);
}

function longRun(c) {
	let target = LONG_MILES[c.week];
	const notes = [];
	const lighter = c.cutback || c.phase === 'Taper';
	const base = recentLongest(c);
	if (!lighter) target = Math.max(target, Math.min(base - 1, 10));
	if (c.ready.level === 'easy') target *= 0.85;
	// Only cap sessions close to today. Later weeks show the planned build.
	if (daysBetween(c.today, c.date) <= 6) {
		const cap = base + (c.profile.knee ? 1 : 1.5);
		if (target > cap) {
			notes.push(`Planned ${miles(target)} mi, held to ${miles(cap)} mi because your longest recent run is ${base.toFixed(1)} mi.`);
			target = cap;
		}
	}
	const blocks = [ex('longrun', 'Long run', `${miles(target)} mi at about ${formatPace(c.comfortable + 60)}/mi. Walk breaks are fine.`, 'run')];
	if (c.week >= 9 && !lighter) blocks.push(ex('obstacles', 'Trail or obstacle practice', 'Run grass, dirt or trail like a farm course, and stop twice for 15 burpees'));
	if (c.week >= 6) blocks.push(ex('fuel', 'Fuel practice', 'Carry water, take 30 g carbs every 45 min past the first hour'));
	if (c.week >= 14) notes.push('Early May can be warm and humid. Practice running in the warmer part of the day and carry water.');
	return { title: `Long run: ${miles(target)} mi`, minutes: Math.round((target * (c.comfortable + 60)) / 60), blocks, notes };
}

function baseline(c) {
	if (dayOfWeek(c.date) === 5) {
		return {
			title: 'Baseline: strength test',
			minutes: 35,
			blocks: [
				WARMUP,
				ex('pullup', 'Max pull-ups', 'One set, strict, closed grip', 'reps'),
				ex('hang', 'Max dead hang', 'One hang', 'secs'),
				ex('pushup', 'Max push-ups', 'One set, good form', 'reps'),
			],
		};
	}
	return {
		title: 'Baseline: run test',
		minutes: 35,
		blocks: [WARMUP, ex('testrun', 'Timed run', '2 mi at a steady, comfortably hard effort. Log distance and time.', 'run')],
	};
}

function raceWeek(c, dow) {
	if (dow === 1) return { title: 'Light strength', minutes: 25, blocks: [WARMUP, pullups(c), hang(c), ex('squat_bw', 'Bodyweight squat', '2 × 15')] };
	if (dow === 2) return { title: 'Short run with strides', minutes: 30, blocks: [ex('easyrun', 'Easy run', '2 mi, then 4 × 20 s fast', 'run')] };
	if (dow === 4) return { title: 'Shakeout', minutes: 20, blocks: [ex('easyrun', 'Very easy jog', '1.5 mi', 'run')] };
	return { title: 'Rest and pack', minutes: 0, blocks: [ex('pack', 'Race prep', 'Lay out kit, trail shoes, hydration, fuel. Sleep 8 hours.')] };
}

/** The workout for one date. `home` swaps gym sessions for home versions. */
export function buildSession(state, date, { today = date, home = false } = {}) {
	const none = (type, title, text) => ({ type, title, minutes: 0, blocks: [], notes: [text], adjustments: [], week: weekOf(date), phase: '' });
	if (date < START) return none('pre', 'Plan starts January 1', 'Use the time to set up your profile and take a starting weight.');
	if (date > RACE) return none('done', 'Race complete', 'Log how it went, then recover.');
	if (date === RACE) return none('race', 'Race day: Spartan Beast', 'Start slow, save your grip for the obstacles, eat and drink early. Finish strong.');
	const dow = dayOfWeek(date);
	if (dow === 0) return { ...none('rest', 'Rest day', 'Full rest. A walk and some stretching are fine.'), phase: phaseOf(weekOf(date)) };

	const c = context(state, date, today);
	const canGoHome = c.week > 0 && c.week < 17 && (dow === 1 || dow === 3);
	let session;
	if (c.week === 0) session = baseline(c);
	else if (c.week === 17) session = raceWeek(c, dow);
	else session = [null, () => strengthPull(c, home), () => speedRun(c), () => strengthLegs(c, home), () => easyRun(c), () => circuit(c), () => longRun(c)][dow]();

	const adjustments = c.ready.reason ? [c.ready.reason] : [];
	return {
		type: 'work', week: c.week, phase: c.phase, canGoHome, ...session,
		notes: [...(c.cutback ? ['Cutback week: lower volume on purpose so the work sinks in.'] : []), ...(session.notes ?? [])],
		adjustments,
	};
}
