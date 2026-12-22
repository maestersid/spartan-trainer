// Files imported runs into the training log, whichever watch they came from.
import { buildSession } from './plan.js';

/** Round the daily totals: { date: { miles, minutes } }. */
export function roundDays(days) {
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
