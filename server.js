// Small static server for running the app on this PC: node server.js
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT) || 8123;
const TYPES = {
	'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
	'.png': 'image/png', '.webmanifest': 'application/manifest+json',
};

createServer(async (req, res) => {
	try {
		const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
		const file = join(ROOT, path.endsWith('/') ? path + 'index.html' : path);
		if (!file.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep) || !TYPES[extname(file)]) throw new Error('blocked');
		const body = await readFile(file);
		res.writeHead(200, { 'Content-Type': TYPES[extname(file)], 'Cache-Control': 'no-cache' });
		res.end(body);
	} catch {
		res.writeHead(404);
		res.end('Not found');
	}
}).listen(PORT, '127.0.0.1', () => console.log(`Spartan Trainer: http://localhost:${PORT}`));
