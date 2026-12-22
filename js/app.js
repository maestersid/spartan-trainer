import * as plan from './plan.js';
import { load, save, normalize } from './store.js';
import { lineChart } from './chart.js';
import { readRuns } from './garmin.js';
import { readAppleRuns } from './apple.js';
import { applyRuns } from './runs.js';

let state = load();
const view = document.getElementById('view');

const localToday = () => {
	const d = new Date();
	return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
let tab = state.setupDone ? 'today' : 'profile';
const planStart = () => plan.calendar(state.profile).start;
let selected = localToday() < planStart() ? planStart() : localToday();

const escape = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const pretty = (d) => new Date(d + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

function persist() {
	try {
		save(state);
		return true;
	} catch {
		alert('Could not save. Browser storage is full or blocked.');
		return false;
	}
}

// ---- Today ----

const FIELDS = {
	load: [['load', 'Weight used (lb)']],
	reps: [['reps', 'Max reps']],
	secs: [['secs', 'Best seconds']],
	run: [['miles', 'Miles'], ['minutes', 'Minutes']],
};

function renderToday() {
	const today = localToday();
	const log = state.logs[selected] ?? {};
	const s = plan.buildSession(state, selected, { today, home: log.home });
	const cal = plan.calendar(state.profile);
	const toRace = plan.daysBetween(today, cal.race);
	const meta = [s.week > 0 && s.week <= cal.weeks ? `Week ${s.week} of ${cal.weeks}` : '', s.phase, s.minutes ? `about ${s.minutes} min` : ''].filter(Boolean).join(' · ');

	const blocks = s.blocks.map((b) => `
		<li>
			<strong>${escape(b.name)}</strong><span>${escape(b.rx)}</span>
			${(FIELDS[b.track] ?? []).map(([field, text]) => `
				<label>${text}<input type="number" min="0" step="any" inputmode="decimal" name="${b.id}.${field}" value="${escape(log.entries?.[b.id]?.[field])}"></label>`).join('')}
		</li>`).join('');

	const canLog = s.blocks.length > 0 || s.type === 'race';
	view.innerHTML = `
		<p class="muted">${toRace >= 0 ? `${toRace} days to race day` : 'Race is done'}</p>
		<div class="datebar">
			<button data-step="-1" aria-label="Previous day">‹</button>
			<input type="date" id="date" value="${selected}">
			<button data-step="1" aria-label="Next day">›</button>
		</div>
		<h2>${escape(s.title)}</h2>
		<p class="muted">${pretty(selected)}${meta ? ' · ' + meta : ''}</p>
		${state.profile.heart ? '<p class="note warn">⚠ You flagged a health condition. Get your doctor\'s clearance before hard sessions.</p>' : ''}
		${s.adjustments.map((a) => `<p class="note adjust">↻ ${escape(a)}</p>`).join('')}
		${s.notes.map((n) => `<p class="note">${escape(n)}</p>`).join('')}
		${s.canGoHome ? `<label class="check"><input type="checkbox" id="home" ${log.home ? 'checked' : ''}> Training at home today</label>` : ''}
		<form id="log">
			<ul class="blocks">${blocks}</ul>
			${canLog ? `
				<label>Effort, 1 (easy) to 10 (all out)<input type="number" name="rpe" min="1" max="10" inputmode="numeric" value="${escape(log.rpe)}"></label>
				<label>Notes<textarea name="note" rows="2">${escape(log.note)}</textarea></label>
				<div class="row">
					<button class="primary" name="status" value="done">${log.status === 'done' ? 'Update log' : 'Mark done'}</button>
					<button name="status" value="skipped" formnovalidate>Skipped</button>
				</div>
				<p id="saved" class="muted">${log.status ? `Logged as ${log.status}.` : ''}</p>` : ''}
		</form>`;

	view.querySelector('#date').addEventListener('change', (e) => { if (e.target.value) { selected = e.target.value; render(); } });
	view.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
		selected = plan.addDays(selected, Number(b.dataset.step));
		render();
	}));
	view.querySelector('#home')?.addEventListener('change', (e) => {
		state.logs[selected] = { ...log, home: e.target.checked };
		persist();
		render();
	});
	view.querySelector('#log').addEventListener('submit', (e) => {
		e.preventDefault();
		if (selected > today) {
			alert('This day has not happened yet.');
			return;
		}
		const data = new FormData(e.target);
		const entries = {};
		for (const [key, value] of data) {
			const [id, field] = key.split('.');
			if (field && value !== '') (entries[id] ??= {})[field] = Number(value);
		}
		state.logs[selected] = {
			status: e.submitter.value,
			rpe: data.get('rpe') ? Number(data.get('rpe')) : null,
			note: data.get('note'),
			home: log.home ?? false,
			entries,
		};
		if (persist()) render();
	});
}

// ---- Plan ----

