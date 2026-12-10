// Pure grade math for the Grades view and the per-course predictor.
//
// scheme  = { categories: [ { id, name, weight, drop, mode: 'percent'|'points', ec?: bool,
//                             items: [ { id, bs: <Brightspace grade id>|null, name, max, ec?: bool } ] } ],
//             scale: [[letter, minPercent], …], removed: [bs ids the user deleted], edited: bool }
// scores  = { [itemId]: { bs: points|null, me: points|null, wi: points|null, bsAtEntry?: points|null } }
//
// Modes:
//   'bs'    raw Brightspace values, zeros included        → "Brightspace shows"
//   'cur'   official grade, or my entered score while Brightspace has nothing / a 0 → "Your real grade"
//   'proj'  'cur' plus what-if scores                     → "Projected"
//   'solve' 'proj' plus `fill` percent on everything still empty (used by the target solver)

export const DEFAULT_SCALE = [['A', 93], ['A-', 90], ['B+', 87], ['B', 83], ['B-', 80], ['C+', 77], ['C', 73], ['C-', 70], ['D', 60], ['F', 0]];
export const TARGETS = [['A', 93], ['A-', 90], ['B+', 87], ['B', 83], ['C', 73]];

/** Target buttons for a course: every letter on its scale except D and F, highest first. */
export function targetChoices(scale = DEFAULT_SCALE) {
  return [...scale].filter(([l, min]) => isNum(min) && min > 0 && !/^[DF]/.test(l)).sort((a, b) => b[1] - a[1]);
}
// Before targets followed the scale they were stored as these fixed percents.
const LEGACY_TARGETS = { 93: 'A', 90: 'A-', 87: 'B+', 83: 'B', 73: 'C' };
/**
 * A stored target is a letter ("A-", follows the course's letter scale) or a custom percent.
 * → { pct, letter } where letter is null for a custom percent.
 */
