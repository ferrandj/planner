import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { gradeKey, maxOf, overallAverage, parseNum, SCALE, setGrade, setSubjectCoef, subjectAverage, MAX_COEF, MAX_MARK } from '../lib/grades';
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

/** "Mes notes et ma moyenne": a mark, its scale and its coefficient for each assignment of each subject, and the averages they give. */
export function Grades(): ReactNode {
  const { model, data, fmt, t, tf, update } = useApp();
  const nf = useMemo(() => new Intl.NumberFormat(fmt.locale, { maximumFractionDigits: 2 }), [fmt.locale]);
  if (!model.devoirs.length || !model.subjects.length) return null;
  const overall = overallAverage(model, data);
  return (
    <section className="group grades" aria-labelledby="gr-t">
      <h2 id="gr-t">{t('Mes notes et ma moyenne')}</h2>
      <p className="hint">{t('Note sur 20 par défaut (tu peux changer le barème), coefficient 1 par défaut. La moyenne d’une matière pondère ses notes par leur coefficient ; la moyenne générale pondère chaque matière par son coefficient.')}</p>
      <div className="avg-all" role="status">
        {overall.value === null
          ? t('Aucune note pour l’instant : saisis tes notes ci-dessous.')
          : <><span>{t('Moyenne générale')}</span> <b>{nf.format(overall.value)}</b> <span>/ {SCALE}</span></>}
      </div>
      <div className="ggrid">
        {model.subjects.map((s) => {
          const avg = subjectAverage(model, data, s.id);
          return (
            <article key={s.id} className="dcard gcard">
              <div className="tags"><span className={'chip s' + s.c}>{s.code}</span></div>
              <h3>{s.name}</h3>
              <div className="avg" role="status">
                {avg.value === null ? t('Pas encore de note') : <>{t('Moyenne')} <b>{nf.format(avg.value)}</b> / {SCALE} · {tf('{n} note(s)', { n: avg.count })}</>}
              </div>
              <label className="gcoef">{t('Coefficient de la matière')}
                <NumField value={data.coefs[s.id]} label={tf('Coefficient de la matière : {s}', { s: s.name })} placeholder="1" limit={MAX_COEF}
                  onCommit={(v) => update((d) => setSubjectCoef(d, s.id, v))} />
              </label>
              <ul className="glist">
                {model.devoirs.map((dv) => {
                  const k = gradeKey(dv.id, s.id), g = data.grades[k] || {};
                  const who = t(dv.title) + ' · ' + s.name;
                  return (
                    <li key={dv.id} className="grow">
                      <span className="gt">{t(dv.title)}</span>
                      <span className="gfields">
                        <NumField value={g.n} label={tf('Note : {d}', { d: who })} placeholder="—" limit={MAX_MARK} zero onCommit={(v) => update((d) => setGrade(d, k, 'n', v))} />
                        <span aria-hidden="true">/</span>
                        <NumField value={g.max} label={tf('Barème : {d}', { d: who })} placeholder={String(maxOf(g))} limit={MAX_MARK}
                          onCommit={(v) => update((d) => setGrade(d, k, 'max', v))} />
                        <span className="gx" aria-hidden="true">{t('coef.')}</span>
                        <NumField value={g.coef} label={tf('Coefficient : {d}', { d: who })} placeholder="1" limit={MAX_COEF}
                          onCommit={(v) => update((d) => setGrade(d, k, 'coef', v))} />
                      </span>
                    </li>
                  );
                })}
              </ul>
            </article>
          );
        })}
      </div>
    </section>
  );
}
