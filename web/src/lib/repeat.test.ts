import { buildEvents, resolveModel } from './model';
import { base, emptyData } from './fixtures';
import { cleanCustom, describeRepeat, expandCustom, fromForm, HORIZON, noRepeat, occurrenceDays, skipDay, suggestUntil, toForm } from './repeat';
import { addDays } from './dates';
import type { CustomEvt } from '../types';

const C = (over: Partial<CustomEvt> = {}): CustomEvt => ({ id: 'c1', title: 'Réviser', subject: '', date: '2026-10-12', time: '20:00', tend: '', ...over });  // 2026-10-12 is a Monday

describe('occurrenceDays', () => {
  it('a session that does not repeat is just its date', () => {
    expect(occurrenceDays(C())).toEqual(['2026-10-12']);
  });
  it('every day, and every 3 days', () => {
    expect(occurrenceDays(C({ repeat: { freq: 'day', every: 1, until: '2026-10-15' } }))).toEqual(['2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15']);
    expect(occurrenceDays(C({ repeat: { freq: 'day', every: 3, until: '2026-10-21' } }))).toEqual(['2026-10-12', '2026-10-15', '2026-10-18', '2026-10-21']);
  });
  it('every week falls on the weekday of the first date unless days are chosen', () => {
    expect(occurrenceDays(C({ repeat: { freq: 'week', every: 1, until: '2026-11-02' } }))).toEqual(['2026-10-12', '2026-10-19', '2026-10-26', '2026-11-02']);
  });
  it('chosen weekdays (Monday, Wednesday, Saturday), including the days before the first date in its week being left out', () => {
    // first date is a Wednesday: the Monday of that week is before it and is not an occurrence
    const days = occurrenceDays(C({ date: '2026-10-14', repeat: { freq: 'week', every: 1, days: [0, 2, 5], until: '2026-10-26' } }));
    expect(days).toEqual(['2026-10-14', '2026-10-17', '2026-10-19', '2026-10-21', '2026-10-24', '2026-10-26']);
  });
  it('every 2 weeks keeps every other week, counted from the week of the first date', () => {
    const days = occurrenceDays(C({ repeat: { freq: 'week', every: 2, days: [0, 3], until: '2026-11-12' } }));
    expect(days).toEqual(['2026-10-12', '2026-10-15', '2026-10-26', '2026-10-29', '2026-11-09', '2026-11-12']);
  });
  it('every month keeps the day of the month, and the last day for shorter months', () => {
    expect(occurrenceDays(C({ date: '2026-01-31', repeat: { freq: 'month', every: 1, until: '2026-04-30' } }))).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
    expect(occurrenceDays(C({ date: '2026-10-12', repeat: { freq: 'month', every: 2, until: '2027-02-12' } }))).toEqual(['2026-10-12', '2026-12-12', '2027-02-12']);
  });
  it('days removed one by one are left out, and a repetition never runs more than a year', () => {
    expect(occurrenceDays(C({ repeat: { freq: 'day', every: 1, until: '2026-10-14' }, skip: ['2026-10-13'] }))).toEqual(['2026-10-12', '2026-10-14']);
    const all = occurrenceDays(C({ repeat: { freq: 'day', every: 1, until: '2035-01-01' } }));
    expect(all).toHaveLength(HORIZON + 1);
    expect(all[all.length - 1]).toBe(addDays('2026-10-12', HORIZON));
  });
  it('an end before the first date gives only the first date', () => {
    expect(occurrenceDays(C({ repeat: { freq: 'day', every: 1, until: '2026-10-01' } }))).toEqual(['2026-10-12']);
  });
});

describe('expandCustom / buildEvents', () => {
  it('a plain session keeps its id and has no series', () => {
    const [e] = expandCustom(C({ work: 'revision' }), '20:00');
    expect(e).toMatchObject({ id: 'c1', kind: 'perso', check: true, work: 'revision', date: '2026-10-12' });
    expect(e.series).toBeUndefined();
  });
  it('a repeating session gives one line per day, the first keeping the session id', () => {
    const evs = expandCustom(C({ work: 'exercices', repeat: { freq: 'day', every: 1, until: '2026-10-14' } }), '20:00');
    expect(evs.map((e) => e.id)).toEqual(['c1', 'c1@2026-10-13', 'c1@2026-10-14']);
    expect(evs.every((e) => e.series === 'c1' && e.work === 'exercices' && e.kind === 'perso')).toBe(true);
    expect(evs.some((e) => 'repeat' in e || 'skip' in e)).toBe(false);
  });
  it('they appear in the planner in date order with the other items, and each can be ticked on its own', () => {
    const d = emptyData();
    d.custom.push(C({ repeat: { freq: 'week', every: 1, until: '2026-10-26' } }));
    const evs = buildEvents(resolveModel(base, d), d);
    const mine = evs.filter((e) => e.kind === 'perso');
    expect(mine.map((e) => e.date)).toEqual(['2026-10-12', '2026-10-19', '2026-10-26']);
    expect(new Set(mine.map((e) => e.id)).size).toBe(3);
  });
  it('removing one occurrence keeps the others; removing the only one of a plain session removes it', () => {
    const d = emptyData();
    d.custom.push(C({ repeat: { freq: 'day', every: 1, until: '2026-10-14' } }), C({ id: 'c2' }));
    skipDay(d, 'c1', '2026-10-13');
    expect(d.custom[0].skip).toEqual(['2026-10-13']);
    skipDay(d, 'c2', '2026-10-12');
    expect(d.custom.map((c) => c.id)).toEqual(['c1']);
  });
});

