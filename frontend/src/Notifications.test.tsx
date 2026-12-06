import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Notifications } from './Notifications';
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const item = {
  id: 'one',
  title: 'Transport démarré',
  message: 'Djibouti → Ali Sabieh',
  createdAt: '2026-10-19T18:00:00Z',
  readAt: null as string | null,
};
const result = (notifications = [item], unreadCount = 1) =>
  new Response(JSON.stringify({ notifications, unreadCount }));
it('affiche le compteur et permet de lire une notification sans fermer la liste', async () => {
  let read = false;
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (options?.method === 'PATCH') {
      read = true;
      return new Response('{}');
    }
    return read ? result([{ ...item, readAt: '2026-10-19T19:00:00Z' }], 0) : result();
  });
  vi.stubGlobal('fetch', fetcher);
  render(<Notifications />);
  await screen.findByText('1 non lues');
  fireEvent.click(screen.getByRole('button', { name: /Notifications/ }));
  await screen.findByText(item.message);
  fireEvent.click(screen.getByRole('button', { name: 'Marquer comme lu' }));
  await waitFor(() => expect(screen.queryByText('1 non lues')).toBeNull());
  expect(screen.getByText(item.title)).toBeTruthy();
  expect(fetcher.mock.calls.some(([url]) => url === '/api/notifications/one/read')).toBe(true);
});
it('conserve les notifications non lues si la sauvegarde échoue et permet de réessayer', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) =>
      options?.method ? new Response('{}', { status: 503 }) : result(),
    ),
  );
  render(<Notifications />);
  await screen.findByText('1 non lues');
  fireEvent.click(screen.getByRole('button', { name: /Notifications/ }));
  await screen.findByText(item.message);
  fireEvent.click(screen.getByRole('button', { name: 'Tout marquer comme lu' }));
  await screen.findByRole('alert');
  expect(screen.getByText('1 non lues')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Tout marquer comme lu' })).not.toBeDisabled();
});
it('actualise automatiquement et arrête les requêtes après déconnexion', async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn(async () => result([], 0));
  vi.stubGlobal('fetch', fetcher);
  const view = render(<Notifications />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(15000);
  });
  expect(fetcher).toHaveBeenCalledTimes(2);
  view.unmount();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(30000);
  });
  expect(fetcher).toHaveBeenCalledTimes(2);
});
it('explique une liste vide', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => result([], 0)),
  );
  render(<Notifications />);
  fireEvent.click(screen.getByRole('button', { name: /Notifications/ }));
  expect(await screen.findByText('Vous n’avez pas encore de notifications.')).toBeTruthy();
});
