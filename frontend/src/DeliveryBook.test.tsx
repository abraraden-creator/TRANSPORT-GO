import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DeliveryBook } from './DeliveryBook';

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});
it('charge le carnet à la demande, filtre, change de page et imprime un bon sans confirmer la livraison', async () => {
  const item = {
    id: 'transport-123',
    pickupAddress: 'Balbala',
    dropoffAddress: 'Port',
    pickupDate: '2026-10-29T07:00:00Z',
    status: 'IN_TRANSIT',
    description: 'Cartons fragiles',
    weightKg: 100,
    volumeM3: 2,
    client: { firstName: 'Ali', lastName: 'Hassan' },
    acceptedQuote: {
      price: '15000',
      currency: 'DJF',
      vehicle: { plateNumber: 'DJ-123' },
      carrier: { companyName: 'Fourgon Test' },
    },
  };
  const fetchMock = vi.fn().mockImplementation(
    async () =>
      new Response(
        JSON.stringify({
          summary: [
            {
              currency: 'DJF',
              agreed: '315000',
              delivered: '300000',
              paid: '15000',
              unpaid: '285000',
              unrecorded: '0',
            },
          ],
          shipments: [item],
          total: 21,
          page: fetchMock.mock.calls.length === 2 ? 2 : 1,
          pages: 2,
        }),
      ),
  );
  const print = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('print', print);
  sessionStorage.setItem('transportgo-token', 'private-token');
  render(<DeliveryBook />);
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le carnet' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Voir le bon de livraison' }));
  expect(screen.getByText('Signature du destinataire')).toBeInTheDocument();
  expect(screen.getByText(/Date et heure de réception/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Imprimer / Enregistrer en PDF' }));
  expect(print).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('complementary', { name: 'Calcul rapide du carnet' })).toHaveTextContent(
    /315\s*000/,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Suivante' }));
  await screen.findByText('21 transport(s) · Page 2 sur 2');
  expect(fetchMock.mock.calls[1][0]).toContain('page=2');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Ali' } });
  fireEvent.change(screen.getByLabelText('Statut du transport'), {
    target: { value: 'DELIVERED' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Rechercher' }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
  expect(fetchMock.mock.calls[2][0]).toContain('search=Ali&status=DELIVERED&page=1');
  expect(fetchMock.mock.calls.every((call) => !call[1].method)).toBe(true);
  expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer private-token');
});

it('affiche le refus d’accès sans présenter un carnet vide', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Unauthorized', { status: 401 })));
  render(<DeliveryBook />);
  fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le carnet' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Accès refusé');
  expect(screen.queryByText(/Aucun transport ne correspond/)).not.toBeInTheDocument();
});

it('change le classement par date pour tout le carnet et revient à la première page', async () => {
  const fetchMock = vi
    .fn()
    .mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            shipments: [],
            total: 0,
            page: 1,
            pages: 1,
            summary: [
              {
                currency: 'DJF',
                agreed: '0',
                delivered: '0',
                paid: '0',
                unpaid: '0',
                unrecorded: '0',
              },
            ],
          }),
        ),
    );
  vi.stubGlobal('fetch', fetchMock);
  render(<DeliveryBook />);
  fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le carnet' }));
  await screen.findByRole('complementary', { name: 'Calcul rapide du carnet' });
  fireEvent.change(screen.getByLabelText('Classer par date de départ prévue'), {
    target: { value: 'asc' },
  });
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  expect(fetchMock.mock.calls[1][0]).toContain('page=1&sort=asc');
  expect(await screen.findByText('Total des transports livrés')).toBeInTheDocument();
});
