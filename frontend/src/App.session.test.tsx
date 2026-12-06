import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from './App';
vi.mock('./ClientDashboard', () => ({ ClientDashboard: () => <p>Tableau client restauré</p> }));
vi.mock('./CarrierDashboard', () => ({
  CarrierDashboard: () => <p>Tableau transporteur restauré</p>,
}));
vi.mock('./AdminDashboard', () => ({
  AdminDashboard: () => <p>Tableau administrateur restauré</p>,
}));
vi.mock('./Notifications', () => ({ Notifications: () => null }));
afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});
it('reprend le rôle contrôlé par le serveur après actualisation', async () => {
  sessionStorage.setItem('transportgo-token', 'session');
  const fetch = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify({ user: { role: 'CARRIER' } })));
  vi.stubGlobal('fetch', fetch);
  render(<App />);
  expect(await screen.findByText('Tableau transporteur restauré')).toBeInTheDocument();
  expect(fetch.mock.calls[0][0]).toBe('/api/auth/me');
  expect(fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer session');
});
it('efface une session refusée sans afficher un espace connecté', async () => {
  sessionStorage.setItem('transportgo-token', 'expired');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 401 })));
  render(<App />);
  expect(
    await screen.findByRole('heading', { name: 'Connexion à Transport Go' }),
  ).toBeInTheDocument();
  expect(sessionStorage.getItem('transportgo-token')).toBeNull();
});
it('conserve la session pendant une panne et permet de réessayer', async () => {
  sessionStorage.setItem('transportgo-token', 'session');
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ user: { role: 'CLIENT' } }))),
  );
  render(<App />);
  await screen.findByRole('alert');
  expect(sessionStorage.getItem('transportgo-token')).toBe('session');
  fireEvent.click(screen.getByRole('button', { name: 'Réessayer la connexion' }));
  expect(await screen.findByText('Tableau client restauré')).toBeInTheDocument();
});
it('ne rétablit pas la connexion après une déconnexion pendant le chargement', async () => {
  sessionStorage.setItem('transportgo-token', 'session');
  let finish: (response: Response) => void = () => {};
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    ),
  );
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Se déconnecter' }));
  finish(new Response(JSON.stringify({ user: { role: 'ADMIN' } })));
  expect(
    await screen.findByRole('heading', { name: 'Connexion à Transport Go' }),
  ).toBeInTheDocument();
  expect(screen.queryByText('Tableau administrateur restauré')).not.toBeInTheDocument();
});
