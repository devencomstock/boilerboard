// Grade math audit: whole gradebooks shaped like real Purdue courses (made-up numbers), with
// every expected value worked out by hand in the comments.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../extension/src/lib/grades.js';

const near = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${a} is not close to ${b}`);
const item = (id, max, bs = null, extra = {}) => ({ id, bs: id, name: id, max, ...extra, _bs: bs });
/** scheme from categories; each item may carry _bs (posted), _me (entered), _wi (what-if). */
function book(categories, extra = {}) {
  const scores = {};
  for (const c of categories) for (const i of c.items) {
    scores[i.id] = { bs: i._bs ?? null, me: i._me ?? null, wi: i._wi ?? null };
    delete i._bs; delete i._me; delete i._wi;
  }
  return { scheme: { categories, scale: G.DEFAULT_SCALE.map((r) => [...r]), ...extra }, scores };
}

// A weighted course: labs 31, homework 10 (drop 1), project 16 by points, midterm 15,
// final 20 (not taken), practical 8, plus two extra-credit categories.
function weightedCourse() {
  return book([
    { id: 'labs', name: 'Labs', weight: 31, drop: 0, mode: 'points', items: [item('l1', 100, 100), item('l2', 100, 90)] },
    { id: 'hw', name: 'Homework', weight: 10, drop: 1, mode: 'points', items: [item('h1', 100, 60), item('h2', 100, 90), item('h3', 100, 100)] },
    { id: 'proj', name: 'Project', weight: 16, drop: 0, mode: 'points', items: [item('p1', 8, 8), item('p2', 8, 6)] },
    { id: 'mid', name: 'Midterm', weight: 15, drop: 0, mode: 'percent', items: [{ ...item('m1', 100), _me: 80 }] },
    { id: 'fin', name: 'Final', weight: 20, drop: 0, mode: 'percent', items: [item('f1', 100)] },
    { id: 'prac', name: 'Practical', weight: 8, drop: 0, mode: 'percent', items: [item('pr', 100, 100)] },
    // extra credit worth 2% at 50%, and a 0.5% bonus whose only item is ALSO ticked EC (both boxes)
    { id: 'att', name: 'Attendance', weight: 2, drop: 0, mode: 'percent', ec: true, items: [item('a1', 100, 50)] },
    { id: 'spark', name: 'Spark', weight: 0.5, drop: 0, mode: 'points', ec: true, items: [item('s1', 1, 1, { ec: true })] },
  ]);
}

test('weighted course: real grade by hand', () => {
  const { scheme, scores } = weightedCourse();
  // labs 95 ×31 = 2945 · hw drop 60 → 95 ×10 = 950 · project 14/16 = 87.5 ×16 = 1400
  // midterm 80 ×15 = 1200 · practical 100 ×8 = 800 · final has no score: left out
  // EC: attendance 50 ×2 = 100, spark 100 ×0.5 = 50 (counts even though both boxes are ticked)
  // weights that count: 31+10+16+15+8 = 80  →  (2945+950+1400+1200+800+100+50) / 80 = 93.0625
  near(G.courseGrade(scheme, scores, 'cur'), 93.0625);
  near(G.categoryAverage(scheme.categories[7], scores, 'cur'), 100);
  assert.equal(G.totalWeight(scheme), 100); // extra-credit weights are not part of the 100
});

test('weighted course: what do I need on the final, overall and per item', () => {
  const { scheme, scores } = weightedCourse();
  // all weight now counts: (7445 + 20x) / 100 ≥ 90  →  x = 77.75
  const r = G.solveNeeded(scheme, scores, 90);
  assert.equal(r.state, 'need'); near(r.x, 77.75, 0.02);
  const one = G.solveItemNeeded(scheme, scores, 'f1', 90);
  assert.equal(one.state, 'need'); near(one.points, 77.75, 0.02);
  // a curve of +3 means an uncurved 87 is enough: (7445 + 20x)/100 ≥ 87 → x = 62.75
  near(G.solveNeeded(scheme, scores, 90 - 3).x, 62.75, 0.02);
});

test('extra credit that has no score yet is never assumed when solving', () => {
  const { scheme, scores } = book([
    { id: 'ex', name: 'Exams', weight: 100, drop: 0, mode: 'percent', items: [item('e1', 100, 80), item('e2', 100)] },
    { id: 'bon', name: 'Bonus', weight: 5, drop: 0, mode: 'percent', ec: true, items: [item('b1', 100)] },
  ]);
  // (80 + x)/2 ≥ 90 → x = 100; if the empty bonus were filled with x too it would come out lower
  near(G.solveNeeded(scheme, scores, 90).x, 100, 0.02);
  // only extra credit left open: nothing to solve for
  scores.e2.bs = 90;
  assert.equal(G.hasOpenItems(scheme, scores), false);
  assert.equal(G.solveNeeded(scheme, scores, 90).state, 'none');
  // and asking about the bonus alone tops out at full marks, never 120%
  const b = G.solveItemNeeded(scheme, scores, 'b1', 95);
  assert.ok(b.state === 'need' || b.state === 'impossible');
  if (b.state === 'need') assert.ok(b.points <= 100);
});

test('an EC item inside a normal category adds points only', () => {
  const { scheme, scores } = book([
    { id: 'hw', name: 'HW', weight: 100, drop: 0, mode: 'points', items: [item('h1', 10, 8), item('h2', 10, 7), item('x', 5, 3, { ec: true })] },
  ]);
  near(G.courseGrade(scheme, scores, 'cur'), ((8 + 7 + 3) / 20) * 100); // 90, the 5 bonus points add no denominator
});

test('percent vs points categories', () => {
  const mk = (mode) => book([{ id: 'p', name: 'P', weight: 100, drop: 0, mode, items: [item('a', 1, 1), item('b', 2, 0), item('c', 8, 8)] }]);
  const pts = mk('points'); near(G.courseGrade(pts.scheme, pts.scores, 'cur'), (9 / 11) * 100);
  const pct = mk('percent'); near(G.courseGrade(pct.scheme, pct.scores, 'cur'), (100 + 0 + 100) / 3);
});

test('drop lowest uses the lowest percentage, not the lowest points', () => {
  const { scheme, scores } = book([{ id: 'q', name: 'Q', weight: 100, drop: 1, mode: 'points', items: [item('a', 10, 6), item('b', 100, 70), item('c', 10, 10)] }]);
  // a is 60% (lowest %, though 6 points beats nothing); b is 70%. Drop a → (70+10)/110
  near(G.courseGrade(scheme, scores, 'cur'), (80 / 110) * 100);
  assert.ok(G.droppedItems(scheme.categories[0], scores).has('a'));
});

test('total points course with an extra-credit category', () => {
  const { scheme, scores } = book([
    { id: 'a', name: 'A', weight: null, drop: 0, mode: 'points', items: [item('a1', 10, 9), item('a2', 10, 10)] },
    { id: 'b', name: 'B', weight: null, drop: 0, mode: 'points', items: [item('b1', 80, 60)] },
    { id: 'x', name: 'Bonus', weight: null, drop: 0, mode: 'points', ec: true, items: [item('x1', 5, 5)] },
  ], { pooled: true });
  near(G.courseGrade(scheme, scores, 'cur'), ((9 + 10 + 60 + 5) / 100) * 100); // 84
});

test('my entry counts only while Brightspace has nothing or 0; a real grade wins', () => {
  const { scheme, scores } = book([{ id: 'e', name: 'E', weight: 100, drop: 0, mode: 'percent', items: [{ ...item('e1', 100, 0), _me: 85 }, { ...item('e2', 100, 70), _me: 95 }] }]);
  near(G.courseGrade(scheme, scores, 'cur'), (85 + 70) / 2);
  near(G.courseGrade(scheme, scores, 'bs'), (0 + 70) / 2);
});

test('targets follow the letter scale; old fixed targets map to letters; custom percents stay', () => {
  const scale = [['A', 86], ['A-', 80], ['B+', 77], ['B', 73], ['B-', 70], ['C+', 67], ['C', 65], ['C-', 60], ['D', 55], ['F', 0]];
  assert.deepEqual(G.targetChoices(scale).map(([l]) => l), ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-']);
  assert.deepEqual(G.resolveTarget('A-', scale), { pct: 80, letter: 'A-' });
  assert.deepEqual(G.resolveTarget(90, scale), { pct: 80, letter: 'A-' }); // stored before: "A- (90%)"
  assert.deepEqual(G.resolveTarget(70, scale), { pct: 70, letter: null }); // a custom 70% stays 70%
  assert.deepEqual(G.resolveTarget(undefined, scale), { pct: 86, letter: 'A' });
  assert.deepEqual(G.resolveTarget('Z', scale), { pct: 86, letter: 'A' });
  assert.equal(G.letter(79.99, scale), 'B+'); assert.equal(G.letter(80, scale), 'A-');
});

test('weights that do not add to 100: grade so far uses what exists', () => {
  const { scheme, scores } = book([
    { id: 'h', name: 'HW', weight: 10, drop: 0, mode: 'percent', items: [item('h1', 100, 90)] },
    { id: 'm', name: 'Mid', weight: 60, drop: 0, mode: 'percent', items: [item('m1', 100, 75)] },
  ]);
  near(G.courseGrade(scheme, scores, 'cur'), (10 * 90 + 60 * 75) / 70);
  assert.equal(G.totalWeight(scheme), 70);
});
