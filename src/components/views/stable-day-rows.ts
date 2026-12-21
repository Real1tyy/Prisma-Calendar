import { TableRows, type TableSeg } from "@fullcalendar/daygrid/internal";

type SplitByRow = (segs: TableSeg[], rowCount: number) => TableSeg[][];

/**
 * The private members of FullCalendar's `TableRows` this module relies on. The
 * date selection is here because it is re-sliced on every event change too, so
 * even an empty one reaches every row as a new array.
 */
const SPLITS = ["splitFgEventSegs", "splitBgEventSegs", "splitDateSelectionSegs"] as const;

type TableRowsInternals = { render: () => unknown } & Partial<Record<(typeof SPLITS)[number], SplitByRow>>;

function isSameValue(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	// FullCalendar rebuilds an event's `ui` on every pass, arrays included.
	return (
		Array.isArray(a) &&
		Array.isArray(b) &&
		a.length === b.length &&
		a.every((item: unknown, index) => item === b[index])
	);
}

function isSameUi(a: object, b: object): boolean {
	const before = a as Record<string, unknown>;
	const after = b as Record<string, unknown>;
	return Object.keys(after).every((key) => isSameValue(before[key], after[key]));
}

function drawsTheSame(a: TableSeg, b: TableSeg): boolean {
	const before = a.eventRange;
	const after = b.eventRange;
	if (!before || !after) return false;
	return (
		// FullCalendar replaces `def` / `instance` whenever an event changes.
		before.def === after.def &&
		before.instance === after.instance &&
		a.firstCol === b.firstCol &&
		a.lastCol === b.lastCol &&
		a.isStart === b.isStart &&
		a.isEnd === b.isEnd &&
		before.range.start.valueOf() === after.range.start.valueOf() &&
		before.range.end.valueOf() === after.range.end.valueOf() &&
		isSameUi(before.ui, after.ui)
	);
}

function keepUnchangedRows(split: SplitByRow): SplitByRow {
	let previous: TableSeg[][] = [];
	return (segs, rowCount) => {
		const rows = split(segs, rowCount).map((row, index) => {
			const before = previous[index];
			const unchanged = before?.length === row.length && row.every((seg, i) => drawsTheSame(before[i], seg));
			return unchanged ? before : row;
		});
		previous = rows;
		return rows;
	};
}

let installed = false;

/**
 * Makes FullCalendar's day grids (month, year, the all-day strip) redraw only
 * the weeks whose events changed. Left alone, every change to any event hands
 * every week row a new array, and each row re-renders and re-measures all its
 * tiles: a year of events costs seconds per change.
 *
 * Hooks an internal FullCalendar component. If an upgrade renames those members
 * the calendar still draws correctly, only slower, and
 * `stable-day-rows.test.ts` fails.
 */
export function installStableDayRows(): void {
	if (installed) return;
	const prototype = TableRows.prototype as unknown as TableRowsInternals;
	const render = prototype.render;
	const wrapped = new WeakSet<object>();

	prototype.render = function (this: TableRowsInternals): unknown {
		if (!wrapped.has(this)) {
			wrapped.add(this);
			for (const name of SPLITS) {
				const split = this[name];
				if (split) this[name] = keepUnchangedRows(split);
			}
		}
		return render.call(this);
	};
	installed = true;
}