export function resolveTarget(t, scale = DEFAULT_SCALE) {
  const byLetter = (l) => { const row = scale.find(([x]) => x === l); return row && isNum(row[1]) ? { pct: row[1], letter: l } : null; };
  if (typeof t === 'number' && LEGACY_TARGETS[t]) t = LEGACY_TARGETS[t];
  if (typeof t === 'string') return byLetter(t) || byLetter('A') || { pct: 93, letter: null };
  if (isNum(t)) return { pct: t, letter: null };
  return byLetter('A') || { pct: 93, letter: null };
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

export function letter(pct, scale = DEFAULT_SCALE) {
  if (!isNum(pct)) return '—';
  const sorted = [...scale].sort((a, b) => b[1] - a[1]);
  const hit = sorted.find(([, min]) => pct >= min);
  return hit ? hit[0] : sorted[sorted.length - 1][0];
}
export function letterColor(l) {
  return l[0] === 'A' ? '#4CC38A' : l[0] === 'B' ? '#DAAA00' : l[0] === 'C' ? '#F0A04F' : '#F0654F';
}

/** My entry counts only while Brightspace has no grade, or a 0. A real posted grade always wins. */
export function usesMine(s) { return !!s && isNum(s.me) && (!isNum(s.bs) || s.bs === 0); }
export function effective(s) { return usesMine(s) ? s.me : (s && isNum(s.bs) ? s.bs : null); }
export function isPostedZero(s) { return !!s && s.bs === 0 && !usesMine(s); }

function valueFor(item, s, mode, fill) {
  if (mode === 'bs') return s && isNum(s.bs) ? s.bs : null;
  const e = effective(s);
  if (e !== null) return e;
  if (mode !== 'cur' && s && isNum(s.wi)) return s.wi;
  if (mode === 'solve') return (fill / 100) * item.max;
  return null;
}

/**
 * An item is "bonus" (adds to the numerator only) when it is marked EC inside a normal
 * category. Inside an extra-credit category every item is already extra, so an EC tick there
 * changes nothing: the item counts like any other item of that category.
 */
const isBonus = (cat, item) => !!item.ec && !cat.ec;

/** Items of a category that currently count, after dropping the lowest N. Returns { used, dropped:Set<id> }. */
function selectItems(cat, scores, mode, fill) {
  const graded = [];
  // Extra credit is never assumed when solving for a target: an empty extra-credit item stays empty.
  const m = cat.ec && mode === 'solve' ? 'proj' : mode;
  for (const item of cat.items) {
    if (isBonus(cat, item) || !(item.max > 0)) continue;
    const v = valueFor(item, scores[item.id], m, fill);
    if (v !== null) graded.push({ item, v, pct: (v / item.max) * 100 });
  }
  const dropped = new Set();
  const n = Math.max(0, Math.floor(cat.drop || 0));
  if (n && graded.length > n) {
    [...graded].sort((a, b) => a.pct - b.pct).slice(0, n).forEach((g) => dropped.add(g.item.id));
  }
  return { used: graded.filter((g) => !dropped.has(g.item.id)), dropped };
}

/** Category average in percent, or null if nothing in it has a score yet. */
export function categoryAverage(cat, scores, mode = 'cur', fill = 0) {
  const { used } = selectItems(cat, scores, mode, fill);
  // Extra-credit items add to the numerator only.
  const bonus = cat.items.filter((i) => isBonus(cat, i)).map((item) => ({ item, v: valueFor(item, scores[item.id], mode === 'solve' ? 'proj' : mode, fill) }))
    .filter((b) => b.v !== null);
  if (!used.length) return null;
  if (cat.mode === 'points') {
    const den = used.reduce((a, g) => a + g.item.max, 0);
    const num = used.reduce((a, g) => a + g.v, 0) + bonus.reduce((a, b) => a + b.v, 0);
    return den ? (num / den) * 100 : null;
  }
  const bonusPct = bonus.reduce((a, b) => a + (b.item.max > 0 ? (b.v / b.item.max) * 100 : b.v), 0);
  return (used.reduce((a, g) => a + g.pct, 0) + bonusPct) / used.length;
}

/** Ids of items currently being dropped (for display: uses actual + what-if scores). */
export function droppedItems(cat, scores) { return selectItems(cat, scores, 'proj', 0).dropped; }

/** Weighted course grade in percent, or null when there is nothing to grade yet. */
export function courseGrade(scheme, scores, mode = 'cur', fill = 0) {
  if (scheme.pooled) return pooledGrade(scheme, scores, mode, fill);
  let weightSum = 0; let sum = 0; let any = false;
  for (const cat of scheme.categories) {
    const w = Number(cat.weight) || 0;
    const avg = categoryAverage(cat, scores, mode, fill);
    if (avg === null) continue;
    any = true;
    sum += w * avg;
    if (!cat.ec) weightSum += w; // an extra-credit category adds points without adding weight
  }
  if (!any || !weightSum) return null;
  return sum / weightSum;
}

/**
 * Points gradebook ("pooled"): the grade is total points earned ÷ total points possible
 * across every graded item, the way a Brightspace "Points" gradebook works. Category
 * weights are ignored; drops still apply per category; extra credit adds points only.
 */
function pooledGrade(scheme, scores, mode, fill) {
  let num = 0; let den = 0; let any = false;
  for (const cat of scheme.categories) {
    const { used } = selectItems(cat, scores, mode, fill);
    const bonus = cat.items.filter((i) => isBonus(cat, i)).map((item) => valueFor(item, scores[item.id], mode === 'solve' ? 'proj' : mode, fill)).filter((v) => v !== null);
    num += used.reduce((a, g) => a + g.v, 0) + bonus.reduce((a, v) => a + v, 0);
    if (!cat.ec) { den += used.reduce((a, g) => a + g.item.max, 0); if (used.length) any = true; }
  }
  return any && den ? (num / den) * 100 : null;
}

export function totalWeight(scheme) {
  return scheme.categories.filter((c) => !c.ec).reduce((a, c) => a + (Number(c.weight) || 0), 0);
}

/** True if any non-extra-credit item still has no actual or what-if score. */
export function hasOpenItems(scheme, scores) {
  return scheme.categories.some((c) => !c.ec && c.items.some((i) => !i.ec && i.max > 0 && effective(scores[i.id]) === null && !isNum(scores[i.id]?.wi)));
}

/**
 * What average do I need on everything remaining to reach `target` percent?
 *   { state: 'none' }                 nothing left to fill in
 *   { state: 'locked' }               reached even with zeros on what's left
 *   { state: 'need', x }              need x% on average (x ≤ 100)
 *   { state: 'extra', x }             only reachable with extra credit (100 < x ≤ 120)
 *   { state: 'impossible' }           out of reach
 */
export function solveNeeded(scheme, scores, target) {
  if (!hasOpenItems(scheme, scores)) return { state: 'none' };
  const g = (x) => courseGrade(scheme, scores, 'solve', x) ?? 0;
  if (g(0) >= target) return { state: 'locked' };
  if (g(120) < target) return { state: 'impossible' };
  let lo = 0; let hi = 120;
  for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (g(mid) >= target) hi = mid; else lo = mid; }
  const x = Math.round(hi * 100) / 100;
  return { state: x > 100 ? 'extra' : 'need', x };
}