function renderPlan() {
	const today = localToday();
	const cal = plan.calendar(state.profile);
	const current = plan.weekOf(today < cal.start ? cal.start : today, cal);
	let html = `<h2>Training plan</h2><p class="muted">${plan.RACE_TYPES[cal.type].label} on ${pretty(cal.race)}, ${new Date(cal.race + 'T00:00:00').getFullYear()}</p>`;
	for (let week = 0; week <= cal.weeks; week++) {
		const first = week ? plan.addDays(cal.firstMonday, (week - 1) * 7) : cal.start;
		const days = [];
		for (let d = first; plan.weekOf(d, cal) === week && d <= cal.race; d = plan.addDays(d, 1)) {
			const s = plan.buildSession(state, d, { today });
			const status = state.logs[d]?.status;
			const mark = status === 'done' ? '✓' : status === 'skipped' ? '✕' : '';
			days.push(`<li><button data-date="${d}"><span>${pretty(d)}</span><span>${escape(s.title)}</span><span>${mark}</span></button></li>`);
		}
		html += `<details class="card" ${week === current ? 'open' : ''}>
			<summary>${week ? `Week ${week}` : 'Start'} · ${plan.phaseOf(week, cal)}</summary>
			<ul class="week">${days.join('')}</ul></details>`;
	}
	view.innerHTML = html;
	view.querySelectorAll('[data-date]').forEach((b) => b.addEventListener('click', () => {
		selected = b.dataset.date;
		show('today');
	}));
}

// ---- Progress ----

function renderProgress() {
	const today = localToday();
	const points = (id, field) => plan.history(state, id, field);
	const weights = Object.entries(state.weights).sort().map(([date, value]) => ({ date, value }));
	const done = Object.values(state.logs).filter((l) => l.status === 'done').length;
	const goal = Math.round(Number(state.profile.goalWeight) || 0);

	view.innerHTML = `
		<h2>Progress</h2>
		<p class="muted">${done} session${done === 1 ? '' : 's'} completed</p>
		<form id="weigh" class="card">
			<h3>Weigh-in</h3>
			<div class="row">
				<label>Date<input type="date" name="date" value="${today}" max="${today}" required></label>
				<label>Weight (lb)<input type="number" name="lb" min="80" max="500" step="0.1" inputmode="decimal" required></label>
			</div>
			<button class="primary">Save weight</button>
			<p class="note">${escape(plan.weightAdvice(state, today))}</p>
		</form>
		<section class="card">
			<h3>Import runs from your watch</h3>
			<p><strong>Garmin</strong></p>
			<p class="muted">On the Garmin Connect website, open Activities, scroll to the oldest run you want, then choose Export CSV.</p>
			<label>Distance units in that file<select id="unit"><option value="mi">Miles</option><option value="km">Kilometers</option></select></label>
			<label class="filebutton">Choose Activities CSV<input type="file" id="garmin" accept=".csv,text/csv"></label>
			<p><strong>Apple Watch</strong></p>
			<p class="muted">On the iPhone, open the Health app, tap your picture, choose Export All Health Data and save the file. Large exports take a minute to read.</p>
			<label class="filebutton">Choose export.zip<input type="file" id="apple" accept=".zip,.xml,application/zip,text/xml"></label>
			<p id="importing" class="muted" role="status"></p>
		</section>
		<div id="charts"></div>
		<section class="card">
			<h3>Eating for the goal</h3>
			<ul>
				<li>Protein at every meal, about ${goal ? `${goal} g` : '1 g per pound of goal weight'} a day.</li>
				<li>Half the plate vegetables or fruit at lunch and dinner.</li>
				<li>Put carbs around training. Do not diet hard on long-run days.</li>
				<li>Cut liquid calories and limit alcohol.</li>
				<li>Sleep 7 hours or more. Short sleep drives hunger and slows recovery.</li>
			</ul>
			<p class="muted">General guidance, not medical or dietitian advice.</p>
		</section>`;

	const charts = view.querySelector('#charts');
	charts.append(
		lineChart('Body weight (lb)', weights),
		lineChart('Max pull-ups', points('pullup', 'reps')),
		lineChart('Dead hang (seconds)', points('hang', 'secs')),
		lineChart('Long run (miles)', points('longrun', 'miles')),
		lineChart('Easy and long run pace (min/mi, lower is faster)', plan.paceHistory(state), plan.formatPace),
	);

	const importRuns = (id, reader) => view.querySelector(id).addEventListener('change', async (e) => {
		const input = e.target;
		const file = input.files[0];
		if (!file) return;
		const status = view.querySelector('#importing');
		status.textContent = 'Reading the file...';
		try {
			const days = await reader(file);
			const { planned, extra } = applyRuns(state, days, today);
			if (!persist()) return;
			if (tab === 'progress') render();
			alert(planned + extra ? `Imported ${planned} planned run day(s) and ${extra} extra run day(s).` : 'No runs found to import.');
		} catch (error) {
			status.textContent = '';
			input.value = '';
			alert(`Import failed: ${error.message}`);
		}
	});
	importRuns('#garmin', async (file) => readRuns(await file.text(), view.querySelector('#unit').value));
	importRuns('#apple', readAppleRuns);

	view.querySelector('#weigh').addEventListener('submit', (e) => {
		e.preventDefault();
		const data = new FormData(e.target);
		state.weights[data.get('date')] = Number(data.get('lb'));
		if (persist()) render();
	});
}

