import { base, emptyData } from './fixtures';
import { resolveModel } from './model';
import { BONUS, cleanCoefs, cleanGrades, coefOf, examKey, examMark, examTypeAverage, gradeKey, isPass, maxOf, outOf20, overallAverage, parseNum, setGrade, setSubjectCoef, subjectAverage } from './grades';
import { normalizeData } from './normalize';

// fixtures: subjects m1 (Maths) and m2 (Physics), assignments d1 and d2
const make = (mut?: (d: ReturnType<typeof emptyData>) => void) => {
  const d = emptyData(); mut?.(d);
  return { d, m: resolveModel(base, d) };
};

describe('parseNum', () => {
  it('accepts a comma or a dot, nothing as "empty" and everything else as bad', () => {
    expect(parseNum('14,5')).toBe(14.5);
    expect(parseNum(' 12.25 ')).toBe(12.25);
    expect(parseNum('0')).toBe(0);
    expect(parseNum('')).toBeNull();
    expect(parseNum('   ')).toBeNull();
    for (const bad of ['abc', '-3', '1e3', '12,', '1,2,3', '١٢']) expect(parseNum(bad), bad).toBe('bad');
  });
});

describe('a mark', () => {
  it('is out of 20 and counts once unless said otherwise; other scales are brought back to 20', () => {
    expect(maxOf({})).toBe(20); expect(coefOf({})).toBe(1);
    expect(outOf20({ n: 15 })).toBe(15);
    expect(outOf20({ n: 7, max: 10 })).toBe(14);
    expect(outOf20({ n: 30, max: 60 })).toBe(10);
    expect(maxOf({ max: 0 })).toBe(20); expect(coefOf({ coef: -2 })).toBe(1);   // a bad value falls back to the default
  });
});

describe('averages', () => {
  it('no mark, no average', () => {
    const { d, m } = make();
    expect(subjectAverage(m, d, 'm1')).toEqual({ value: null, count: 0 });
    expect(overallAverage(m, d)).toEqual({ value: null, count: 0 });
  });
  it('a subject average weights each mark by its coefficient', () => {
    const { d, m } = make((x) => {
      x.grades[gradeKey('d1', 'm1')] = { n: 10 };                 // 10/20, coef 1
      x.grades[gradeKey('d2', 'm1')] = { n: 16, coef: 3 };        // 16/20, coef 3
    });
    expect(subjectAverage(m, d, 'm1')).toEqual({ value: (10 * 1 + 16 * 3) / 4, count: 2 });   // 14.5
  });
  it('marks on another scale count out of 20 (7/10 = 14/20)', () => {
    const { d, m } = make((x) => {
      x.grades[gradeKey('d1', 'm1')] = { n: 7, max: 10 };
      x.grades[gradeKey('d2', 'm1')] = { n: 10 };
    });
    expect(subjectAverage(m, d, 'm1').value).toBe(12);
  });
  it('a 0 is a mark; a field without a mark (only a coefficient) is not', () => {
    const { d, m } = make((x) => { x.grades[gradeKey('d1', 'm1')] = { n: 0 }; x.grades[gradeKey('d2', 'm1')] = { coef: 5 }; });
    expect(subjectAverage(m, d, 'm1')).toEqual({ value: 0, count: 1 });
  });
  it('the overall average weights each subject by its coefficient and leaves out subjects without marks', () => {
    const { d, m } = make((x) => {
      x.grades[gradeKey('d1', 'm1')] = { n: 12 };
      x.grades[gradeKey('d1', 'm2')] = { n: 18 };
      x.coefs.m1 = 2;                                             // Maths counts twice, Physics once
    });
    expect(overallAverage(m, d)).toEqual({ value: (12 * 2 + 18 * 1) / 3, count: 2 });
    const only = make((x) => { x.grades[gradeKey('d1', 'm2')] = { n: 18 }; x.coefs.m1 = 9; });
    expect(overallAverage(only.m, only.d)).toEqual({ value: 18, count: 1 });   // Maths has no mark: its coefficient does not matter
  });
  it('an assignment that was removed no longer counts, and comes back with its marks when restored', () => {
    const { d, m } = make((x) => { x.grades[gradeKey('d1', 'm1')] = { n: 10 }; x.grades[gradeKey('d2', 'm1')] = { n: 20 }; x.deleted['d:d2'] = true; });
    expect(subjectAverage(m, d, 'm1').value).toBe(10);
    delete d.deleted['d:d2'];
    expect(subjectAverage(resolveModel(base, d), d, 'm1').value).toBe(15);
  });
});