/** Items with no actual score yet (the ones "what do I need on this?" can be asked about). */
export function openItems(scheme, scores) {
  return scheme.categories.flatMap((c) => c.items.filter((i) => i.max > 0 && effective(scores[i.id]) === null).map((item) => ({ item, cat: c })));
}

/**
 * What do I need on ONE item to reach `target` percent? Everything already graded counts,
 * plus any what-if scores; other items with no score are left out, exactly as in the
 * current grade. Same states as solveNeeded, with `points` (out of item.max) and `x` (percent).
 */
export function solveItemNeeded(scheme, scores, itemId, target) {
  const hit = openItems(scheme, scores).find((o) => o.item.id === itemId);
  if (!hit) return { state: 'none' };
  const { item } = hit;
  const g = (pts) => courseGrade(scheme, { ...scores, [itemId]: { ...(scores[itemId] || {}), wi: pts } }, 'proj') ?? 0;
  const top = item.ec || hit.cat.ec ? item.max : item.max * 1.2;
  if (g(0) >= target) return { state: 'locked', max: item.max };
  // best: the grade with a perfect score here; null when nothing that carries weight is graded
  if (g(top) < target) return { state: 'impossible', max: item.max, best: courseGrade(scheme, { ...scores, [itemId]: { ...(scores[itemId] || {}), wi: item.max } }, 'proj') };
  let lo = 0; let hi = top;
  for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (g(mid) >= target) hi = mid; else lo = mid; }
  const points = Math.ceil(hi * 100 - 1e-6) / 100;
  return { state: points > item.max ? 'extra' : 'need', points, x: (points / item.max) * 100, max: item.max };
}

/** Move a category up or down (dir = -1 | 1), or insert a new one at an index. */
export function shiftCategory(scheme, catId, dir) {
  const i = scheme.categories.findIndex((c) => c.id === catId); const j = i + dir;
  if (i < 0 || j < 0 || j >= scheme.categories.length) return false;
  [scheme.categories[i], scheme.categories[j]] = [scheme.categories[j], scheme.categories[i]];
  return true;
}
export function insertCategory(scheme, index) {
  const cat = { id: uid(), name: 'New category', weight: 0, drop: 0, mode: 'percent', items: [{ id: uid(), bs: null, name: 'Item 1', max: 100 }] };
  scheme.categories.splice(Math.max(0, Math.min(index, scheme.categories.length)), 0, cat);
  return cat;
}

/** Counts for the overview badges. */
export function entryStats(scheme, scores) {
  let mine = 0; let zeros = 0;
  for (const c of scheme.categories) for (const i of c.items) {
    const s = scores[i.id];
    if (usesMine(s)) mine++; else if (isPostedZero(s)) zeros++;
  }
  return { mine, zeros };
}

/** The four headline numbers. */
export function summary(scheme, scores) {
  return {
    bs: courseGrade(scheme, scores, 'bs'),
    real: courseGrade(scheme, scores, 'cur'),
    projected: courseGrade(scheme, scores, 'proj'),
  };
}

// ------------------------------------------------------------- Brightspace import / refresh

const uid = () => 'u' + Math.random().toString(36).slice(2, 9);

/**
 * In a weighted Brightspace gradebook, items inside a category can be weighted equally
 * (every homework counts the same even if one is out of 40 and another out of 110) or by
 * points. Equal item weights with differing max points means "percent" mode.
 */
function equalWeighted(items) {
  const real = items.filter((i) => !i.bonus && !i.placeholder && isNum(i.weight) && i.weight > 0);
  if (real.length < 2 || real.length !== items.filter((i) => !i.bonus && !i.placeholder).length) return false;
  const sameWeight = real.every((i) => Math.abs(i.weight - real[0].weight) < 1e-6);
  const sameMax = real.every((i) => Number(i.max) === Number(real[0].max));
  return sameWeight && !sameMax;
}