// ---- Profile ----

const NUMBERS = [
	['startWeight', 'Starting weight (lb)'],
	['goalWeight', 'Goal weight (lb)'],
	['pullups', 'Max strict pull-ups'],
	['hang', 'Max dead hang (seconds)'],
	['pushups', 'Max push-ups'],
	['longestRun', 'Longest run in the last month (miles)'],
	['dbMax', 'Heaviest each dumbbell goes (lb, optional)'],
];
const DATES = [['startDate', 'Plan start date'], ['raceDate', 'Race date']];
const CHOICES = [
	['raceType', 'Race type', Object.entries(plan.RACE_TYPES).map(([value, race]) => [value, race.label])],
	['terrain', 'Course terrain', [['flat', 'Mostly flat'], ['hilly', 'Hilly']]],
];
const PACES = [['pace', 'Comfortable pace (min:sec per mile)'], ['goalPace', 'Goal pace (min:sec per mile)']];
const FLAGS = [
	['pullupBar', 'I have a pull-up bar at home'],
	['knee', 'Knee, shin or foot trouble'],
	['shoulder', 'Shoulder or elbow trouble'],
	['back', 'Lower back trouble'],
	['heart', 'Heart, blood pressure or other medical condition'],
];

function renderProfile() {
	const p = state.profile;
	view.innerHTML = `
		<h2>${state.setupDone ? 'Profile' : 'Set up your profile'}</h2>
		${state.setupDone ? '' : '<p class="note">The values shown are starting guesses. Correct them: the plan is built from these.</p>'}
		<form id="profile" class="card">
			${CHOICES.map(([k, t, options]) => `<label>${t}<select name="${k}">${options.map(([value, text]) => `<option value="${value}" ${p[k] === value ? 'selected' : ''}>${text}</option>`).join('')}</select></label>`).join('')}
			${DATES.map(([k, t]) => `<label>${t}<input type="date" name="${k}" value="${escape(p[k])}" required></label>`).join('')}
			${NUMBERS.map(([k, t]) => `<label>${t}<input type="number" min="0" step="any" inputmode="decimal" name="${k}" value="${escape(p[k])}" ${k === 'dbMax' ? '' : 'required'}></label>`).join('')}
			${PACES.map(([k, t]) => `<label>${t}<input name="${k}" value="${escape(p[k])}" pattern="\\d{1,2}:[0-5]\\d" required></label>`).join('')}
			${FLAGS.map(([k, t]) => `<label class="check"><input type="checkbox" name="${k}" ${p[k] ? 'checked' : ''}> ${t}</label>`).join('')}
			<button class="primary">Save profile</button>
		</form>
		<section class="card">
			<h3>Backup</h3>
			<p class="muted">Data stays on this device. Export a file to back it up or move it to another device.</p>
			<div class="row">
				<button id="export">Export backup</button>
				<label class="filebutton">Import backup<input type="file" id="import" accept="application/json,.json"></label>
			</div>
		</section>`;

	view.querySelector('#profile').addEventListener('submit', (e) => {
		e.preventDefault();
		const data = new FormData(e.target);
		const problem = plan.dateProblem(data.get('startDate'), data.get('raceDate'));
		if (problem) {
			alert(problem);
			return;
		}
		for (const [k] of [...DATES, ...CHOICES]) p[k] = data.get(k);
		if (selected < p.startDate || selected > p.raceDate) selected = localToday() < p.startDate ? p.startDate : localToday();
		for (const [k] of NUMBERS) p[k] = data.get(k) === '' ? null : Number(data.get(k));
		for (const [k] of PACES) p[k] = data.get(k);
		for (const [k] of FLAGS) p[k] = data.has(k);
		const first = !state.setupDone;
		state.setupDone = true;
		if (!persist()) return;
		if (first) show('today');
		else alert('Profile saved.');
	});

	view.querySelector('#export').addEventListener('click', () => {
		const a = document.createElement('a');
		a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
		a.download = `spartan-backup-${localToday()}.json`;
		a.click();
		URL.revokeObjectURL(a.href);
	});

	view.querySelector('#import').addEventListener('change', async (e) => {
		const file = e.target.files[0];
		if (!file) return;
		try {
			const next = normalize(JSON.parse(await file.text()));
			if (!confirm('Replace all data on this device with the backup?')) return;
			state = next;
			if (persist()) show('today');
		} catch (error) {
			alert(`Import failed: ${error.message}`);
		}
	});
}

// ---- Shell ----

const VIEWS = { today: renderToday, plan: renderPlan, progress: renderProgress, profile: renderProfile };

function render() {
	document.querySelectorAll('nav button').forEach((b) => b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false'));
	VIEWS[tab]();
}

function show(next) {
	tab = next;
	render();
	window.scrollTo(0, 0);
}

document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => show(b.dataset.tab)));
render();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
// Ask the browser not to evict saved workouts when storage runs low.
navigator.storage?.persist?.();