describe('setGrade / setSubjectCoef', () => {
  it('sets and clears fields, and an empty entry disappears', () => {
    const d = emptyData(), k = gradeKey('d1', 'm1');
    setGrade(d, k, 'n', 14); setGrade(d, k, 'coef', 2);
    expect(d.grades[k]).toEqual({ n: 14, coef: 2 });
    setGrade(d, k, 'n', undefined);
    expect(d.grades[k]).toEqual({ coef: 2 });
    setGrade(d, k, 'coef', undefined);
    expect(d.grades[k]).toBeUndefined();
    setSubjectCoef(d, 'm1', 3); expect(d.coefs.m1).toBe(3);
    setSubjectCoef(d, 'm1', undefined); expect(d.coefs.m1).toBeUndefined();
  });
});

describe('saved data', () => {
  it('older files without marks load with none', () => {
    const d = normalizeData({});
    expect(d.grades).toEqual({}); expect(d.coefs).toEqual({});
  });
  it('keeps valid marks and drops anything else', () => {
    expect(cleanGrades({
      ok: { n: 12.5, max: 20, coef: 2 }, zero: { n: 0 }, extra: { n: 5, foo: 'x' },
      str: { n: '12' }, neg: { n: -1, max: 0, coef: -3 }, huge: { n: 1e9 }, nan: { n: NaN }, arr: [1], nul: null, num: 3
    })).toEqual({ ok: { n: 12.5, max: 20, coef: 2 }, zero: { n: 0 }, extra: { n: 5 } });
    expect(cleanGrades([1, 2])).toEqual({}); expect(cleanGrades('x')).toEqual({}); expect(cleanGrades(undefined)).toEqual({});
    expect(cleanCoefs({ a: 2, b: 0, c: -1, d: 'x', e: 500, f: 0.5 })).toEqual({ a: 2, f: 0.5 });
    expect(cleanCoefs(null)).toEqual({});
  });
  it('goes through normalizeData', () => {
    const d = normalizeData({ grades: { 'd1:m1': { n: 11, coef: 0 } }, coefs: { m1: 2, m2: 'x' } });
    expect(d.grades).toEqual({ 'd1:m1': { n: 11 } }); expect(d.coefs).toEqual({ m1: 2 });
  });
});