/**
 * Build a starting scheme from normalized Brightspace grade data:
 *   bs = { categories: [{id,name,weight,maxPoints,drop}], items: [{id,name,max,categoryId,bonus,weight,excluded}], weighted }
 * Weighted gradebooks keep Brightspace's weights; points gradebooks get weights
 * proportional to each category's total points.
 */
export function importScheme(bs, prev = null) {
  const items = (bs?.items || []).filter((i) => !i.excluded);
  const catDefs = [...(bs?.categories || [])];
  const loose = items.filter((i) => !catDefs.some((c) => String(c.id) === String(i.categoryId)));
  const cats = catDefs.map((c) => ({ def: c, items: items.filter((i) => String(i.categoryId) === String(c.id)) }));
  // Brightspace says which kind of gradebook this is ("Weighted" or "Points"); older cached
  // data without that field falls back to "weighted if any category carries a weight".
  const weighted = bs?.system ? bs.system === 'Weighted' : catDefs.some((c) => isNum(c.weight) && c.weight > 0);
  if (loose.length && weighted) {
    // Weighted gradebook: an item outside any category carries its own share of the final grade.
    // A bonus item there is extra credit worth its weight.
    for (const i of loose) cats.push({ def: { id: 'item-' + i.id, name: i.name, weight: i.weight ?? null, maxPoints: i.max, drop: 0, ec: !!i.bonus }, items: [{ ...i, bonus: false }] });
  } else if (loose.length) {
    // Points gradebook: uncategorized items are just more points. With no categories at all,
    // group them by name prefix ("HW1…", "HW2…" → HW; "PA1…" → PA) so they are easy to weight later.
    const groups = new Map();
    for (const i of loose) {
      const m = catDefs.length ? null : /^([A-Za-z]{2,})[\s_-]*\d/.exec(String(i.name || ''));
      const key = m ? m[1].toUpperCase() : 'other';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(i);
    }
    const other = groups.get('other') || [];
    for (const [key, list] of groups) if (key !== 'other' && list.length < 2) { other.push(...list); groups.delete(key); }
    if (other.length) groups.set('other', other); else groups.delete('other');
    for (const [key, list] of groups) cats.push({ def: { id: 'grp-' + key, name: key === 'other' ? 'Other items' : key, weight: null, drop: 0 }, items: list });
  }
  const points = (c) => c.items.filter((i) => !i.bonus).reduce((a, i) => a + (Number(i.max) || 0), 0) || Number(c.def.maxPoints) || 0;
  const totalPts = cats.reduce((a, c) => a + points(c), 0) || 1;
  // A weighted category with nothing in it yet (a Final that has not been created, say) still
  // counts toward the grade: keep it, with one placeholder item to enter a score or what-if on.
  for (const c of cats) if (!c.items.length && isNum(c.def.weight) && c.def.weight > 0) c.items = [{ id: 'ph-' + c.def.id, name: c.def.name, max: 100, placeholder: true }];
  const categories = cats.filter((c) => c.items.length).map((c) => ({
    id: 'bs-' + c.def.id,
    name: c.def.name,
    weight: weighted ? round2(Number(c.def.weight) || 0) : round2((points(c) / totalPts) * 100),
    drop: Number(c.def.drop) || 0,
    mode: equalWeighted(c.items) ? 'percent' : 'points',
    ...(c.def.ec ? { ec: true } : {}),
    items: c.items.map((i) => (i.placeholder ? { id: String(i.id), bs: null, name: i.name, max: 100 } : { id: 'bs-' + i.id, bs: String(i.id), name: i.name, max: Number(i.max) > 0 ? Number(i.max) : 100, ...(i.bonus ? { ec: true } : {}) })),
  }));
  return { categories, scale: prev?.scale || DEFAULT_SCALE.map((r) => [...r]), removed: [], edited: false, ...(weighted ? {} : { pooled: true }) };
}

/** Move an item to another category of the same scheme (used by "Edit scheme"). */
export function moveItem(scheme, itemId, toCategoryId) {
  const from = scheme.categories.find((c) => c.items.some((i) => i.id === itemId));
  const to = scheme.categories.find((c) => c.id === toCategoryId);
  if (!from || !to || from === to) return false;
  const item = from.items.find((i) => i.id === itemId);
  from.items = from.items.filter((i) => i.id !== itemId);
  to.items.push(item);
  return true;
}