describe('form helpers', () => {
  it('toForm / fromForm round-trip, and nothing repeats by default', () => {
    expect(fromForm({ ...noRepeat }, '2026-10-12')).toBeUndefined();
    const r = { freq: 'week' as const, every: 2, days: [0, 3], until: '2026-11-12' };
    expect(fromForm(toForm(r), '2026-10-12')).toEqual(r);
  });
  it('sorts the days, drops invalid ones and bounds the interval; weeks with no day chosen use the first date', () => {
    expect(fromForm({ freq: 'week', every: 99, days: [3, 0, 3, 9], until: '2026-11-01' }, '2026-10-12')).toEqual({ freq: 'week', every: 52, days: [0, 3], until: '2026-11-01' });
    expect(fromForm({ freq: 'week', every: 1, days: [], until: '2026-11-01' }, '2026-10-12')).toEqual({ freq: 'week', every: 1, until: '2026-11-01' });
  });
  it('without an end, a repetition runs to the end of the planner, else 8 weeks, never over a year', () => {
    const d = emptyData();
    const evs = buildEvents(resolveModel(base, d), d);
    const last = evs.reduce((m, e) => ((e.end || e.date) > m ? e.end || e.date : m), '');
    expect(suggestUntil('2026-10-12', evs)).toBe(last < addDays('2026-10-12', HORIZON) ? last : addDays('2026-10-12', HORIZON));
    expect(suggestUntil('2026-10-12', [])).toBe('2026-12-07');
    expect(suggestUntil('2026-10-12', [{ id: 'x', kind: 'exam', date: '2030-01-01' }])).toBe(addDays('2026-10-12', HORIZON));
  });
});

describe('describeRepeat', () => {
  const wd = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
  const t = (s: string): string => s;
  const tf = (s: string, v: Record<string, string | number> = {}): string => s.replace(/\{(\w+)\}/g, (_m, k) => String(v[k]));
  it('says it in words', () => {
    expect(describeRepeat({ freq: 'day', every: 1, until: '2026-11-01' }, '2026-10-12', t, tf, wd, (d) => d)).toBe('Tous les jours · jusqu’au 2026-11-01');
    expect(describeRepeat({ freq: 'week', every: 2, days: [0, 2], until: '2026-11-01' }, '2026-10-12', t, tf, wd, (d) => d)).toBe('Toutes les 2 semaines · lun., mer. · jusqu’au 2026-11-01');
    expect(describeRepeat({ freq: 'week', every: 1, until: '2026-11-01' }, '2026-10-14', t, tf, wd, (d) => d)).toBe('Toutes les semaines · mer. · jusqu’au 2026-11-01');
  });
});

describe('cleanCustom (saved file from an older version or edited by hand)', () => {
  it('leaves a plain session untouched', () => {
    expect(cleanCustom(C())).toEqual(C());
  });
  it('drops an unknown type, a broken repetition and bad skipped days', () => {
    const bad = { ...C(), work: 'nope', repeat: { freq: 'hourly', every: 1, until: '2026-11-01' }, skip: ['x', '2026-10-13'] } as unknown as CustomEvt;
    expect(cleanCustom(bad)).toEqual(C({ skip: ['2026-10-13'] }));
    expect(cleanCustom({ ...C(), repeat: { freq: 'day', every: 1, until: '2020-01-01' } })).toEqual(C());   // ends before it starts
  });
  it('bounds the interval and the weekdays', () => {
    const r = cleanCustom({ ...C(), work: 'cours', repeat: { freq: 'week', every: 0, days: [6, 1, 1, 12], until: '2026-11-01' } });
    expect(r.work).toBe('cours');
    expect(r.repeat).toEqual({ freq: 'week', every: 1, days: [1, 6], until: '2026-11-01' });
  });
});
