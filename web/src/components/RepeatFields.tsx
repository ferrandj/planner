import type { ReactNode } from 'react';
import type { CustomEvt } from '../types';
import { addDays, wdList } from '../lib/dates';
import { fromForm, HORIZON, suggestUntil, toForm, weekdayOf, type RepeatForm } from '../lib/repeat';
import { useApp } from '../state/app';

/** "Repeat": never / every day / every week (on the weekdays you tick) / every month, every N, until a day. Used by the add form and the edit dialog. */
export function RepeatFields({ idp, start, value, onChange }: { idp: string; start: string; value: RepeatForm; onChange: (patch: Partial<RepeatForm>) => void }): ReactNode {
  const { t, fmt } = useApp();
  const names = wdList(fmt.wd), longNames = wdList(fmt.wdLong);
  const days = value.days.length ? value.days : [weekdayOf(start)];
  const toggle = (i: number): void => {
    const next = days.includes(i) ? days.filter((d) => d !== i) : days.concat(i);
    onChange({ days: next.length ? next.sort((a, b) => a - b) : days });          // at least one day stays ticked
  };
  const unit = value.freq === 'day' ? t('jour(s)') : value.freq === 'week' ? t('semaine(s)') : t('mois');
  return (
    <>
      <label htmlFor={idp + '-freq'}>{t('Répéter')}
        <select id={idp + '-freq'} value={value.freq} onChange={(e) => onChange({ freq: e.target.value as RepeatForm['freq'] })}>
          <option value="">{t('Jamais')}</option>
          <option value="day">{t('Tous les jours')}</option>
          <option value="week">{t('Toutes les semaines')}</option>
          <option value="month">{t('Tous les mois')}</option>
        </select>
      </label>
      {value.freq && (
        <>
          <label htmlFor={idp + '-every'}>{t('Intervalle')}
            <span className="inl"><input id={idp + '-every'} type="number" min={1} max={52} value={value.every} onChange={(e) => onChange({ every: Math.min(52, Math.max(1, Math.floor(Number(e.target.value)) || 1)) })} /> {unit}</span>
          </label>
          <label htmlFor={idp + '-until'}>{t('Jusqu’au')}
            <input id={idp + '-until'} type="date" min={start} max={addDays(start, HORIZON)} value={value.until} onChange={(e) => onChange({ until: e.target.value })} />
          </label>
          {value.freq === 'week' && (
            <div className="wide" role="group" aria-label={t('Jours de la semaine')}>
              <span className="lbl">{t('Jours de la semaine')}</span>
              <div className="chips">
                {names.map((n, i) => (
                  <button key={i} type="button" className="fchip" aria-pressed={days.includes(i)} aria-label={longNames[i]} onClick={() => toggle(i)}>{n}</button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}

/** The repetition of a saved personal session: changes apply to every occurrence at once. */
export function PersoRepeat({ c }: { c: CustomEvt }): ReactNode {
  const { evs, update } = useApp();
  const value = toForm(c.repeat);
  const onChange = (patch: Partial<RepeatForm>): void => update((d) => {
    const x = d.custom.find((y) => y.id === c.id);
    if (!x) return;
    const next = { ...toForm(x.repeat), ...patch };
    if (next.freq && !next.until) next.until = suggestUntil(x.date, evs);
    const r = fromForm(next, x.date);
    if (r) x.repeat = r; else { delete x.repeat; delete x.skip; }
  });
  return <RepeatFields idp={'rep-' + c.id} start={c.date} value={value} onChange={onChange} />;
}
