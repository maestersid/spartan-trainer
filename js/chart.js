// Single-series line chart in SVG with a hover/tap readout and a table view.

const W = 340;
const H = 150;
const PAD = { left: 40, right: 12, top: 10, bottom: 22 };

const label = (date) => new Date(date + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export function lineChart(title, points, format = (v) => String(Math.round(v * 10) / 10)) {
	const card = document.createElement('section');
	card.className = 'card';
	const heading = document.createElement('h3');
	heading.textContent = title;
	card.append(heading);
	if (!points.length) {
		card.insertAdjacentHTML('beforeend', '<p class="muted">No entries yet.</p>');
		return card;
	}

	const times = points.map((p) => Date.parse(p.date));
	const values = points.map((p) => p.value);
	let lo = Math.min(...values);
	let hi = Math.max(...values);
	const room = (hi - lo) * 0.1 || 1;
	lo -= room;
	hi += room;
	const span = times.at(-1) - times[0];
	const x = (t) => (span ? PAD.left + ((t - times[0]) / span) * (W - PAD.left - PAD.right) : (PAD.left + W - PAD.right) / 2);
	const y = (v) => H - PAD.bottom - ((v - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom);

	const grid = [lo + room, (lo + hi) / 2, hi - room].map((v) => `
		<line class="grid" x1="${PAD.left}" x2="${W - PAD.right}" y1="${y(v)}" y2="${y(v)}"/>
		<text x="${PAD.left - 6}" y="${y(v) + 3}" text-anchor="end">${format(v)}</text>`).join('');
	const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(times[i])},${y(p.value)}`).join('');
	const dots = points.map((p, i) => `<circle cx="${x(times[i])}" cy="${y(p.value)}" r="4"/>`).join('');

	card.insertAdjacentHTML('beforeend', `
		<p class="readout">Latest: ${format(values.at(-1))} on ${label(points.at(-1).date)}</p>
		<svg viewBox="0 0 ${W} ${H}" role="img">
			${grid}
			<line class="cross" y1="${PAD.top}" y2="${H - PAD.bottom}" hidden/>
			<path d="${path}"/>${dots}
			<text x="${PAD.left}" y="${H - 6}">${label(points[0].date)}</text>
			<text x="${W - PAD.right}" y="${H - 6}" text-anchor="end">${label(points.at(-1).date)}</text>
		</svg>
		<details><summary>Table</summary><table>${points.map((p) => `<tr><td>${label(p.date)}</td><td>${format(p.value)}</td></tr>`).join('')}</table></details>`);
	card.querySelector('svg').setAttribute('aria-label', `${title} over time`);

	const svg = card.querySelector('svg');
	const cross = card.querySelector('.cross');
	const readout = card.querySelector('.readout');
	const pick = (event) => {
		const box = svg.getBoundingClientRect();
		const px = ((event.clientX - box.left) / box.width) * W;
		let near = 0;
		times.forEach((t, i) => { if (Math.abs(x(t) - px) < Math.abs(x(times[near]) - px)) near = i; });
		cross.removeAttribute('hidden');
		cross.setAttribute('x1', x(times[near]));
		cross.setAttribute('x2', x(times[near]));
		readout.textContent = `${label(points[near].date)}: ${format(values[near])}`;
	};
	svg.addEventListener('pointermove', pick);
	svg.addEventListener('pointerdown', pick);
	return card;
}
