import type { CustomEvt, Data, Evt, Repeat, Translate, TranslateF, Work } from '../types';
import { addDays, diff, iso, parse } from './dates';

/** Kinds of work a personal session can be for. */
export const WORKS: Work[] = ['revision', 'cours', 'exercices'];
export const WORK_LABEL: Record<Work, string> = { revision: 'Révision', cours: 'Apprentissage du cours', exercices: 'Exercices' };
export const WORK_ICON: Record<Work, string> = { revision: '🔁', cours: '📖', exercices: '✏️' };
export const isWork = (v: unknown): v is Work => typeof v === 'string' && (WORKS as string[]).includes(v);

/** A repeating session never goes further than this many days after its first date. */
export const HORIZON = 366;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const isDay = (v: unknown): v is string => typeof v === 'string' && DAY.test(v) && !Number.isNaN(parse(v).getTime());

/** 0 = Monday ... 6 = Sunday. */
export const weekdayOf = (day: string): number => (parse(day).getDay() + 6) % 7;
const mondayOf = (day: string): string => addDays(day, -weekdayOf(day));

/** The weekdays a weekly repetition falls on (the weekday of the first date when none was chosen). */
export const repeatDays = (r: Repeat, start: string): number[] => (r.days && r.days.length ? r.days : [weekdayOf(start)]);

/** Days of a personal session: just its date, or every day of its repetition (minus the ones removed one by one). */
export function occurrenceDays(c: Pick<CustomEvt, 'date' | 'repeat' | 'skip'>): string[] {
  const r = c.repeat;
  if (!r || !isDay(c.date) || !isDay(r.until) || r.until < c.date) return [c.date];
  const until = r.until < addDays(c.date, HORIZON) ? r.until : addDays(c.date, HORIZON);
  const n = Math.max(1, Math.floor(Number(r.every)) || 1);
  const skip = new Set(c.skip || []);
  const out: string[] = [];
  const push = (day: string): void => { if (!skip.has(day)) out.push(day); };
  if (r.freq === 'day') {
    for (let i = 0; addDays(c.date, i) <= until; i += n) push(addDays(c.date, i));
  } else if (r.freq === 'week') {
    const days = repeatDays(r, c.date), first = mondayOf(c.date);
    for (let day = c.date; day <= until; day = addDays(day, 1)) {
      if (days.includes(weekdayOf(day)) && Math.floor(diff(mondayOf(day), first) / 7) % n === 0) push(day);
    }
  } else {
    const [y, m, d] = c.date.split('-').map(Number);
    for (let i = 0; ; i += n) {
      const last = new Date(y, m - 1 + i + 1, 0).getDate();                 // a 31st falls on the last day of shorter months
      const day = iso(new Date(y, m - 1 + i, Math.min(d, last)));
      if (day > until) break;
      push(day);
    }
  }
  return out;
}

/** The planner lines of a personal session: one, or one per occurrence (the first keeps the session's own id). */
export function expandCustom(c: CustomEvt, time: string): Evt[] {
  const { repeat, skip, ...rest } = c;
  void skip;
  const base = { check: true, kind: 'perso' as const, ...rest, work: c.work, time };
  if (!repeat) return [base];
  return occurrenceDays(c).map((date) => ({ ...base, id: date === c.date ? c.id : c.id + '@' + date, date, series: c.id }));
}

/** Remove one day of a repeating session (or the whole session when it does not repeat). */
export function skipDay(d: Data, seriesId: string, day: string): void {
  const c = d.custom.find((x) => x.id === seriesId);
  if (!c) return;
  if (!c.repeat) { d.custom = d.custom.filter((x) => x.id !== seriesId); return; }
  c.skip = Array.from(new Set((c.skip || []).concat(day))).sort();
}

/** Repetition as the form handles it ('' = does not repeat). */
export interface RepeatForm { freq: '' | Repeat['freq']; every: number; days: number[]; until: string }
export const noRepeat: RepeatForm = { freq: '', every: 1, days: [], until: '' };

export const toForm = (r: Repeat | undefined): RepeatForm => (r ? { freq: r.freq, every: r.every, days: r.days || [], until: r.until } : { ...noRepeat });

export function fromForm(f: RepeatForm, start: string, evs: Evt[] = []): Repeat | undefined {
  if (!f.freq) return undefined;
  const every = Math.min(52, Math.max(1, Math.floor(Number(f.every)) || 1));
  const until = isDay(f.until) && f.until >= start ? f.until : suggestUntil(start, evs);
  const days = Array.from(new Set(f.days.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))).sort((a, b) => a - b);
  return f.freq === 'week' && days.length ? { freq: 'week', every, days, until } : { freq: f.freq, every, until };
}

/** Where a repetition ends when nothing was chosen: the last day of the planner, else eight weeks, never more than a year. */
export function suggestUntil(start: string, evs: Evt[]): string {
  let last = '';
  for (const e of evs) { const d = e.end || e.date; if (e.kind !== 'perso' && d > last) last = d; }
  const cap = addDays(start, HORIZON), fallback = addDays(start, 56);
  const want = last > start ? last : fallback;
  return want < cap ? want : cap;
}

/** "Every 2 weeks · Mon, Wed · until 12 Jan 2027" */
export function describeRepeat(r: Repeat, start: string, t: Translate, tf: TranslateF, wd: string[], fmtDay: (day: string) => string): string {
  const n = r.every;
  const base = r.freq === 'day' ? (n > 1 ? tf('Tous les {n} jours', { n }) : t('Tous les jours'))
    : r.freq === 'week' ? (n > 1 ? tf('Toutes les {n} semaines', { n }) : t('Toutes les semaines'))
    : (n > 1 ? tf('Tous les {n} mois', { n }) : t('Tous les mois'));
  const days = r.freq === 'week' ? ' · ' + repeatDays(r, start).map((i) => wd[i]).join(', ') : '';
  return base + days + ' · ' + tf('jusqu’au {d}', { d: fmtDay(r.until) });
}

/** Keep only what a repeating personal session may contain (the saved file could have been edited by hand or by an older version). */
export function cleanCustom(c: CustomEvt): CustomEvt {
  const out: CustomEvt = { ...c };
  if (!isWork(c.work)) delete out.work;
  const r = c.repeat as Partial<Repeat> | undefined;
  const freq = r && ['day', 'week', 'month'].includes(r.freq as string) ? (r.freq as Repeat['freq']) : null;
  if (freq && r && isDay(r.until) && isDay(c.date) && r.until >= c.date) {
    const days = Array.isArray(r.days) ? Array.from(new Set(r.days.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))).sort((a, b) => a - b) : [];
    out.repeat = { freq, every: Math.min(52, Math.max(1, Math.floor(Number(r.every)) || 1)), ...(freq === 'week' && days.length ? { days } : {}), until: r.until };
  } else delete out.repeat;
  if (Array.isArray(c.skip)) out.skip = c.skip.filter(isDay); else delete out.skip;
  if (out.skip && !out.skip.length) delete out.skip;
  return out;
}
