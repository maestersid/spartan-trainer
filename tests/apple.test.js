import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { readAppleRuns } from '../js/apple.js';

const run = (start, miles, extra = '') => `<Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="30" durationUnit="min" startDate="${start} -0500"${extra}>
 <WorkoutEvent type="x"/>
 <WorkoutStatistics type="HKQuantityTypeIdentifierDistanceWalkingRunning" sum="${miles}" unit="mi"/>
</Workout>`;
const XML = `<?xml version="1.0"?><!DOCTYPE HealthData [<!ELEMENT Workout (x)*>]><HealthData>
${'<Record type="HKQuantityTypeIdentifierHeartRate" value="100"/>\n'.repeat(5000)}
${run('2027-01-07 06:00:00', 3)}
${run('2027-01-07 06:01:00', 2.9)}
${run('2027-01-07 18:00:00', 1)}
<Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="50" durationUnit="min" totalDistance="8.04672" totalDistanceUnit="km" startDate="2027-01-09 07:00:00 -0500"/>
<Workout workoutActivityType="HKWorkoutActivityTypeCycling" duration="30" startDate="2027-01-10 07:00:00 -0500"></Workout>
</HealthData>`;
const EXPECTED = { '2027-01-07': { miles: 4, minutes: 60 }, '2027-01-09': { miles: 5, minutes: 50 } };

/** A one-file zip, enough for the reader (it does not check CRCs). */
function zip(name, text) {
	const data = deflateRawSync(text);
	const file = Buffer.from(name);
	const local = Buffer.alloc(30);
	local.writeUInt32LE(0x04034b50, 0);
	local.writeUInt16LE(file.length, 26);
	const central = Buffer.alloc(46);
	central.writeUInt32LE(0x02014b50, 0);
	central.writeUInt16LE(8, 10);
	central.writeUInt32LE(data.length, 20);
	central.writeUInt16LE(file.length, 28);
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt32LE(46 + file.length, 12);
	end.writeUInt32LE(30 + file.length + data.length, 16);
	return new Blob([local, file, data, central, file, end]);
}

test('runs are read from export.xml, with duplicates counted once', async () => {
	assert.deepEqual(await readAppleRuns(new Blob([XML])), EXPECTED);
});

test('runs are read from inside export.zip', async () => {
	assert.deepEqual(await readAppleRuns(zip('apple_health_export/export.xml', XML)), EXPECTED);
});

test('other files are rejected', async () => {
	await assert.rejects(readAppleRuns(new Blob(['hello'])), /not an Apple Health/);
	await assert.rejects(readAppleRuns(zip('notes.txt', 'hi')), /No export\.xml/);
});
