import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import type { CustomEvt, Evt } from '../types';
import { pad, parse, wdList } from '../lib/dates';
import { byDate, eventsOn, inScope, isDone, isLate, subjectOf, visible } from '../lib/model';
import { addSession } from '../lib/items';
import { examName, K } from '../lib/labels';
import { allChoices, suggestFor, type Suggestion } from '../lib/rhythm';
import { useApp } from '../state/app';
import { fromForm, isWork, noRepeat, suggestUntil, WORKS, WORK_ICON, WORK_LABEL, type RepeatForm } from '../lib/repeat';
import { Row } from './Row';
import { RepeatFields } from './RepeatFields';
import { Seg } from './common';

export function SubjectChips(): ReactNode {
  const { model, ui, setUi, t } = useApp();
  return (
    <div className="chips">
      <button className="fchip" aria-pressed={ui.filter === 'all'} onClick={() => setUi({ filter: 'all' })}>{t('Toutes les matières')}</button>
      {model.subjects.map((s) => (
        <button key={s.id} className={`fchip s${s.c}`} style={{ ['--c' as string]: `var(--s${s.c})` } as CSSProperties}
          aria-pressed={ui.filter === s.id} onClick={() => setUi({ filter: s.id })}>{s.short}</button>
      ))}
    </div>
  );
}

