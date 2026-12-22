import test from 'node:test';
import assert from 'node:assert/strict';
import { readRuns } from '../js/garmin.js';
import { applyRuns } from '../js/runs.js';
import { DEFAULT_PROFILE, buildSession } from '../js/plan.js';

const CSV = `Activity Type,Date,Title,Distance,Time,Avg Pace,Moving Time
Running,2027-01-07 06:00:00,"Morning, easy",2.00,00:20:00,10:00,00:19:30
Trail Running,2027-01-07 18:00:00,Second,1.00,00:11:00,11:00,00:10:30
Cycling,2027-01-07 12:00:00,Bike,10.00,00:40:00,--,00:40:00
Running,2027-01-10 08:00:00,Sunday,4.00,00:42:00,10:30,00:42:00
Running,2027-02-01 08:00:00,Future,3.00,00:30:00,10:00,00:30:00
`;
const empty = () => ({ profile: { ...DEFAULT_PROFILE }, logs: {}, weights: {}, extraRuns: {} });

test('runs are totaled per day and other sports are ignored', () => {
	assert.deepEqual(readRuns(CSV)['2027-01-07'], { miles: 3, minutes: 30 });
	assert.equal(readRuns(CSV, 'km')['2027-01-10'].miles, 2.49);
	assert.throws(() => readRuns('a,b\n1,2'));
});

test('planned days are completed, others kept as extras, re-import is harmless', () => {
	const state = empty();
	for (let i = 0; i < 2; i++) assert.deepEqual(applyRuns(state, readRuns(CSV), '2027-01-12'), { planned: 1, extra: 1 });
	assert.equal(state.logs['2027-01-07'].status, 'done');
	assert.equal(state.logs['2027-01-07'].entries.easyrun.miles, 3);
	assert.deepEqual(Object.keys(state.extraRuns), ['2027-01-10']);
});

test('the doorway bar appears in home sessions only when you have one', () => {
	const ids = (profile, date) => buildSession({ ...empty(), profile }, date, { home: true }).blocks.map((b) => b.id);
	assert.ok(ids(DEFAULT_PROFILE, '2027-01-04').includes('pullup'));
	assert.ok(ids(DEFAULT_PROFILE, '2027-01-08').includes('hang'));
	assert.ok(!ids({ ...DEFAULT_PROFILE, pullupBar: false }, '2027-01-04').includes('pullup'));
});
