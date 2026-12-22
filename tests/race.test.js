import test from 'node:test';
import assert from 'node:assert/strict';
import * as plan from '../js/plan.js';

const state = (profile) => ({ profile: { ...plan.DEFAULT_PROFILE, ...profile }, logs: {}, weights: {} });
const longMiles = (s) => Number(/([\d.]+) mi/.exec(s.title)?.[1] ?? 0);

test('any start day, race day, distance and terrain builds a whole plan', () => {
	for (let offset = 0; offset < 7; offset++) {
		for (const length of [21, 45, 70, 121, 200, 400]) {
			for (const raceType of Object.keys(plan.RACE_TYPES)) {
				const startDate = plan.addDays('2027-03-01', offset);
				const raceDate = plan.addDays(startDate, length + offset);
				const s = state({ startDate, raceDate, raceType, terrain: offset % 2 ? 'hilly' : 'flat' });
				const cal = plan.calendar(s.profile);
				const tests = [];
				for (let d = startDate; d <= raceDate; d = plan.addDays(d, 1)) {
					const session = plan.buildSession(s, d, { today: startDate });
					assert.doesNotMatch(JSON.stringify(session), /NaN|undefined|null ×/, `${raceType} ${d}`);
					if (session.title.startsWith('Baseline')) tests.push(d);
					if (d !== raceDate && plan.weekOf(d, cal) > 0) {
						assert.ok(longMiles(session) <= plan.RACE_TYPES[raceType].peakLong, `${raceType} ${d} ${session.title}`);
					}
				}
				assert.equal(tests.length, 2);
				assert.equal(plan.buildSession(s, raceDate).type, 'race');
			}
		}
	}
});

test('a shorter race means shorter long runs', () => {
	const peak = (raceType) => longMiles(plan.buildSession(state({ raceType }), '2027-04-17', { today: '2027-01-01' }));
	assert.deepEqual([peak('sprint'), peak('super'), peak('beast')], [5, 8, 12]);
});

test('terrain picks hills or rough ground', () => {
	const title = (terrain) => plan.buildSession(state({ terrain }), '2027-03-09').title;
	assert.equal(title('hilly'), 'Hill repeats');
	assert.equal(title('flat'), 'Rough ground intervals');
});

test('impossible dates are refused, and bad saved dates fall back to the defaults', () => {
	assert.ok(plan.dateProblem('2027-04-25', '2027-05-01'));
	assert.ok(plan.dateProblem('', '2027-05-01'));
	assert.equal(plan.dateProblem('2027-01-01', '2027-05-01'), '');
	assert.equal(plan.calendar({ startDate: 'x', raceDate: 'y', raceType: 'z' }).race, plan.RACE);
});
