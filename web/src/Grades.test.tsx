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
    expect(region()).toHaveTextContent('Moyenne générale 13,33 / 20');

    // Physics: 7 out of 10 = 14 / 20; both subjects weigh the same at first
    await u.type(screen.getByLabelText('Note : Assignment 1 · Physics'), '7');
    await u.type(screen.getByLabelText('Barème : Assignment 1 · Physics'), '10');
    expect(region()).toHaveTextContent('Moyenne générale 13,67 / 20');          // (13.33 + 14) / 2

    // Maths counts twice in the overall average: (13.33 x 2 + 14) / 3 = 13.56
    await u.type(screen.getByLabelText('Coefficient de la matière : Maths'), '2');
    expect(region()).toHaveTextContent('Moyenne générale 13,56 / 20');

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
    expect(region()).toHaveTextContent('Moyenne générale 0 / 20');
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
    expect(within(region()).getByText('Moyenne générale').parentElement).toHaveTextContent('16');
  });
});