describe('exam marks, the DGC bonus and the DCG / DGC averages', () => {
  const withExams = (mut?: (d: ReturnType<typeof emptyData>) => void) => make((x) => {
    x.extra.x.push({ id: 'c1', title: 'Examen', date: '2027-06-01', subject: 'm1', type: 'DCG' });
    x.extra.x.push({ id: 'g1', title: 'Examen', date: '2027-06-10', subject: 'm1', type: 'DGC' });
    x.extra.x.push({ id: 'c2', title: 'Examen', date: '2027-06-02', subject: 'm2', type: 'DCG' });
    x.extra.x.push({ id: 'g2', title: 'Examen', date: '2027-06-11', subject: 'm2', type: 'DGC' });
    mut?.(x);
  });
  const ex = (m: ReturnType<typeof make>['m'], id: string) => m.exams.find((e) => e.id === id) as never;

  it('passes from 10 up (10 included), not below, and not without a mark', () => {
    expect(isPass(10.01)).toBe(true); expect(isPass(10)).toBe(true); expect(isPass(9.99)).toBe(false); expect(isPass(3)).toBe(false); expect(isPass(null)).toBe(false);
    expect(isPass(9.999999999999998)).toBe(true);                         // floating-point noise around an exact 10
  });
  it('a DGC exam gets +1 when the subject assignments average is above 10; a DCG exam never does', () => {
    const { d, m } = withExams((x) => {
      x.grades[gradeKey('d1', 'm1')] = { n: 12 };               // Maths assignments: 12 > 10
      x.grades[examKey('g1')] = { n: 14 }; x.grades[examKey('c1')] = { n: 14 };
    });
    expect(examMark(m, d, ex(m, 'g1'))).toMatchObject({ raw: 14, value: 14 + BONUS, bonus: true });
    expect(examMark(m, d, ex(m, 'c1'))).toMatchObject({ raw: 14, value: 14, bonus: false });
  });
  it('the bonus is given at exactly 10, even when the 10 comes from marks on other scales and coefficients', () => {
    const at10 = withExams((x) => { x.grades[gradeKey('d1', 'm1')] = { n: 10 }; x.grades[examKey('g1')] = { n: 8 }; });
    expect(examMark(at10.m, at10.d, ex(at10.m, 'g1'))).toMatchObject({ value: 9, bonus: true });
    const mixed = withExams((x) => {
      x.grades[gradeKey('d1', 'm1')] = { n: 3, max: 6 };                      // 10 / 20
      x.grades[gradeKey('d2', 'm1')] = { n: 5, max: 10, coef: 3 };            // 10 / 20
      x.grades[examKey('g1')] = { n: 8 };
    });
    expect(subjectAverage(mixed.m, mixed.d, 'm1').value).toBe(10);
    expect(examMark(mixed.m, mixed.d, ex(mixed.m, 'g1'))).toMatchObject({ value: 9, bonus: true });
  });
  it('no bonus below 10, without any assignment mark, or without a subject', () => {
    const below = withExams((x) => { x.grades[gradeKey('d1', 'm1')] = { n: 9.9 }; x.grades[examKey('g1')] = { n: 8 }; });
    expect(examMark(below.m, below.d, ex(below.m, 'g1'))).toMatchObject({ value: 8, bonus: false });
    const none = withExams((x) => { x.grades[examKey('g1')] = { n: 8 }; });
    expect(examMark(none.m, none.d, ex(none.m, 'g1'))).toMatchObject({ value: 8, bonus: false });
    const free = withExams((x) => { x.extra.x.push({ id: 'g3', title: 'Examen', date: '2027-06-12', type: 'DGC' }); x.grades[gradeKey('d1', 'm1')] = { n: 18 }; x.grades[examKey('g3')] = { n: 8 }; });
    expect(examMark(free.m, free.d, ex(free.m, 'g3'))).toMatchObject({ value: 8, bonus: false });
  });
  it('the bonus never takes a mark over 20, and works on the scale of 20 (16/20 on a 10-point exam)', () => {
    const { d, m } = withExams((x) => { x.grades[gradeKey('d1', 'm1')] = { n: 15 }; x.grades[examKey('g1')] = { n: 20 }; x.grades[examKey('g2')] = { n: 5, max: 10 }; x.grades[gradeKey('d1', 'm2')] = { n: 11 }; });
    expect(examMark(m, d, ex(m, 'g1')).value).toBe(20);
    expect(examMark(m, d, ex(m, 'g2'))).toMatchObject({ raw: 10, value: 11, bonus: true });
  });
  it('a mark of 0 on a DGC exam still gets the bonus when it is due', () => {
    const { d, m } = withExams((x) => { x.grades[gradeKey('d1', 'm1')] = { n: 15 }; x.grades[examKey('g1')] = { n: 0 }; });
    expect(examMark(m, d, ex(m, 'g1'))).toMatchObject({ raw: 0, value: 1, bonus: true });
  });
  it('the DCG average and the DGC average are separate; the DGC one counts the bonus; coefficients weight them', () => {
    const { d, m } = withExams((x) => {
      x.grades[gradeKey('d1', 'm1')] = { n: 12 };               // Maths assignments pass, Physics has none
      x.grades[examKey('c1')] = { n: 10 }; x.grades[examKey('c2')] = { n: 16, coef: 2 };
      x.grades[examKey('g1')] = { n: 10 };                      // 11 with the bonus
      x.grades[examKey('g2')] = { n: 14 };                      // no bonus
    });
    expect(examTypeAverage(m, d, 'DCG')).toEqual({ value: (10 * 1 + 16 * 2) / 3, count: 2 });
    expect(examTypeAverage(m, d, 'DGC')).toEqual({ value: (11 + 14) / 2, count: 2 });
  });
  it('without marks there is no average, and an untyped exam belongs to neither average', () => {
    const none = withExams();
    expect(examTypeAverage(none.m, none.d, 'DCG')).toEqual({ value: null, count: 0 });
    const { d, m } = withExams((x) => { x.extra.x.push({ id: 'u', title: 'Examen', date: '2027-06-20', subject: 'm1' }); x.grades[examKey('u')] = { n: 20 }; });
    expect(examTypeAverage(m, d, 'DCG').value).toBeNull(); expect(examTypeAverage(m, d, 'DGC').value).toBeNull();
  });
  it('exam marks survive cleaning of the saved file', () => {
    expect(cleanGrades({ 'exam:g1': { n: 14.5, coef: 2 } })).toEqual({ 'exam:g1': { n: 14.5, coef: 2 } });
  });
});
