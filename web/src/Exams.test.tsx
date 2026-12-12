import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { FakeServer } from './test/fakeServer';
import { mountApp, saved } from './test/render';

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 9, 11, 12, 0, 0)); });
afterEach(() => { vi.useRealTimers(); });
const user = (): ReturnType<typeof userEvent.setup> => userEvent.setup({ advanceTimers: () => {} });

describe('exam dates DCG and DGC for each subject', () => {
  it('every subject offers its DCG and DGC dates; adding one pre-fills the subject and the type', async () => {
    const srv = new FakeServer();
    const { sync } = await mountApp({ server: srv });
    const u = user();
    await u.click(screen.getByRole('tab', { name: 'Devoirs' }));
    // Maths has no exam yet: both are offered
    expect(screen.getByRole('button', { name: 'Ajouter la date de l’examen DCG : Maths' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ajouter la date de l’examen DGC : Maths' })).toBeInTheDocument();

    await u.click(screen.getByRole('button', { name: 'Ajouter la date de l’examen DCG : Maths' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText('Matière')).toHaveValue('m1');
    expect(within(dialog).getByLabelText('Type d’examen')).toHaveValue('DCG');
    const date = within(dialog).getByLabelText('Début');
    await u.clear(date); await u.type(date, '2027-06-10');
    await u.click(within(dialog).getByRole('button', { name: 'Fermer' }));
    await saved(sync);

    // the DCG date shows under Maths; DGC is still to be added; Physics is untouched
    expect(screen.getByRole('button', { name: 'Modifier l’examen DCG : Maths' })).toHaveTextContent('10 juin 2027');
    expect(screen.getByRole('button', { name: 'Ajouter la date de l’examen DGC : Maths' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ajouter la date de l’examen DCG : Physics' })).toBeInTheDocument();

    // it is a normal exam of the planner, labelled with its type and its subject
    const list = screen.getByRole('heading', { name: /Examens écrits/ }).closest('section') as HTMLElement;
    expect(within(list).getByText('Examen DCG')).toBeInTheDocument();
    expect(within(list).getByText(/Ma · Maths|Maths/)).toBeInTheDocument();

    // and it is saved on the server with its subject and type
    const created = srv.data.extra.x[0];
    expect(created).toMatchObject({ subject: 'm1', type: 'DCG' });
    expect(srv.data.edits['x:' + created.id]).toMatchObject({ date: '2027-06-10' });
  });

  it('both exams of the same subject can coexist, and a date can be changed from the recap', async () => {
    const { srv, sync } = await mountApp({ seed: (d) => {
      d.extra.x.push({ id: 'a', title: 'Examen', date: '2027-05-20', subject: 'm2', type: 'DCG' });
      d.extra.x.push({ id: 'b', title: 'Examen', date: '2027-06-18', subject: 'm2', type: 'DGC' });
    } });
    const u = user();
    await u.click(screen.getByRole('tab', { name: 'Devoirs' }));
    expect(screen.getByRole('button', { name: 'Modifier l’examen DCG : Physics' })).toHaveTextContent('20 mai 2027');
    expect(screen.getByRole('button', { name: 'Modifier l’examen DGC : Physics' })).toHaveTextContent('18 juin 2027');
    await u.click(screen.getByRole('button', { name: 'Modifier l’examen DGC : Physics' }));
    const date = within(screen.getByRole('dialog')).getByLabelText('Début');
    await u.clear(date); await u.type(date, '2027-06-25');
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Fermer' }));
    await saved(sync);
    expect(screen.getByRole('button', { name: 'Modifier l’examen DGC : Physics' })).toHaveTextContent('25 juin 2027');
    expect(srv.data.edits['x:b']).toMatchObject({ date: '2027-06-25' });
  });

  it('the exams of a subject follow the subject filter of the planning', async () => {
    await mountApp({ seed: (d) => { d.extra.x.push({ id: 'a', title: 'Examen', date: '2026-10-20', subject: 'm2', type: 'DCG' }); } });
    const u = user();
    expect(screen.getAllByText('Examen DCG').length).toBeGreaterThan(0);
    await u.click(screen.getByRole('button', { name: 'Maths', pressed: false }));
    expect(screen.queryByText('Examen DCG')).toBeNull();
  });
});
