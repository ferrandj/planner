import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Exam } from '../types';
import { BONUS, examKey, examMark, examTypeAverage, gradeKey, isPass, maxOf, overallAverage, parseNum, SCALE, setGrade, setSubjectCoef, subjectAverage, MAX_COEF, MAX_MARK, type Average } from '../lib/grades';
import { parse } from '../lib/dates';
import { EXAM_TYPES, examName } from '../lib/labels';
import { useApp } from '../state/app';

/** A small number field that keeps what is being typed ("14," is fine) and saves as soon as it is a valid number (or empty). */
function NumField({ value, label, placeholder, limit, zero, onCommit }: { value: number | undefined; label: string; placeholder: string; limit: number; zero?: boolean; onCommit: (v: number | undefined) => void }): ReactNode {
  const { fmt } = useApp();
  const show = (v: number | undefined): string => (v === undefined ? '' : new Intl.NumberFormat(fmt.locale, { maximumFractionDigits: 2, useGrouping: false }).format(v));
  const [draft, setDraft] = useState(show(value));
  const [focus, setFocus] = useState(false);
  useEffect(() => { if (!focus) setDraft(show(value)); }, [value, focus]);   // eslint-disable-line react-hooks/exhaustive-deps
  const valid = (p: number): boolean => p <= limit && (zero || p > 0);       // a mark can be 0; a scale or a coefficient cannot
  const parsed = parseNum(draft);
  const bad = parsed === 'bad' || (typeof parsed === 'number' && !valid(parsed));
  return (
    <input className={'gin' + (bad ? ' bad' : '')} type="text" inputMode="decimal" autoComplete="off" maxLength={7} size={4} value={draft}
      placeholder={placeholder} aria-label={label} aria-invalid={bad || undefined}
      onFocus={() => setFocus(true)} onBlur={() => { setFocus(false); setDraft(show(value)); }}
      onChange={(e) => {
        setDraft(e.target.value);
        const p = parseNum(e.target.value);
        if (p === null) onCommit(undefined);
        else if (p !== 'bad' && valid(p)) onCommit(p);
      }} />
  );
}

/** The three fields of a mark: the mark itself, the scale it is out of, and its coefficient. */
function MarkFields({ k, who }: { k: string; who: string }): ReactNode {
  const { data, update, tf } = useApp();
  const g = data.grades[k] || {};
  return (
    <span className="gfields">
      <NumField value={g.n} label={tf('Note : {d}', { d: who })} placeholder="—" limit={MAX_MARK} zero onCommit={(v) => update((d) => setGrade(d, k, 'n', v))} />
      <span aria-hidden="true">/</span>
      <NumField value={g.max} label={tf('Barème : {d}', { d: who })} placeholder={String(maxOf(g))} limit={MAX_MARK} onCommit={(v) => update((d) => setGrade(d, k, 'max', v))} />
      <span className="gx" aria-hidden="true">coef.</span>
      <NumField value={g.coef} label={tf('Coefficient : {d}', { d: who })} placeholder="1" limit={MAX_COEF} onCommit={(v) => update((d) => setGrade(d, k, 'coef', v))} />
    </span>
  );
}

/** An average, in green when it passes. */
function Avg({ a, nf, label, empty }: { a: Average; nf: Intl.NumberFormat; label: string; empty: string }): ReactNode {
  return (
    <div className={'avgbox' + (isPass(a.value) ? ' pass' : '')} role="status">
      <span>{label}</span>{' '}
      {a.value === null ? <span className="none">{empty}</span> : <><b>{nf.format(a.value)}</b> <span>/ {SCALE}</span></>}
    </div>
  );
}