/**
 * Brightspace grades refreshed: update what Brightspace owns but keep my scheme edits.
 * Until the user edits the scheme it simply tracks Brightspace. After that we only add
 * newly created grade items (to their category, else "New from Brightspace") and refresh
 * names/max points of untouched items.
 */
export function mergeScheme(scheme, bs) {
  if (!scheme || !scheme.edited) return importScheme(bs, scheme);
  const fresh = importScheme(bs, scheme);
  const out = structuredClone(scheme);
  const known = new Set(out.categories.flatMap((c) => c.items.map((i) => i.bs)).filter(Boolean));
  const removed = new Set(out.removed || []);
  for (const fc of fresh.categories) {
    for (const fi of fc.items) {
      if (known.has(fi.bs) || removed.has(fi.bs)) continue;
      let target = out.categories.find((c) => c.id === fc.id);
      if (!target) {
        target = out.categories.find((c) => c.id === 'bs-new');
        if (!target) { target = { id: 'bs-new', name: 'New from Brightspace', weight: 0, drop: 0, mode: 'points', items: [] }; out.categories.push(target); }
      }
      target.items.push(fi);
    }
  }
  return out;
}

/** Combine Brightspace values and my stored entries into the `scores` map the math uses. */
export function buildScores(scheme, bsValues = {}, entries = {}) {
  const scores = {};
  for (const c of scheme.categories) for (const i of c.items) {
    const v = i.bs ? bsValues[i.bs] : null;
    let bs = null;
    if (v && isNum(v.num)) {
      // Brightspace reports points against its own denominator; rescale if I changed max points.
      bs = isNum(v.den) && v.den > 0 && v.den !== i.max ? (v.num / v.den) * i.max : v.num;
    }
    const e = entries[i.id] || {};
    scores[i.id] = { bs, me: isNum(e.me) ? e.me : null, wi: isNum(e.wi) ? e.wi : null, bsAtEntry: e.bsAtEntry ?? null };
  }
  return scores;
}

/**
 * Brightspace posted new grades: wherever a real (non-zero) official grade now exists,
 * it wins and my entry is cleared. Returns the cleaned entries plus counts for the notice
 * ("professor posted 5 grades, 3 of your entries replaced").
 *   prevBs / nextBs: { [bsId]: {num, den} } before and after the refresh.
 */
export function reconcileEntries(scheme, entries, prevBs = {}, nextBs = {}) {
  const out = { ...entries };
  let posted = 0; let replaced = 0;
  const real = (v) => !!v && isNum(v.num) && v.num !== 0;
  for (const c of scheme.categories) for (const i of c.items) {
    if (!i.bs) continue;
    const before = prevBs[i.bs]; const after = nextBs[i.bs];
    const e = out[i.id];
    const newlyPosted = real(after) && (!real(before) || before.num !== after.num);
    if (newlyPosted && (!before || !real(before))) posted++;
    if (e && isNum(e.me) && real(after)) {
      // bsAtEntry remembers what Brightspace showed when I typed my score (nothing, or 0).
      replaced++;
      const { me, bsAtEntry, ...rest } = e; // eslint-disable-line no-unused-vars
      if (Object.keys(rest).length) out[i.id] = rest; else delete out[i.id];
    }
  }
  return { entries: out, posted, replaced };
}

export function gradeNotice(courseName, posted, replaced) {
  if (!posted && !replaced) return null;
  const n = Math.max(posted, replaced);
  return `${courseName}: professor posted ${n} grade${n === 1 ? '' : 's'}, ${replaced} of your entr${replaced === 1 ? 'y' : 'ies'} replaced.`;
}

/**
 * A curve the student was told about: percentage points added to the course grade
 * (+3 turns an 88% into a 91%). Applies to "your real grade", "projected" and the target
 * solvers, never to what Brightspace shows.
 */
export const CURVE_MIN = -20; export const CURVE_MAX = 40;
export function cleanCurve(v) { return isNum(v) ? Math.max(CURVE_MIN, Math.min(CURVE_MAX, round2(v))) : 0; }
export function curved(pct, curve) { return isNum(pct) ? pct + cleanCurve(curve) : null; }

export function round2(n) { return Math.round(n * 100) / 100; }
export function fmtPct(n, digits = 1) { return isNum(n) ? `${n.toFixed(digits)}%` : '—'; }
export { uid as newId };
