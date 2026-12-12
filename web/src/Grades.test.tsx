import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { FakeServer } from './test/fakeServer';
import { mountApp, saved } from './test/render';

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 9, 11, 12, 0, 0)); });
afterEach(() => { vi.useRealTimers(); });
const user = (): ReturnType<typeof userEvent.setup> => userEvent.setup({ advanceTimers: () => {} });
const region = (): HTMLElement => screen.getByRole('region', { name: 'Mes notes et ma moyenne' });

describe('marks and averages', () => {
  it('type marks, scales and coefficients: the averages follow, and everything is kept on the server', async () => {
    const srv = new FakeServer();
    const { sync } = await mountApp({ server: srv });
    const u = user();
    await u.click(screen.getByRole('tab', { name: 'Devoirs' }));
    expect(region()).toHaveTextContent('Aucune note pour l’instant');

    // Maths: 14,5 with coefficient 2, and 11 with coefficient 1  ->  (14.5 x 2 + 11) / 3 = 13.33
    await u.type(screen.getByLabelText('Note : Assignment 1 · Maths'), '14,5');
    await u.type(screen.getByLabelText('Coefficient : Assignment 1 · Maths'), '2');
    await u.type(screen.getByLabelText('Note : Assignment 2 · Maths'), '11');
    expect(region()).toHaveTextContent('Moyenne 13,33 / 20 · 2 note(s)');
    expect(region()).toHaveTextContent('Moyenne générale des devoirs 13,33 / 20');

    // Physics: 7 out of 10 = 14 / 20; both subjects weigh the same at first
    await u.type(screen.getByLabelText('Note : Assignment 1 · Physics'), '7');
    await u.type(screen.getByLabelText('Barème : Assignment 1 · Physics'), '10');
    expect(region()).toHaveTextContent('Moyenne générale des devoirs 13,67 / 20');          // (13.33 + 14) / 2

    // Maths counts twice in the overall average: (13.33 x 2 + 14) / 3 = 13.56
    await u.type(screen.getByLabelText('Coefficient de la matière : Maths'), '2');
    expect(region()).toHaveTextContent('Moyenne générale des devoirs 13,56 / 20');

    await saved(sync);
    expect(srv.data.grades).toEqual({
      'd1:m1': { n: 14.5, coef: 2 }, 'd2:m1': { n: 11 }, 'd1:m2': { n: 7, max: 10 }
    });
    expect(srv.data.coefs).toEqual({ m1: 2 });

    // emptying a field removes the mark
    await u.clear(screen.getByLabelText('Note : Assignment 2 · Maths'));
    expect(region()).toHaveTextContent('Moyenne 14,5 / 20 · 1 note(s)');
    await saved(sync);
    expect(srv.data.grades['d2:m1']).toBeUndefined();
  });

  it('refuses what is not a number (it is flagged and not saved), and 0 is a valid mark', async () => {
    const srv = new FakeServer();
    const { sync } = await mountApp({ server: srv });
    const u = user();
    await u.click(screen.getByRole('tab', { name: 'Devoirs' }));
    const note = screen.getByLabelText('Note : Assignment 1 · Maths');
    await u.type(note, 'abc');
    expect(note).toHaveAttribute('aria-invalid', 'true');
    expect(region()).toHaveTextContent('Aucune note pour l’instant');
    await u.clear(note);
    await u.type(note, '0');
    expect(region()).toHaveTextContent('Moyenne générale des devoirs 0 / 20');
    const coef = screen.getByLabelText('Coefficient : Assignment 1 · Maths');
    await u.type(coef, '0');                                                     // a coefficient of 0 makes no sense
    expect(coef).toHaveAttribute('aria-invalid', 'true');
    await saved(sync);
    expect(srv.data.grades).toEqual({ 'd1:m1': { n: 0 } });
  });

  it('shows the saved marks after a reload of the app', async () => {
    await mountApp({ seed: (d) => { d.grades['d1:m1'] = { n: 16, coef: 2 }; d.coefs.m1 = 3; } });
    const u = user();
    await u.click(screen.getByRole('tab', { name: 'Devoirs' }));
    expect(screen.getByLabelText('Note : Assignment 1 · Maths')).toHaveValue('16');
    expect(screen.getByLabelText('Coefficient : Assignment 1 · Maths')).toHaveValue('2');
    expect(screen.getByLabelText('Coefficient de la matière : Maths')).toHaveValue('3');
    expect(within(region()).getByText('Moyenne générale des devoirs').parentElement).toHaveTextContent('16');
  });

  it('exam marks: a DGC exam gets +1 when the subject assignments average passes (not a DCG exam), and averages of 10 or more turn green', async () => {
    const srv = new FakeServer();
    const { sync } = await mountApp({ server: srv, seed: (d) => {
      d.extra.x.push({ id: 'c1', title: 'Examen', date: '2027-06-01', subject: 'm1', type: 'DCG' });
      d.extra.x.push({ id: 'g1', title: 'Examen', date: '2027-06-10', subject: 'm1', type: 'DGC' });
    } });
    const u = user();
    await u.click(screen.getByRole('tab', { name: 'Devoirs' }));
    const avgBox = (label: string): HTMLElement => screen.getByText(label).closest('.avgbox') as HTMLElement;
    const mathsAvg = (): HTMLElement => (screen.getByRole('heading', { name: 'Maths' }).closest('article') as HTMLElement).querySelector('.avg') as HTMLElement;

    await u.type(screen.getByLabelText('Note : Examen DCG · Maths'), '14');
    await u.type(screen.getByLabelText('Note : Examen DGC · Maths'), '14');
    // no assignment mark yet: no bonus, both exam averages are 14 and green
    expect(region()).toHaveTextContent('Moyenne DCG 14 / 20');
    expect(region()).toHaveTextContent('Moyenne DGC 14 / 20');
    expect(region()).not.toHaveTextContent('(moyenne des devoirs d’au moins 10) :');
    expect(avgBox('Moyenne DCG')).toHaveClass('pass');

    // Maths assignments average 12 (> 10): the DGC exam gets +1, the DCG one does not
    await u.type(screen.getByLabelText('Note : Assignment 1 · Maths'), '12');
    expect(mathsAvg()).toHaveClass('pass');
    expect(region()).toHaveTextContent('Moyenne DGC 15 / 20');
    expect(region()).toHaveTextContent('Moyenne DCG 14 / 20');
    expect(region()).toHaveTextContent('+1 point de bonus (moyenne des devoirs d’au moins 10) : 15 / 20');

    // exactly 10 counts: still green, and the bonus is still given
    const dev = screen.getByLabelText('Note : Assignment 1 · Maths');
    await u.clear(dev); await u.type(dev, '10');
    expect(mathsAvg()).toHaveClass('pass');
    expect(region()).toHaveTextContent('Moyenne DGC 15 / 20');
    expect(region()).toHaveTextContent('+1 point de bonus (moyenne des devoirs d’au moins 10) : 15 / 20');

    // just below 10: no green for the subject and no bonus
    await u.clear(dev); await u.type(dev, '9,5');
    expect(mathsAvg()).not.toHaveClass('pass');
    expect(region()).toHaveTextContent('Moyenne DGC 14 / 20');
    expect(region()).not.toHaveTextContent('(moyenne des devoirs d’au moins 10) :');

    // an average below 10 is not green
    await u.clear(screen.getByLabelText('Note : Examen DCG · Maths')); await u.type(screen.getByLabelText('Note : Examen DCG · Maths'), '9');
    expect(avgBox('Moyenne DCG')).not.toHaveClass('pass');

    await saved(sync);
    expect(srv.data.grades['exam:c1']).toEqual({ n: 9 });
    expect(srv.data.grades['exam:g1']).toEqual({ n: 14 });
    expect(srv.data.grades['d1:m1']).toEqual({ n: 9.5 });
  });

  it('an exam without a subject is listed apart and can be marked', async () => {
    const srv = new FakeServer();
    const { sync } = await mountApp({ server: srv, seed: (d) => { d.extra.x.push({ id: 'u1', title: 'Examen blanc', date: '2027-03-01' }); } });
    const u = user();
    await u.click(screen.getByRole('tab', { name: 'Devoirs' }));
    expect(region()).toHaveTextContent('Examens sans matière');
    await u.type(screen.getByLabelText('Note : Examen · Examen blanc'), '13');
    await saved(sync);
    expect(srv.data.grades['exam:u1']).toEqual({ n: 13 });
  });
});
