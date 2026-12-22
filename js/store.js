// Saved data lives in this browser's localStorage. Export/import moves it between devices.
import { DEFAULT_PROFILE } from './plan.js';

const KEY = 'spartan-trainer';
export const VERSION = 1;

const empty = () => ({ version: VERSION, profile: { ...DEFAULT_PROFILE }, setupDone: false, logs: {}, weights: {}, extraRuns: {} });
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Validate data from disk or a backup file. Throws on anything unusable. */
export function normalize(data) {
	if (!isObject(data) || data.version !== VERSION || !isObject(data.logs) || !isObject(data.weights)) {
		throw new Error('This is not a Spartan Trainer backup.');
	}
	return { ...empty(), ...data, profile: { ...DEFAULT_PROFILE, ...data.profile } };
}

export function load() {
	const raw = localStorage.getItem(KEY);
	if (!raw) return empty();
	try {
		return normalize(JSON.parse(raw));
	} catch {
		// Keep the unreadable copy so it can be recovered by hand.
		localStorage.setItem(KEY + '-damaged', raw);
		return empty();
	}
}

export const save = (state) => localStorage.setItem(KEY, JSON.stringify(state));
