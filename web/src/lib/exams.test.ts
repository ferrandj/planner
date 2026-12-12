import { base, emptyData } from './fixtures';
import { addExam } from './items';
import { examName, isExamType } from './labels';
import { buildEvents, resolveModel } from './model';
import { setEdit } from './edits';
import { makeT } from './i18n';

const { t } = makeT('fr');
const exams = (d: ReturnType<typeof emptyData>) => buildEvents(resolveModel(base, d), d).filter((e) => e.kind === 'exam');

describe('exams per subject and type (DCG / DGC)', () => {
  it('an exam created without subject or type is a plain exam, as before', () => {
    const d = emptyData();
    const key = addExam(d, '2026-10-11');
    expect(d.extra.x[0]).toMatchObject({ title: 'Examen', date: '2026-11-10' });
    expect(d.extra.x[0].subject).toBeUndefined(); expect(d.extra.x[0].type).toBeUndefined();
    const e = exams(d).find((x) => 'x:' + x.id === key);
    expect(e).toBeDefined();
    expect(e?.subject).toBeUndefined(); expect(e?.etype).toBeUndefined();
    expect(examName(e as never, t)).toBe('Examen');
  });

  it('an exam created for a subject and a type carries both to the planner line', () => {
    const d = emptyData();
    addExam(d, '2026-10-11', 'm1', 'DCG');
    addExam(d, '2026-10-11', 'm1', 'DGC');
    const mine = exams(d).filter((e) => e.subject === 'm1');
    expect(mine.map((e) => e.etype).sort()).toEqual(['DCG', 'DGC']);
    expect(examName(mine.find((e) => e.etype === 'DGC') as never, t)).toBe('Examen DGC');
  });

  it('subject and type can be chosen afterwards, and cleared again', () => {
    const d = emptyData();
    const key = addExam(d, '2026-10-11');
    expect(setEdit(d, base, key, 'subject', 'm2')).toBe(true);
    expect(setEdit(d, base, key, 'type', 'DGC')).toBe(true);
    let e = exams(d).find((x) => 'x:' + x.id === key);
    expect(e).toMatchObject({ subject: 'm2', etype: 'DGC' });
    setEdit(d, base, key, 'subject', ''); setEdit(d, base, key, 'type', '');
    e = exams(d).find((x) => 'x:' + x.id === key);
    expect(e?.subject).toBeFalsy(); expect(e?.etype).toBeUndefined();
  });

  it('a type that is not DCG or DGC (saved file edited by hand) is ignored', () => {
    const d = emptyData();
    d.extra.x.push({ id: 'z1', title: 'Examen', date: '2026-12-01', subject: 'm1', type: 'XYZ' as never });
    const e = exams(d).find((x) => x.id === 'z1');
    expect(e?.etype).toBeUndefined();
    expect(isExamType('DCG')).toBe(true); expect(isExamType('dcg')).toBe(false); expect(isExamType(undefined)).toBe(false);
  });
});
