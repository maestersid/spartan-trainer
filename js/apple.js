// Reads an Apple Health export (export.zip or export.xml), where Apple Watch runs are kept.
// The file can be hundreds of megabytes, so it is scanned as a stream and never held whole.
import { roundDays } from './runs.js';

const MILES_PER = { mi: 1, km: 1 / 1.609344, m: 1 / 1609.344 };
const MINUTES_PER = { min: 1, sec: 1 / 60, s: 1 / 60, hr: 60 };

const attribute = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];

/** One <Workout> element to a run, or null if it is not a run with a distance. */
function parseWorkout(element) {
	const open = element.slice(0, element.indexOf('>') + 1);
	if (attribute(open, 'workoutActivityType') !== 'HKWorkoutActivityTypeRunning') return null;
	// Newer exports put distance in a child element, older ones on the workout itself.
	const stat = /<WorkoutStatistics\s[^>]*type="HKQuantityTypeIdentifierDistanceWalkingRunning"[^>]*>/.exec(element)?.[0];
	const distance = Number(stat ? attribute(stat, 'sum') : attribute(open, 'totalDistance'));
	const unit = stat ? attribute(stat, 'unit') : attribute(open, 'totalDistanceUnit');
	const miles = distance * (MILES_PER[unit] ?? 0);
	const started = attribute(open, 'startDate') ?? '';
	const day = /^\d{4}-\d{2}-\d{2}/.exec(started)?.[0];
	if (!day || !(miles > 0)) return null;
	const minutes = Number(attribute(open, 'duration') ?? 0) * (MINUTES_PER[attribute(open, 'durationUnit') ?? 'min'] ?? 0);
	const start = Date.parse(started.replace(' ', 'T').replace(/ ([+-]\d\d)(\d\d)$/, '$1:$2')) / 60000;
	return { day, miles, minutes: minutes || 0, start };
}

/** Pull complete workouts out of the text so far. Returns the unfinished remainder. */
function scan(buffer, found) {
	const opening = /<Workout\s/g;
	let done = 0;
	let match;
	while ((match = opening.exec(buffer))) {
		const tagEnd = buffer.indexOf('>', match.index);
		if (tagEnd < 0) return buffer.slice(match.index);
		let end = tagEnd + 1;
		if (buffer[tagEnd - 1] !== '/') {
			const close = buffer.indexOf('</Workout>', tagEnd);
			if (close < 0) return buffer.slice(match.index);
			end = close + '</Workout>'.length;
		}
		const run = parseWorkout(buffer.slice(match.index, end));
		if (run) found.push(run);
		done = opening.lastIndex = end;
	}
	// Keep a short tail in case "<Workout " is split between two chunks.
	return buffer.slice(Math.max(done, buffer.length - 16));
}

/** The same run is often saved twice (watch plus another app), so overlapping ones count once. */
function totalByDay(found) {
	const kept = [];
	for (const run of [...found].sort((a, b) => b.miles - a.miles)) {
		const overlaps = kept.some((k) => run.start < k.start + k.minutes && k.start < run.start + run.minutes);
		if (!overlaps) kept.push(run);
	}
	const days = {};
	for (const run of kept) {
		const total = (days[run.day] ??= { miles: 0, minutes: 0 });
		total.miles += run.miles;
		total.minutes += run.minutes;
	}
	return roundDays(days);
}

/** A stream of the export.xml bytes inside the zip. */
async function xmlFromZip(file) {
	const view = async (start, length) => new DataView(await file.slice(start, start + length).arrayBuffer());
	const unreadable = new Error('Could not read this zip. Unzip it in the Files app and choose export.xml instead.');
	const tailStart = Math.max(0, file.size - 65557);
	const tail = await view(tailStart, file.size - tailStart);
	let at = tail.byteLength - 22;
	while (at >= 0 && tail.getUint32(at, true) !== 0x06054b50) at--;
	if (at < 0) throw unreadable;
	const size = tail.getUint32(at + 12, true);
	const offset = tail.getUint32(at + 16, true);
	if (offset === 0xffffffff) throw unreadable;

	const directory = await view(offset, size);
	const decoder = new TextDecoder();
	for (let p = 0; p + 46 <= directory.byteLength && directory.getUint32(p, true) === 0x02014b50;) {
		const method = directory.getUint16(p + 10, true);
		const packed = directory.getUint32(p + 20, true);
		const nameLength = directory.getUint16(p + 28, true);
		const local = directory.getUint32(p + 42, true);
		const name = decoder.decode(new Uint8Array(directory.buffer, p + 46, nameLength));
		if (/(^|\/)export\.xml$/.test(name)) {
			if (packed === 0xffffffff || local === 0xffffffff || ![0, 8].includes(method)) throw unreadable;
			const header = await view(local, 30);
			const start = local + 30 + header.getUint16(26, true) + header.getUint16(28, true);
			const bytes = file.slice(start, start + packed).stream();
			return method === 8 ? bytes.pipeThrough(new DecompressionStream('deflate-raw')) : bytes;
		}
		p += 46 + nameLength + directory.getUint16(p + 30, true) + directory.getUint16(p + 32, true);
	}
	throw new Error('No export.xml found. Choose the export.zip from the Health app.');
}

/** One total per day of every running workout: { date: { miles, minutes } }. */
export async function readAppleRuns(file) {
	const magic = new Uint8Array(await file.slice(0, 2).arrayBuffer());
	const zipped = magic[0] === 0x50 && magic[1] === 0x4b;
	const bytes = zipped ? await xmlFromZip(file) : file.stream();
	const reader = bytes.pipeThrough(new TextDecoderStream()).getReader();
	const found = [];
	let buffer = '';
	let isHealth = false;
	for (;;) {
		const { value, done } = await reader.read();
		if (done) break;
		buffer += value;
		isHealth ||= buffer.includes('HealthData');
		buffer = scan(buffer, found);
	}
	if (!isHealth) throw new Error('This is not an Apple Health export.');
	return totalByDay(found);
}
