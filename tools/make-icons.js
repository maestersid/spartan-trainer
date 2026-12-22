// Draws the app icons (a shield with a chevron): node tools/make-icons.js
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';

function chunk(type, data) {
	const body = Buffer.concat([Buffer.from(type), data]);
	const out = Buffer.alloc(body.length + 8);
	out.writeUInt32BE(data.length, 0);
	body.copy(out, 4);
	out.writeUInt32BE(crc32(body), body.length + 4);
	return out;
}

function png(size) {
	const raw = Buffer.alloc((size * 3 + 1) * size);
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const u = x / size - 0.5;
			const v = y / size;
			const half = v < 0.55 ? 0.3 : 0.3 * Math.sqrt(Math.max(0, 1 - ((v - 0.55) / 0.3) ** 2));
			const shield = v > 0.18 && v < 0.85 && Math.abs(u) < half;
			const ridge = v - Math.abs(u) * 0.8;
			const chevron = shield && ridge > 0.34 && ridge < 0.46 && Math.abs(u) < 0.22;
			const color = shield && !chevron ? [245, 243, 238] : [155, 28, 28];
			raw.set(color, y * (size * 3 + 1) + 1 + x * 3);
		}
	}
	const header = Buffer.alloc(13);
	header.writeUInt32BE(size, 0);
	header.writeUInt32BE(size, 4);
	header.set([8, 2, 0, 0, 0], 8);
	return Buffer.concat([
		Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
		chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
	]);
}

const dir = new URL('../icons/', import.meta.url);
mkdirSync(dir, { recursive: true });
for (const size of [192, 512]) writeFileSync(new URL(`icon-${size}.png`, dir), png(size));
