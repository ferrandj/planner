import type { Data, Grade } from '../types';
import type { Model } from './model';

/** Marks are out of this by default (the French scale). Every average is given out of it too. */
export const SCALE = 20;
export const MAX_MARK = 1000, MAX_COEF = 100;

export const gradeKey = (devoirId: string, subjectId: string): string => devoirId + ':' + subjectId;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** "14,5" or "14.5" -> 14.5; '' -> null (nothing typed); anything else -> 'bad'. */
export function parseNum(text: string): number | null | 'bad' {
  const s = text.trim().replace(',', '.');
  if (!s) return null;
  if (!/^\d+(\.\d+)?$/.test(s)) return 'bad';
  return Number(s);
}

export const maxOf = (g: Grade): number => (num(g.max) && g.max > 0 ? g.max : SCALE);
export const coefOf = (g: Grade): number => (num(g.coef) && g.coef > 0 ? g.coef : 1);
/** The mark brought back to the scale of 20. */
export const outOf20 = (g: Grade & { n: number }): number => (g.n / maxOf(g)) * SCALE;

export interface Average { value: number | null; count: number }

/** Weighted average of one subject, out of 20: each mark counts as many times as its coefficient. Only the assignments that still exist count. */
export function subjectAverage(model: Model, data: Data, subjectId: string): Average {
  let sum = 0, weight = 0, count = 0;
  for (const d of model.devoirs) {
    const g = data.grades[gradeKey(d.id, subjectId)];
    if (!g || !num(g.n)) continue;
    const w = coefOf(g);
    sum += outOf20(g as Grade & { n: number }) * w; weight += w; count++;
  }
  return { value: weight > 0 ? sum / weight : null, count };
}

export const subjectCoef = (data: Data, subjectId: string): number => {
  const c = data.coefs[subjectId];
  return num(c) && c > 0 ? c : 1;
};

/** Overall average out of 20: the subject averages weighted by the coefficient of each subject (subjects without any mark are left out). */
export function overallAverage(model: Model, data: Data): Average {
  let sum = 0, weight = 0, count = 0;
  for (const s of model.subjects) {
    const a = subjectAverage(model, data, s.id);
    if (a.value === null) continue;
    const w = subjectCoef(data, s.id);
    sum += a.value * w; weight += w; count++;
  }
  return { value: weight > 0 ? sum / weight : null, count };
}

/** Set (or, with undefined, clear) one field of a mark; an entry with nothing left in it disappears. */
export function setGrade(d: Data, key: string, field: keyof Grade, v: number | undefined): void {
  const g: Grade = { ...(d.grades[key] || {}) };
  if (v === undefined) delete g[field]; else g[field] = v;
  if (g.n === undefined && g.max === undefined && g.coef === undefined) delete d.grades[key]; else d.grades[key] = g;
}

export function setSubjectCoef(d: Data, subjectId: string, v: number | undefined): void {
  if (v === undefined) delete d.coefs[subjectId]; else d.coefs[subjectId] = v;
}

/** What a saved file may contain: only finite, in-range numbers; an entry without any valid field is dropped. */
export function cleanGrades(raw: unknown): Data['grades'] {
  const out: Data['grades'] = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
    const r = v as Record<string, unknown>, g: Grade = {};
    if (num(r.n) && r.n >= 0 && r.n <= MAX_MARK) g.n = r.n;
    if (num(r.max) && r.max > 0 && r.max <= MAX_MARK) g.max = r.max;
    if (num(r.coef) && r.coef > 0 && r.coef <= MAX_COEF) g.coef = r.coef;
    if (Object.keys(g).length) out[k] = g;
  }
  return out;
}

export function cleanCoefs(raw: unknown): Data['coefs'] {
  const out: Data['coefs'] = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (num(v) && v > 0 && v <= MAX_COEF) out[k] = v;
  return out;
}
