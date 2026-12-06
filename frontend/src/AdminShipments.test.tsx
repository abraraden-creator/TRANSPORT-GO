import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AdminShipments } from './AdminShipments';
afterEach(() => vi.unstubAllGlobals());
const empty = { shipments: [], total: 0, pageSize: 20 };
const response = (body: unknown, ok = true) => ({ ok, json: async () => body });
it('charge uniquement à l’ouverture, filtre et recommence à la première page', async () => {
  const fetch = vi.fn().mockResolvedValue(response({ ...empty, total: 21 }));
  vi.stubGlobal('fetch', fetch);
  render(<AdminShipments />);
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Consulter les transports'));
  await screen.findByText('21 transport(s)');
  fireEvent.click(screen.getByText('Page suivante'));
  await waitFor(() => expect(fetch.mock.calls.at(-1)?.[0]).toContain('page=2'));
  await screen.findByText('21 transport(s)');
  fireEvent.change(screen.getByLabelText('Statut du transport'), {
    target: { value: 'IN_TRANSIT' },
  });
  await waitFor(() =>
    expect(fetch.mock.calls.at(-1)?.[0]).toBe('/api/admin/shipments?status=IN_TRANSIT&page=1'),
  );
});
it('affiche une erreur puis permet de réessayer', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(response({ error: { message: 'Accès refusé' } }, false))
    .mockResolvedValue(response(empty));
  vi.stubGlobal('fetch', fetch);
  render(<AdminShipments />);
  fireEvent.click(screen.getByText('Consulter les transports'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Accès refusé');
  fireEvent.click(screen.getByText('Actualiser les transports'));
  await screen.findByText('Aucun transport dans cette liste.');
});
