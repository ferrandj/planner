import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { FakeServer } from './test/fakeServer';
import { mountApp, saved } from './test/render';

// Sunday 11 Oct 2026, 12:00
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 9, 11, 12, 0, 0)); });
afterEach(() => { vi.useRealTimers(); });
const user = (): ReturnType<typeof userEvent.setup> => userEvent.setup({ advanceTimers: () => {} });

describe('revision, course learning and exercises, repeated', () => {
  it('adds a repeating revision on chosen weekdays; each occurrence is ticked and removed on its own', async () => {
    const srv = new FakeServer();
    const { sync } = await mountApp({ server: srv });
    const u = user();
    await u.click(screen.getByRole('button', { name: '+ Ajouter une séance' }));
    await u.selectOptions(screen.getByLabelText('Type'), 'revision');
    expect(screen.getByLabelText('Titre')).not.toBeRequired();                   // the type gives it a name
    await u.selectOptions(screen.getByLabelText('Matière'), 'm1');
    await u.selectOptions(screen.getByLabelText('Répéter'), 'week');
    // today is a Sunday: its weekday is ticked by default; add Monday and Wednesday
    expect(screen.getByRole('button', { name: 'dimanche' })).toHaveAttribute('aria-pressed', 'true');
    await u.click(screen.getByRole('button', { name: 'lundi' }));
    await u.click(screen.getByRole('button', { name: 'mercredi' }));
    const until = screen.getByLabelText('Jusqu’au') as HTMLInputElement;
    await u.clear(until); await u.type(until, '2026-10-26');
    await u.click(screen.getByRole('button', { name: 'Ajouter au planning' }));
    await saved(sync);

    expect(srv.data.custom).toHaveLength(1);
    expect(srv.data.custom[0]).toMatchObject({ title: 'Révision', subject: 'm1', work: 'revision', date: '2026-10-11', repeat: { freq: 'week', every: 1, days: [0, 2, 6], until: '2026-10-26' } });

    // Sun 11, Mon 12, Wed 14, Sun 18, Mon 19, Wed 21, Sun 25, Mon 26 = 8 occurrences
    const lines = screen.getAllByRole('listitem').filter((li) => within(li).queryByText('Révision', { selector: '.tt' }));
    expect(lines).toHaveLength(8);
    expect(within(lines[0]).getByText(/Révision/, { selector: '.chip' })).toBeInTheDocument();

    // tick the second occurrence only
    await u.click(within(lines[1]).getByRole('checkbox'));
    await saved(sync);
    expect(Object.keys(srv.data.done)).toEqual(['c' + srv.data.custom[0].id.slice(1) + '@2026-10-12']);

    // delete the third occurrence only: the series stays, with that day skipped
    await u.click(within(lines[2]).getByRole('button', { name: 'Supprimer cette occurrence' }));
    await saved(sync);
    expect(srv.data.custom).toHaveLength(1);
    expect(srv.data.custom[0].skip).toEqual(['2026-10-14']);
    // the ticked one has left the "to do" list, and so has the deleted one: 8 - 2 = 6 remain
    expect(screen.getAllByRole('listitem').filter((li) => within(li).queryByText('Révision', { selector: '.tt' }))).toHaveLength(6);
  });

  it('a plain session still works as before (no repetition, no type)', async () => {
    const srv = new FakeServer();
    const { sync } = await mountApp({ server: srv });
    const u = user();
    await u.click(screen.getByRole('button', { name: '+ Ajouter une séance' }));
    await u.type(screen.getByLabelText('Titre'), 'Lire');
    await u.click(screen.getByRole('button', { name: 'Ajouter au planning' }));
    await saved(sync);
    expect(srv.data.custom).toHaveLength(1);
    expect(srv.data.custom[0].repeat).toBeUndefined();
    expect(srv.data.custom[0].work).toBeUndefined();
  });

  it('the three kinds of work are offered', async () => {
    await mountApp();
    const u = user();
    await u.click(screen.getByRole('button', { name: '+ Ajouter une séance' }));
    const options = within(screen.getByLabelText('Type')).getAllByRole('option').map((o) => o.textContent);
    expect(options).toEqual(['Séance perso', '🔁 Révision', '📖 Apprentissage du cours', '✏️ Exercices']);
  });
});
