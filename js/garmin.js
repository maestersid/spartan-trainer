// Reads the CSV that Garmin Connect's Activities page exports, and files runs under their dates.
import { buildSession } from './plan.js';

const KM_PER_MILE = 1.609344;

/** Split CSV text into rows, honoring quoted fields. */
export function parseCsv(text) {
	const rows = [];
	let row = [];
	let cell = '';
	let quoted = false;
	const src = text.replace(/^\uFEFF/, '');
	for (let i = 0; i < src.length; i++) {
		const ch = src[i];
		if (quoted) {
			if (ch !== '"') cell += ch;
			else if (src[i + 1] === '"') { cell += '"'; i++; }
			else quoted = false;
		} else if (ch === '"') quoted = true;
		else if (ch === ',') { row.push(cell); cell = ''; }
		else if (ch === '\n' || ch === '\r') {
			if (ch === '\r' && src[i + 1] === '\n') i++;
			row.push(cell);
			rows.push(row);
			row = [];
			cell = '';
		} else cell += ch;
	}
	if (cell !== '' || row.length) rows.push([...row, cell]);
	return rows;
}

/** "01:02:03.4" or "32:15" to minutes; 0 if unreadable. */
function toMinutes(text) {
	const parts = String(text ?? '').split(':').map(Number);
	if (parts.length < 2 || parts.some(Number.isNaN)) return 0;
	return parts.reduce((total, part) => total * 60 + part, 0) / 60;
}

/** One total per day of every running activity: { date: { miles, minutes } }. */
export function readRuns(text, unit = 'mi') {
	const [header = [], ...rows] = parseCsv(text);
	const column = (name) => header.findIndex((h) => h.trim() === name);
	const type = column('Activity Type');
	const date = column('Date');
	const distance = column('Distance');
	// "Time" can be rounded, so prefer the precise columns when present.
	const times = ['Moving Time', 'Elapsed Time', 'Time'].map(column).filter((i) => i >= 0);
	if (type < 0 || date < 0 || distance < 0 || !times.length) {
		throw new Error('This does not look like an English Garmin Connect activities CSV.');
	}

	const days = {};
	for (const row of rows) {
		if (!/running/i.test(row[type] ?? '')) continue;
		const day = /^\d{4}-\d{2}-\d{2}/.exec(row[date] ?? '')?.[0];
		let miles = Number(String(row[distance]).replace(/,/g, ''));
		if (!day || !(miles > 0)) continue;
		if (unit === 'km') miles /= KM_PER_MILE;
		const minutes = times.map((i) => toMinutes(row[i])).find((m) => m > 0) ?? 0;
		const total = (days[day] ??= { miles: 0, minutes: 0 });
		total.miles += miles;
		total.minutes += minutes;
	}
	const round = (n) => Math.round(n * 100) / 100;
	for (const total of Object.values(days)) {
		total.miles = round(total.miles);
		total.minutes = round(total.minutes);
	}
	return days;
}

/**
 * Put imported runs into the state. A run on a planned run day completes that session.
 * Any other run is kept as an extra, which still counts toward your longest recent run.
 */
export function applyRuns(state, days, today) {
	let planned = 0;
	let extra = 0;
	for (const [date, run] of Object.entries(days)) {
		if (date > today) continue;
		const block = buildSession(state, date, { today }).blocks.find((b) => b.track === 'run');
		if (!block) {
			state.extraRuns[date] = run;
			extra++;
			continue;
		}
		const log = state.logs[date] ?? {};
		state.logs[date] = { rpe: null, note: '', ...log, status: 'done', entries: { ...log.entries, [block.id]: run } };
		planned++;
	}
	return { planned, extra };
}