/** One exam: its mark, and for a DGC exam the bonus when the subject's assignments average passes. */
function ExamRow({ x, nf }: { x: Exam; nf: Intl.NumberFormat }): ReactNode {
  const { model, data, t, tf, fmt } = useApp();
  const sb = model.subjects.find((s) => s.id === x.subject);
  const name = examName({ etype: x.type }, t) + (x.title && x.title !== 'Examen' ? ' · ' + t(x.title) : '');
  const m = examMark(model, data, x);
  return (
    <li className="grow exam">
      <span className="gt">{name}<small> · {fmt.long.format(parse(x.date))}</small>
        {m.bonus && m.value !== null && <span className="bonus"> {tf('+{n} point de bonus (moyenne des devoirs au-dessus de 10) : {v} / 20', { n: BONUS, v: nf.format(m.value) })}</span>}
      </span>
      <MarkFields k={examKey(x.id)} who={name + (sb ? ' · ' + sb.name : '')} />
    </li>
  );
}

/** "Mes notes et ma moyenne": a mark, its scale and its coefficient for each assignment and each exam, and the averages they give. */
export function Grades(): ReactNode {
  const { model, data, fmt, t, tf, update } = useApp();
  const nf = useMemo(() => new Intl.NumberFormat(fmt.locale, { maximumFractionDigits: 2 }), [fmt.locale]);
  if (!model.subjects.length) return null;
  const overall = overallAverage(model, data);
  const stray = model.exams.filter((x) => !x.subject || !model.subjects.some((s) => s.id === x.subject));
  return (
    <section className="group grades" aria-labelledby="gr-t">
      <h2 id="gr-t">{t('Mes notes et ma moyenne')}</h2>
      <p className="hint">{t('Note sur 20 par défaut (tu peux changer le barème), coefficient 1 par défaut. La moyenne d’une matière pondère ses notes par leur coefficient ; la moyenne générale pondère chaque matière par son coefficient.')}</p>
      <p className="hint">{tf('Une moyenne au-dessus de {n} passe au vert. Pour l’examen DGC (pas le DCG) d’une matière, +{b} point de bonus si la moyenne de ses devoirs est au-dessus de {n} ; la note ne dépasse jamais 20.', { n: 10, b: BONUS })}</p>
      <div className="avgs">
        <Avg a={overall} nf={nf} label={t('Moyenne générale des devoirs')} empty={t('Aucune note pour l’instant : saisis tes notes ci-dessous.')} />
        {EXAM_TYPES.map((ty) => <Avg key={ty} a={examTypeAverage(model, data, ty)} nf={nf} label={tf('Moyenne {ty}', { ty })} empty={t('pas de note')} />)}
      </div>
      <div className="ggrid">
        {model.subjects.map((s) => {
          const avg = subjectAverage(model, data, s.id);
          const exams = model.exams.filter((x) => x.subject === s.id).sort((a, b) => (a.date < b.date ? -1 : 1));
          return (
            <article key={s.id} className="dcard gcard">
              <div className="tags"><span className={'chip s' + s.c}>{s.code}</span></div>
              <h3>{s.name}</h3>
              <div className={'avg' + (isPass(avg.value) ? ' pass' : '')} role="status">
                {avg.value === null ? t('Pas encore de note') : <>{t('Moyenne')} <b>{nf.format(avg.value)}</b> / {SCALE} · {tf('{n} note(s)', { n: avg.count })}</>}
              </div>
              <label className="gcoef">{t('Coefficient de la matière')}
                <NumField value={data.coefs[s.id]} label={tf('Coefficient de la matière : {s}', { s: s.name })} placeholder="1" limit={MAX_COEF}
                  onCommit={(v) => update((d) => setSubjectCoef(d, s.id, v))} />
              </label>
              <ul className="glist">
                {model.devoirs.map((dv) => (
                  <li key={dv.id} className="grow">
                    <span className="gt">{t(dv.title)}</span>
                    <MarkFields k={gradeKey(dv.id, s.id)} who={t(dv.title) + ' · ' + s.name} />
                  </li>
                ))}
                {exams.map((x) => <ExamRow key={x.id} x={x} nf={nf} />)}
              </ul>
            </article>
          );
        })}
        {stray.length > 0 && (
          <article className="dcard gcard">
            <h3>{t('Examens sans matière')}</h3>
            <ul className="glist">{stray.map((x) => <ExamRow key={x.id} x={x} nf={nf} />)}</ul>
          </article>
        )}
      </div>
    </section>
  );
}
