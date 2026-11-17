import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../extension/src/lib/grades.js';

const near = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${a} is not close to ${b}`);
// helper: categories as [name, weight, drop, [scores…]] with items out of 100
function make(cats, opts = {}) {
  const scheme = { categories: [], scale: G.DEFAULT_SCALE };
  const scores = {};
  cats.forEach(([name, weight, drop, vals, extra = {}], ci) => {
    const items = vals.map((v, i) => {
      const id = `c${ci}i${i}`; const o = typeof v === 'object' && v !== null ? v : { bs: v };
      scores[id] = { bs: o.bs ?? null, me: o.me ?? null, wi: o.wi ?? null };
      return { id, bs: id, name: `${name} ${i + 1}`, max: o.max ?? 100, ...(o.ec ? { ec: true } : {}) };
    });
    scheme.categories.push({ id: `c${ci}`, name, weight, drop, mode: opts.mode || 'percent', items, ...extra });
  });
  return { scheme, scores };
}

test('weights: weighted average over categories that have scores', () => {
  const { scheme, scores } = make([['HW', 40, 0, [80, 100]], ['Exam', 60, 0, [70]], ['Final', 100, 0, [null]]]);
  near(G.courseGrade(scheme, scores, 'cur'), (40 * 90 + 60 * 70) / 100);
  assert.equal(G.totalWeight(scheme), 200);
});

test('nothing graded yet gives null, not 0', () => {
  const { scheme, scores } = make([['HW', 100, 0, [null, null]]]);
  assert.equal(G.courseGrade(scheme, scores, 'cur'), null);
});

test('drop lowest N', () => {
  const { scheme, scores } = make([['Quiz', 100, 2, [50, 100, 60, 90]]]);
  near(G.courseGrade(scheme, scores, 'cur'), 95);
  assert.deepEqual([...G.droppedItems(scheme.categories[0], scores)].sort(), ['c0i0', 'c0i2']);
});

test('drop is ignored until there are more scores than drops', () => {
  const { scheme, scores } = make([['Quiz', 100, 2, [50, 60, null]]]);
  near(G.courseGrade(scheme, scores, 'cur'), 55);
});

test('points mode: sum of points over sum of max', () => {
  const { scheme, scores } = make([['Labs', 100, 0, [{ bs: 9, max: 10 }, { bs: 40, max: 90 }]]], { mode: 'points' });
  near(G.courseGrade(scheme, scores, 'cur'), 49);
  scheme.categories[0].mode = 'percent';
  near(G.courseGrade(scheme, scores, 'cur'), (90 + 44.444) / 2);
});

test('extra credit item adds to the numerator only', () => {
  const { scheme, scores } = make([['HW', 100, 0, [{ bs: 8, max: 10 }, { bs: 9, max: 10 }, { bs: 2, max: 2, ec: true }]]], { mode: 'points' });
  near(G.courseGrade(scheme, scores, 'cur'), 95);
});

test('extra credit category adds points without adding weight', () => {
  const { scheme, scores } = make([['Exams', 100, 0, [80]], ['Bonus', 5, 0, [100], { ec: true }]]);
  near(G.courseGrade(scheme, scores, 'cur'), 85);
  assert.equal(G.totalWeight(scheme), 100);
});

test('entered score counts only while Brightspace has nothing or a 0', () => {
  const { scheme, scores } = make([['Essays', 100, 0, [{ bs: 0, me: 90 }, { bs: null, me: 80 }, { bs: 70, me: 100 }]]]);
  near(G.courseGrade(scheme, scores, 'bs'), 35);          // raw Brightspace: 0 and 70
  near(G.courseGrade(scheme, scores, 'cur'), 80);         // 90, 80, and the official 70
  assert.deepEqual(G.entryStats(scheme, scores), { mine: 2, zeros: 0 });
});

test('posted-as-0 without my entry is counted as a zero and flagged', () => {
  const { scheme, scores } = make([['Essays', 100, 0, [0, 100]]]);
  near(G.courseGrade(scheme, scores, 'cur'), 50);
  assert.deepEqual(G.entryStats(scheme, scores), { mine: 0, zeros: 1 });
});

test('what-if affects Projected only, never the real grade', () => {
  const { scheme, scores } = make([['HW', 50, 0, [80, { wi: 100 }]], ['Final', 50, 0, [{ wi: 60 }]]]);
  near(G.courseGrade(scheme, scores, 'cur'), 80);
  near(G.courseGrade(scheme, scores, 'proj'), (50 * 90 + 50 * 60) / 100);
  const s = G.summary(scheme, scores); near(s.real, 80); near(s.projected, 75);
});

test('official grade replaces my entry and reports counts', () => {
  const { scheme } = make([['Speeches', 100, 0, [null, null, null, null]]]);
  const entries = { c0i0: { me: 94, bsAtEntry: 0 }, c0i1: { me: 88, bsAtEntry: null, wi: 70 }, c0i2: { me: 91, bsAtEntry: 0 } };
  const prev = { c0i0: { num: 0, den: 100 }, c0i2: { num: 0, den: 100 } };
  const next = { c0i0: { num: 97, den: 100 }, c0i1: { num: 85, den: 100 }, c0i2: { num: 0, den: 100 }, c0i3: { num: 100, den: 100 } };
  const r = G.reconcileEntries(scheme, entries, prev, next);
  assert.equal(r.replaced, 2);
  assert.equal(r.posted, 3);
  assert.equal(r.entries.c0i0, undefined);
  assert.deepEqual(r.entries.c0i1, { wi: 70 });                 // what-if survives, entered score is gone
  assert.deepEqual(r.entries.c0i2, { me: 91, bsAtEntry: 0 });   // still posted as 0: mine keeps counting
  assert.equal(G.gradeNotice('COM 21700', 5, 3), 'COM 21700: professor posted 5 grades, 3 of your entries replaced.');
  assert.equal(G.gradeNotice('X', 0, 0), null);
});

test('target solver: average needed on everything remaining', () => {
  const { scheme, scores } = make([['HW', 50, 0, [90]], ['Final', 50, 0, [null]]]);
  const r = G.solveNeeded(scheme, scores, 90);
  assert.equal(r.state, 'need'); near(r.x, 90, 0.05);
  const r2 = G.solveNeeded(scheme, scores, 93); assert.equal(r2.state, 'need'); near(r2.x, 96, 0.05);
});

test('target solver: locked in', () => {
  const { scheme, scores } = make([['HW', 90, 0, [100]], ['Final', 10, 0, [null]]]);
  assert.equal(G.solveNeeded(scheme, scores, 83).state, 'locked');
});

test('target solver: out of reach vs needs extra credit', () => {
  const { scheme, scores } = make([['HW', 50, 0, [60]], ['Final', 50, 0, [null]]]);
  assert.equal(G.solveNeeded(scheme, scores, 93).state, 'impossible');   // would need 126%
  const x = G.solveNeeded(scheme, scores, 83); assert.equal(x.state, 'extra'); near(x.x, 106, 0.05);
});

test('target solver: nothing left to fill in', () => {
  const { scheme, scores } = make([['HW', 100, 0, [90]]]);
  assert.equal(G.solveNeeded(scheme, scores, 93).state, 'none');
});

test('target solver respects drops and what-ifs', () => {
  const { scheme, scores } = make([['Quiz', 100, 1, [100, 100, null]]]);
  assert.equal(G.solveNeeded(scheme, scores, 93).state, 'locked'); // the empty one can be dropped
  const b = make([['HW', 50, 0, [80, { wi: 100 }]], ['Final', 50, 0, [null]]]);
  near(G.solveNeeded(b.scheme, b.scores, 90).x, 90, 0.05);
});

test('letters and custom scales', () => {
  assert.equal(G.letter(93), 'A'); assert.equal(G.letter(92.99), 'A-'); assert.equal(G.letter(59), 'F'); assert.equal(G.letter(null), '—');
  assert.equal(G.letter(85, [['A', 85], ['B', 70], ['F', 0]]), 'A');
});

const BS = {
  weighted: true,
  categories: [{ id: 1, name: 'Homework', weight: 40, drop: 1 }, { id: 2, name: 'Exams', weight: 60, drop: 0 }],
  items: [{ id: 11, name: 'HW 1', max: 20, categoryId: 1 }, { id: 12, name: 'HW 2', max: 20, categoryId: 1 }, { id: 21, name: 'Exam', max: 50, categoryId: 2 }, { id: 31, name: 'Bonus', max: 5, categoryId: 2, bonus: true }, { id: 41, name: 'Skip', max: 5, categoryId: 2, excluded: true }],
  values: { 11: { num: 18, den: 20 }, 21: { num: 0, den: 50 } },
};

test('import scheme from Brightspace keeps categories, weights, drops, bonus items', () => {
  const s = G.importScheme(BS);
  assert.deepEqual(s.categories.map((c) => [c.name, c.weight, c.drop, c.items.length]), [['Homework', 40, 1, 2], ['Exams', 60, 0, 2]]);
  assert.equal(s.categories[1].items[1].ec, true);
  const scores = G.buildScores(s, BS.values, { 'bs-21': { me: 45, bsAtEntry: 0 } });
  near(G.courseGrade(s, scores, 'bs'), (40 * 90 + 60 * 0) / 100);
  near(G.courseGrade(s, scores, 'cur'), (40 * 90 + 60 * 90) / 100);
});

test('a weighted category with no grade items yet still counts (placeholder item)', () => {
  const s = G.importScheme({ ...BS, categories: [...BS.categories, { id: 3, name: 'Final', weight: 25, drop: 0 }] });
  assert.deepEqual(s.categories.map((c) => [c.name, c.items.length]), [['Homework', 2], ['Exams', 2], ['Final', 1]]);
  assert.equal(s.categories[2].items[0].bs, null);
  assert.equal(G.totalWeight(s), 125);
  assert.equal(G.hasOpenItems(s, G.buildScores(s, BS.values, {})), true);
  assert.equal(G.importScheme({ ...BS, categories: [...BS.categories, { id: 4, name: 'Empty', weight: 0 }] }).categories.length, 2);
});

test('equal item weights with different max points import as percent mode', () => {
  const bs = { weighted: true, categories: [{ id: 1, name: 'Homework', weight: 10 }, { id: 2, name: 'Midterms', weight: 60 }],
    items: [{ id: 1, name: 'HW 1', max: 90, categoryId: 1, weight: 1.43 }, { id: 2, name: 'HW 2', max: 40, categoryId: 1, weight: 1.43 }, { id: 3, name: 'M1', max: 100, categoryId: 2, weight: 30 }, { id: 4, name: 'M2', max: 100, categoryId: 2, weight: 30 }] };
  const s = G.importScheme(bs);
  assert.deepEqual(s.categories.map((c) => c.mode), ['percent', 'points']);
  const scores = G.buildScores(s, { 1: { num: 90, den: 90 }, 2: { num: 20, den: 40 } }, {});
  near(G.categoryAverage(s.categories[0], scores), 75); // (100% + 50%) / 2, not 110/130
});

test('points gradebook: weights proportional to category points', () => {
  const s = G.importScheme({ ...BS, weighted: false, categories: BS.categories.map((c) => ({ ...c, weight: null })) });
  near(s.categories[0].weight, (40 / 90) * 100); near(s.categories[1].weight, (50 / 90) * 100);
});

test('refresh keeps my scheme edits and adds new Brightspace items', () => {
  const mine = G.importScheme(BS);
  mine.edited = true; mine.categories[0].weight = 25; mine.categories[0].name = 'Problem sets';
  mine.categories[0].items = mine.categories[0].items.filter((i) => i.bs !== '12'); mine.removed = ['12'];
  const next = { ...BS, items: [...BS.items, { id: 13, name: 'HW 3', max: 20, categoryId: 1 }, { id: 51, name: 'Project', max: 100, categoryId: 9 }] };
  const merged = G.mergeScheme(mine, next);
  assert.equal(merged.categories[0].weight, 25);
  assert.equal(merged.categories[0].name, 'Problem sets');
  assert.deepEqual(merged.categories[0].items.map((i) => i.bs), ['11', '13']); // deleted HW 2 stays deleted
  assert.ok(merged.categories.some((c) => c.items.some((i) => i.bs === '51')));
  // an unedited scheme simply tracks Brightspace
  assert.equal(G.mergeScheme(G.importScheme(BS), next).categories[0].items.length, 3);
});

// ---------------------------------------------------------------- points gradebooks, loose items, moves
const scoresOf = (scheme, vals) => G.buildScores(scheme, Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, { num: v, den: 0 }])));

test('points gradebook: grade is total points earned over total points possible', () => {
  const bs = { system: 'Points', categories: [{ id: 1, name: 'Homework', weight: null, drop: 0 }, { id: 2, name: 'Exams', weight: null, drop: 0 }],
    items: [{ id: 'a', name: 'HW1', max: 10, categoryId: 1 }, { id: 'b', name: 'HW2', max: 10, categoryId: 1 }, { id: 'c', name: 'Exam 1', max: 100, categoryId: 2 }] };
  const s = G.importScheme(bs);
  assert.equal(s.pooled, true);
  // 10/10 + 5/10 + 50/100 = 65/120, not the average of category averages
  near(G.courseGrade(s, scoresOf(s, { a: 10, b: 5, c: 50 }), 'bs'), (65 / 120) * 100);
});

test('points gradebook: drops apply per category and bonus items only add points', () => {
  const bs = { system: 'Points', categories: [{ id: 1, name: 'Homework', weight: null, drop: 1 }],
    items: [{ id: 'a', name: 'HW1', max: 10, categoryId: 1 }, { id: 'b', name: 'HW2', max: 10, categoryId: 1 }, { id: 'c', name: 'HW3', max: 10, categoryId: 1 },
      { id: 'x', name: 'Bonus', max: 5, categoryId: 1, bonus: true }] };
  const s = G.importScheme(bs);
  near(G.courseGrade(s, scoresOf(s, { a: 10, b: 2, c: 8 }), 'bs'), 90);        // HW2 dropped: 18/20
  near(G.courseGrade(s, scoresOf(s, { a: 10, b: 2, c: 8, x: 2 }), 'bs'), 100); // +2 bonus: 20/20
});

test('gradebook type from Brightspace wins over guessing from weights', () => {
  const cats = [{ id: 1, name: 'Labs', weight: 40, drop: 0 }];
  const items = [{ id: 'a', name: 'Lab 1', max: 10, categoryId: 1 }];
  assert.equal(G.importScheme({ system: 'Points', categories: cats, items }).pooled, true);
  assert.equal(G.importScheme({ system: 'Weighted', categories: cats, items }).pooled, undefined);
  assert.equal(G.importScheme({ categories: cats, items }).pooled, undefined); // old cache: inferred
});

test('points gradebook with no categories groups items by name prefix', () => {
  const bs = { system: 'Points', categories: [], items: [
    { id: 1, name: 'HW1', max: 1 }, { id: 2, name: 'HW2', max: 1 }, { id: 3, name: 'PA1', max: 100 }, { id: 4, name: 'PA2', max: 100 }, { id: 5, name: 'Survey', max: 5 }] };
  const s = G.importScheme(bs);
  assert.deepEqual(s.categories.map((c) => [c.id, c.name, c.items.length]), [['bs-grp-HW', 'HW', 2], ['bs-grp-PA', 'PA', 2], ['bs-grp-other', 'Other items', 1]]);
});

test('weighted gradebook: an uncategorized item is its own category, a bonus one is extra credit', () => {
  const bs = { system: 'Weighted', categories: [{ id: 1, name: 'Exams', weight: 95, drop: 0 }], items: [
    { id: 'e', name: 'Exam', max: 100, categoryId: 1 }, { id: 'att', name: 'Attendance', max: 10, weight: 5 }, { id: 'sv', name: 'Survey', max: 1, weight: 1, bonus: true }] };
  const s = G.importScheme(bs);
  const att = s.categories.find((c) => c.name === 'Attendance'); const sv = s.categories.find((c) => c.name === 'Survey');
  assert.equal(att.weight, 5); assert.equal(att.ec, undefined);
  assert.equal(sv.ec, true); assert.equal(sv.items[0].ec, undefined);
  assert.equal(G.totalWeight(s), 100); // extra credit adds no weight
  near(G.courseGrade(s, scoresOf(s, { e: 80, att: 10, sv: 1 }), 'bs'), 0.95 * 80 + 5 + 1);
});

test('moveItem moves an item between categories and refuses bad moves', () => {
  const s = G.importScheme({ system: 'Points', categories: [], items: [{ id: 1, name: 'HW1', max: 1 }, { id: 2, name: 'HW2', max: 1 }, { id: 3, name: 'Quiz', max: 5 }, { id: 4, name: 'Notes', max: 5 }] });
  assert.equal(G.moveItem(s, 'bs-3', 'bs-grp-HW'), true);
  assert.deepEqual(s.categories.find((c) => c.id === 'bs-grp-HW').items.map((i) => i.id), ['bs-1', 'bs-2', 'bs-3']);
  assert.equal(G.moveItem(s, 'bs-3', 'bs-grp-HW'), false);
  assert.equal(G.moveItem(s, 'nope', 'bs-grp-HW'), false);
  assert.equal(G.moveItem(s, 'bs-1', 'nope'), false);
});

test('switching a points scheme to category weights uses the weights', () => {
  const s = G.importScheme({ system: 'Points', categories: [], items: [{ id: 1, name: 'HW1', max: 1 }, { id: 2, name: 'HW2', max: 1 }, { id: 3, name: 'PA1', max: 100 }, { id: 4, name: 'PA2', max: 100 }] });
  const sc = scoresOf(s, { 1: 1, 2: 1, 3: 50, 4: 50 });
  near(G.courseGrade(s, sc, 'bs'), (102 / 202) * 100);
  delete s.pooled; s.categories[0].weight = 50; s.categories[1].weight = 50;
  near(G.courseGrade(s, sc, 'bs'), 75);
});

// ---------------------------------------------------------------- per-item solver, category order
test('what do I need on one item: weighted final exam', () => {
  // 60% of the grade is in at 80%; the final is the other 40%
  const { scheme, scores } = make([['Work', 60, 0, [80]], ['Final', 40, 0, [null]]]);
  const r = G.solveItemNeeded(scheme, scores, 'c1i0', 86);
  assert.equal(r.state, 'need'); near(r.points, 95); near(r.x, 95); // 0.6*80 + 0.4*95 = 86
  assert.equal(G.solveItemNeeded(scheme, scores, 'c1i0', 48).state, 'locked');
  assert.equal(G.solveItemNeeded(scheme, scores, 'c1i0', 90).state, 'extra'); // needs 105
  const out = G.solveItemNeeded(scheme, scores, 'c1i0', 99);
  assert.equal(out.state, 'impossible'); near(out.best, 88);
  assert.equal(G.solveItemNeeded(scheme, scores, 'c0i0', 90).state, 'none'); // already graded
});

test('what do I need on one item: other ungraded items stay out unless given a what-if', () => {
  const { scheme, scores } = make([['Exams', 100, 0, [70, null, null]]]);
  near(G.solveItemNeeded(scheme, scores, 'c0i1', 80).points, 90);  // (70 + 90) / 2
  scores.c0i2 = { bs: null, me: null, wi: 100 };
  near(G.solveItemNeeded(scheme, scores, 'c0i1', 80).points, 70);  // (70 + 70 + 100) / 3
  assert.deepEqual(G.openItems(scheme, scores).map((o) => o.item.id), ['c0i1', 'c0i2']);
});

test('categories can be reordered and inserted anywhere', () => {
  const { scheme } = make([['A', 50, 0, [1]], ['B', 50, 0, [1]]]);
  assert.equal(G.shiftCategory(scheme, scheme.categories[1].id, -1), true);
  assert.deepEqual(scheme.categories.map((c) => c.name), ['B', 'A']);
  assert.equal(G.shiftCategory(scheme, scheme.categories[0].id, -1), false);
  G.insertCategory(scheme, 1);
  assert.deepEqual(scheme.categories.map((c) => c.name), ['B', 'New category', 'A']);
  assert.equal(scheme.categories[1].items.length, 1);
});

test('curve: percentage points added to the grade, clamped, never applied to nothing', () => {
  assert.equal(G.curved(88, 3), 91);
  assert.equal(G.curved(88, -2.5), 85.5);
  assert.equal(G.curved(null, 3), null);
  assert.equal(G.curved(88, undefined), 88);
  assert.equal(G.cleanCurve('abc'), 0); assert.equal(G.cleanCurve(NaN), 0);
  assert.equal(G.cleanCurve(500), G.CURVE_MAX); assert.equal(G.cleanCurve(-500), G.CURVE_MIN);
  // a +3 curve means an A (93) only needs an uncurved 90
  const { scheme, scores } = make([['Work', 60, 0, [80]], ['Final', 40, 0, [null]]]);
  near(G.solveItemNeeded(scheme, scores, 'c1i0', 86 - 3).points, 87.5);
});