const FOLD_KEY = 'planner.folded';
/** Which sections of the list are folded: kept on this device (a convenience, never part of the data). */
function useFolded(): [Record<string, boolean>, (k: string) => void] {
  const [folded, setFolded] = useState<Record<string, boolean>>(() => {
    try { const v = JSON.parse(localStorage.getItem(FOLD_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
  });
  const toggle = (k: string): void => setFolded((f) => {
    const n = { ...f, [k]: !f[k] };
    if (!n[k]) delete n[k];
    try { localStorage.setItem(FOLD_KEY, JSON.stringify(n)); } catch { /* private window: it still folds, it is just not remembered */ }
    return n;
  });
  return [folded, toggle];
}

/** A heading that folds and unfolds what follows it. */
function Fold({ id, open, onToggle, level, children }: { id: string; open: boolean; onToggle: () => void; level: 2 | 3; children: ReactNode }): ReactNode {
  const H = level === 2 ? 'h2' : 'h3';
  return (
    <H className="foldh">
      <button type="button" className="fold" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <span className="car" aria-hidden="true">▾</span><span className="ft">{children}</span>
      </button>
    </H>
  );
}

function ListView({ evs }: { evs: Evt[] }): ReactNode {
  const { ui, data, today, t, tf, fmt } = useApp();
  const [folded, toggle] = useFolded();
  const late: Evt[] = [], byMonth: Record<string, Evt[]> = {}, order: string[] = [];
  evs.forEach((e) => {
    if (ui.scope === 'todo' && isLate(e, today, data)) { late.push(e); return; }
    const k = e.date.slice(0, 7);
    if (!byMonth[k]) { byMonth[k] = []; order.push(k); }
    byMonth[k].push(e);
  });
  if (!late.length && !order.length) return <div className="empty">{t('Rien à afficher avec ces filtres.')}</div>;
  late.sort(byDate);                                              // oldest first, with the day, the month and the time
  order.sort();
  order.forEach((k) => byMonth[k].sort(byDate));
  const todo = ui.scope === 'todo';
  const nUpcoming = order.reduce((n, k) => n + byMonth[k].length, 0);
  const months = (
    order.map((k) => (
      <div key={k} className="month">
        <Fold id={'m-' + k} level={3} open={!folded['m:' + k]} onToggle={() => toggle('m:' + k)}>
          <span>{fmt.month.format(parse(k + '-01'))}</span> <span className="cnt">{byMonth[k].length}</span>
        </Fold>
        <ul className="list" id={'m-' + k} hidden={!!folded['m:' + k]}>{byMonth[k].map((e) => <Row key={e.id} e={e} />)}</ul>
      </div>
    ))
  );
  return (
    <>
      {late.length > 0 && (
        <section className="group late">
          <Fold id="g-late" level={2} open={!folded.late} onToggle={() => toggle('late')}>
            {t('À rattraper')} <span className="cnt">{tf('{n} en attente', { n: late.length })}</span>
          </Fold>
          <ul className="list" id="g-late" hidden={!!folded.late}>{late.map((e) => <Row key={e.id} e={e} />)}</ul>
        </section>
      )}
      {todo ? (
        order.length > 0 && (
          <section className="group next">
            <Fold id="g-next" level={2} open={!folded.next} onToggle={() => toggle('next')}>
              {t('À suivre')} <span className="cnt">{tf('{n} à venir', { n: nUpcoming })}</span>
            </Fold>
            <div id="g-next" hidden={!!folded.next}>{months}</div>
          </section>
        )
      ) : <section className="group">{months}</section>}
    </>
  );
}

function cellLine(e: Evt, ctx: ReturnType<typeof useApp>): ReactNode {
  const { t, model, data } = ctx;
  if (e.kind === 'exam') return <span key={e.id} className="cl cx">{examName(e, t) + (subjectOf(model, e.subject) ? ' · ' + (subjectOf(model, e.subject) as { ab: string }).ab : '')}</span>;
  if (e.kind === 'dispo') return <span key={e.id} className="cl cx">{t('Sujet : ') + t(e.title || '')}</span>;
  const s2 = subjectOf(model, e.subject);
  const lab = e.kind === 'live' ? t('Live du soir') : e.kind === 'webconf' ? t('Webconf') + (e.tag ? ' · ' + t(e.tag) : '') : e.title;
  return <span key={e.id} className={'cl' + (s2 ? ' s' + s2.c : '') + (isDone(e, data) ? ' dn' : '') + (e.planOf ? ' pl' : '')}>{(e.planOf ? '↻ ' : '') + (s2 ? s2.ab + ' · ' : '') + lab}</span>;
}

/** What is planned on the clicked day, in a popup. */
function DayDialog({ day, evs }: { day: string; evs: Evt[] }): ReactNode {
  const { ui, setUi, fmt, t, tf, model, data, update, today } = useApp();
  const plannable = !!data.prefs.auto && !!data.prefs.autoManual && day >= today;
  const quick = suggestFor(model, data, day), others = allChoices(model, data);
  const add = (c: Suggestion): void => update((d) => { addSession(d, c.subject, c.kind, day, c.time); });
  const chip = (c: Suggestion, key: string): ReactNode => {
    const s = subjectOf(model, c.subject);
    if (!s) return null;
    return (
      <button key={key} type="button" className={'fchip s' + s.c} style={{ ['--c' as string]: `var(--s${s.c})` } as CSSProperties}
        aria-label={tf('Ajouter : {s}, {k}, {h}', { s: s.name, k: K(c.kind, t), h: c.time })} onClick={() => add(c)}>
        ＋ {s.ab} · {K(c.kind, t)} <small>{c.time}</small>
      </button>
    );
  };
  const nested = useRef(false);
  nested.current = !!(ui.editing || ui.menu || ui.noteFor);   // a dialog opened from here handles Escape itself
  const close = (): void => setUi({ sel: null });
  useEffect(() => {
    const on = (e: KeyboardEvent): void => { if (e.key === 'Escape' && !nested.current) setUi({ sel: null }); };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, [setUi]);
  useEffect(() => { document.getElementById('day-close')?.focus(); }, []);
  return (
    <div className="ov" role="dialog" aria-modal="true" aria-labelledby="day-t" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="modal wide">
        <div className="mtop acc"><div className="eyebrow">{t('Au programme')}</div><div className="big sm" id="day-t" style={{ textTransform: 'capitalize' }}>{fmt.long.format(parse(day))}</div></div>
        <div className="mbody daybody">
          {evs.length ? <ul className="list">{evs.map((e) => <Row key={e.id} e={e} />)}</ul> : <div className="empty">{t('Rien de prévu ce jour-là.')}</div>}
          <section className="quickadd" aria-label={t('Ajouter une séance ce jour-là')}>
            <div className="lbl">{t('Ajouter une séance ce jour-là')}</div>
            {quick.length > 0 ? <div className="chips">{quick.map((c) => chip(c, c.subject + c.kind))}</div> : <p className="hint">{t("Aucune séance habituelle ce jour-là : choisis une matière ci-dessous.")}</p>}
            <details>
              <summary>{t('Autre matière ou autre type')}</summary>
              <div className="chips">{others.map((c) => chip(c, 'o' + c.subject + c.kind))}</div>
            </details>
          </section>
          {plannable && <button type="button" className="btn ghost" onClick={() => setUi({ sel: null, planDay: day })}>📅 {t('Planifier les rattrapages de ce jour')}</button>}
          <div className="opt"><span className="spacer" /><button type="button" className="btn" id="day-close" onClick={close}>{t('Fermer')}</button></div>
        </div>
      </div>
    </div>
  );
}

function MonthView({ evs }: { evs: Evt[] }): ReactNode {
  const ctx = useApp();
  const { ui, setUi, model, today, t, tf, fmt } = ctx;
  const [y, m] = ui.month.split('-').map(Number);
  const first = new Date(y, m - 1, 1), off = (first.getDay() + 6) % 7, n = new Date(y, m, 0).getDate();
  const shift = (delta: number): void => {
    const d = new Date(y, m - 1 + delta, 1);
    setUi({ month: d.getFullYear() + '-' + pad(d.getMonth() + 1), sel: null });
  };
  const cells: ReactNode[] = [];
  for (let i = 0; i < off; i++) cells.push(<div key={'o' + i} className="cell out" />);
  for (let d = 1; d <= n; d++) {
    const day = `${y}-${pad(m)}-${pad(d)}`, es = eventsOn(evs, day);
    const dv = es.filter((e) => e.kind === 'devoir'), oth = es.filter((e) => e.kind !== 'devoir');
    cells.push(
      <button key={day} type="button" className={'cell' + (day === today ? ' today' : '') + (day === ui.sel ? ' sel' : '') + (dv.length ? ' hasdv' : '')}
        aria-label={tf('{d}, {n} élément(s)', { d: fmt.long.format(parse(day)), n: es.length })}
        onClick={() => setUi({ sel: ui.sel === day ? null : day })}>
        <span className="cd">{d}</span>
        {dv.map((e) => <span key={e.id} className="dvtag"><span className="dvs">{t(e.devoir?.ab || '')}</span><span className="dvl">{t(e.title || '')}</span></span>)}
        <span className="dots">
          {es.slice(0, 6).map((e) => {
            if (e.kind === 'devoir') return <span key={e.id} className="dot sq" />;
            if (e.kind === 'exam') return <span key={e.id} className="dot ex" />;
            const s = subjectOf(model, e.subject);
            return <span key={e.id} className="dot" style={{ ['--c' as string]: s ? `var(--s${s.c})` : 'var(--muted)', ...(e.kind === 'dispo' ? { opacity: 0.45 } : {}) } as CSSProperties} />;
          })}
        </span>
        <span className="clines">{oth.slice(0, 3).map((e) => cellLine(e, ctx))}{oth.length > 3 && <span className="cl cx">+{oth.length - 3}</span>}</span>
      </button>
    );
  }
  const selEvs = ui.sel ? eventsOn(evs, ui.sel) : [];
  return (
    <>
      <div className="mhead">
        <button className="btn ghost" aria-label={t('Mois précédent')} onClick={() => shift(-1)}>←</button>
        <h2>{fmt.month.format(first)}</h2>
        <button className="btn ghost" aria-label={t('Mois suivant')} onClick={() => shift(1)}>→</button>
      </div>
      <div className="cal">
        {wdList(fmt.wdNarrow).map((x, i) => <div key={i} className="wh">{x}</div>)}
        {cells}
      </div>
      <div className="legend">
        {model.subjects.map((s) => <span key={s.id}><i className="dot" style={{ ['--c' as string]: `var(--s${s.c})` } as CSSProperties} />{s.short}</span>)}
        <span><i className="dot sq" />{t('Devoir')}</span><span><i className="dot ex" />{t('Examen')}</span>
      </div>
      {ui.sel && <DayDialog day={ui.sel} evs={selEvs} />}
    </>
  );
}

function AddForm(): ReactNode {
  const { ui, setUi, model, evs, update, today, t } = useApp();
  const f = ui.form;
  const set = (k: 'title' | 'subject' | 'date' | 'time' | 'tend' | 'work', v: string): void => setUi((u) => ({ form: { ...u.form, [k]: v } }));
  const start = f.date || today;
  const work = isWork(f.work) ? f.work : null;
  // choosing how often it repeats proposes a last day (the end of the planner, or eight weeks); it stays free to change afterwards
  const setRepeat = (patch: Partial<RepeatForm>): void => setUi((u) => ({
    form: { ...u.form, repeat: { ...u.form.repeat, ...patch, ...(patch.freq && !u.form.repeat.until ? { until: suggestUntil(u.form.date || today, evs) } : {}) } }
  }));
  const submit = (ev: FormEvent): void => {
    ev.preventDefault();
    const title = f.title.trim() || (work ? t(WORK_LABEL[work]) : '');
    if (!title) return;
    update((d) => {
      const c: CustomEvt = { id: 'c' + Date.now(), title, subject: f.subject || '', date: start, time: f.time || '', tend: f.tend || '' };
      if (work) c.work = work;
      const r = fromForm(f.repeat, start, evs);
      if (r) c.repeat = r;
      d.custom.push(c);
    });
    setUi({ form: { title: '', subject: '', date: '', time: '', tend: '', work: '', repeat: { ...noRepeat } }, formOpen: false });
  };
  return (
    <form className="form" id="addform" onSubmit={submit}>
      <label htmlFor="f-work">{t('Type')}
        <select id="f-work" name="work" value={f.work} onChange={(e) => set('work', e.target.value)}>
          <option value="">{t('Séance perso')}</option>
          {WORKS.map((w) => <option key={w} value={w}>{WORK_ICON[w] + ' ' + t(WORK_LABEL[w])}</option>)}
        </select>
      </label>
      <label className="wide" htmlFor="f-title">{t('Titre')}<input id="f-title" name="title" required={!work} maxLength={80} placeholder={work ? t(WORK_LABEL[work]) : t('Ex. Relire le chapitre 3')} value={f.title} onChange={(e) => set('title', e.target.value)} /></label>
      <label htmlFor="f-subject">{t('Matière')}
        <select id="f-subject" name="subject" value={f.subject} onChange={(e) => set('subject', e.target.value)}>
          <option value="">{t('Aucune')}</option>
          {model.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <label htmlFor="f-date">{t('Date')}<input id="f-date" name="date" type="date" required value={start} onChange={(e) => set('date', e.target.value)} /></label>
      <label htmlFor="f-time">{t('Début (facultatif)')}<input id="f-time" name="time" type="time" value={f.time} onChange={(e) => set('time', e.target.value)} /></label>
      <label htmlFor="f-tend">{t('Fin (facultatif)')}<input id="f-tend" name="tend" type="time" value={f.tend} onChange={(e) => set('tend', e.target.value)} /></label>
      <RepeatFields idp="f-rep" start={start} value={f.repeat} onChange={setRepeat} />
      <button className="btn" type="submit">{t('Ajouter au planning')}</button>
    </form>
  );
}

export function PlanningTab(): ReactNode {
  const { evs: all, ui, setUi, model, data, today, t } = useApp();
  const evs = all.filter((e) => visible(e, ui.filter));
  return (
    <>
      <div className="controls">
        <Seg className="only-narrow" label={t('Vue')} value={ui.view} options={[['list', t('Liste')], ['month', t('Mois')]]}
          onChange={(v) => setUi({ view: v, month: ui.month || today.slice(0, 7) })} />
        <span className="spacer" />
        <button className="btn" onClick={() => setUi({ formOpen: !ui.formOpen })}>{ui.formOpen ? t('Fermer') : t('+ Ajouter une séance')}</button>
      </div>
      <SubjectChips />
      {ui.formOpen && <AddForm />}
      <div className="split">
        <div className={'pane pane-month' + (ui.view === 'month' ? '' : ' hide-narrow')}><MonthView evs={evs} /></div>
        <div className={'pane pane-list' + (ui.view === 'list' ? '' : ' hide-narrow')}>
          <Seg label={t('Affichage')} value={ui.scope} options={[['todo', t('À faire')], ['all', t('Tout')]]} onChange={(v) => setUi({ scope: v })} />
          <ListView evs={evs.filter((e) => inScope(e, ui.scope, today, model, data))} />
        </div>
      </div>
    </>
  );
}
