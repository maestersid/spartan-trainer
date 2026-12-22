import test from 'node:test';
import assert from 'node:assert/strict';
import * as plan from '../js/plan.js';
import { normalize, VERSION } from '../js/store.js';

const empty = () => ({ profile: { ...plan.DEFAULT_PROFILE }, logs: {}, weights: {} });
const done = (entries = {}, rpe = 7) => ({ status: 'done', rpe, entries });
const rx = (session, id) => session.blocks.find((b) => b.id === id)?.rx;

test('every day from the start to the race builds, with any injury mix', () => {
	for (const flags of [{}, { knee: true, shoulder: true, back: true, heart: true }]) {
		const state = empty();
		Object.assign(state.profile, flags);
		for (let d = plan.START; d <= plan.RACE; d = plan.addDays(d, 1)) {
			for (const home of [false, true]) {
				const s = plan.buildSession(state, d, { today: plan.START, home });
				assert.ok(s.title, d);
				assert.doesNotMatch(JSON.stringify(s), /NaN|undefined|null ×/, d);
				if (plan.dayOfWeek(d) === 0) assert.equal(s.type, 'rest');
				else if (plan.dayOfWeek(d) !== 6) assert.ok(s.minutes <= 45, `${d} is ${s.minutes} min`);
			}
		}
	}
});

test('calendar lines up with the race', () => {
	assert.equal(plan.dayOfWeek(plan.RACE), 6);
	assert.equal(plan.weekOf(plan.RACE), 17);
	assert.equal(plan.buildSession(empty(), plan.RACE).type, 'race');
});

test('load goes up after an easy session and down after a brutal one', () => {
	const state = empty();
	state.logs['2027-01-04'] = done({ pulldown: { load: 100 } }, 6);
	assert.match(rx(plan.buildSession(state, '2027-01-11'), 'pulldown'), /105 lb/);
	state.logs['2027-01-04'].rpe = 10;
	assert.match(rx(plan.buildSession(state, '2027-01-11'), 'pulldown'), /95 lb/);
});

test('pull-up sets follow the latest max', () => {
	const state = empty();
	state.logs['2027-01-04'] = done({ pullup: { reps: 10 } });
	assert.match(rx(plan.buildSession(state, '2027-01-11'), 'pullup'), /× 6, add/);
});

test('hard weeks and missed weeks ease off', () => {
	const hard = empty();
	for (const d of ['2027-01-04', '2027-01-05', '2027-01-06']) hard.logs[d] = done({}, 9);
	assert.equal(plan.readiness(hard, '2027-01-07').level, 'easy');
	const gone = empty();
	gone.logs['2027-01-04'] = done();
	assert.equal(plan.readiness(gone, '2027-01-18').level, 'easy');
});

test('long run is capped near today but not in the preview of later weeks', () => {
	const state = empty();
	state.logs['2027-03-20'] = done({ longrun: { miles: 3, minutes: 33 } });
	assert.match(plan.buildSession(state, '2027-03-27', { today: '2027-03-27' }).title, /4\.5 mi/);
	assert.match(plan.buildSession(state, '2027-04-17', { today: '2027-03-27' }).title, /12 mi/);
});

test('weight advice reads the trend', () => {
	const state = empty();
	state.weights = { '2027-01-01': 200, '2027-01-08': 199, '2027-01-15': 198 };
	assert.ok(Math.abs(plan.weightTrend(state, '2027-01-15') + 1) < 0.01);
	assert.match(plan.weightAdvice(state, '2027-01-15'), /On track/);
});

test('backups are validated', () => {
	assert.throws(() => normalize({}));
	assert.throws(() => normalize(null));
	assert.equal(normalize({ version: VERSION, logs: {}, weights: {} }).profile.pullups, 4);
});
