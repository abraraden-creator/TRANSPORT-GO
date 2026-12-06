import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CarrierDashboard } from './CarrierDashboard';
vi.mock('./CarrierReviews', () => ({ CarrierReviews: () => null }));
vi.mock('./ShipmentTracking', () => ({ ShipmentTracking: () => null }));
vi.mock('./VehicleManager', () => ({ VehicleManager: () => null }));
afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});
const quote = (id: string, status: string, pickupDate: string) => ({
  id,
  shipmentId: id,
  status: 'ACCEPTED',
  price: '15000',
  currency: 'DJF',
  message: null,
  vehicle: { plateNumber: 'DJ-TEST' },
  shipment: {
    id,
    status,
    pickupDate,
    pickupAddress: 'Départ ' + id,
    dropoffAddress: 'Port',
    weightKg: 100,
    volumeM3: 2,
    description: 'Cartons',
    quotes: [],
    pickupTimeStart: '09:00',
    pickupTimeEnd: '11:00',
  },
});
it('affiche la journée de Djibouti, les missions à poursuivre et un lien vers les actions sans duplication', async () => {
  const quotes = [
    quote('today', 'ACCEPTED', '2026-10-31T21:00:00.000Z'),
    quote('done', 'DELIVERED', '2026-11-01T10:00:00.000Z'),
    quote('old', 'IN_TRANSIT', '2026-10-30T21:00:00.000Z'),
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          vehicles: [],
          shipments: [],
          quotes,
          isVerified: true,
          day: { date: '2026-11-01', total: 3, quotes },
        }),
      ),
    ),
  );
  sessionStorage.setItem('transportgo-token', 'test');
  render(<CarrierDashboard />);
  const day = await screen.findByRole('region', { name: 'Missions du jour' });
  expect(within(day).getByText('Départ today → Port')).toBeInTheDocument();
  expect(within(day).getByText('À poursuivre — départ prévu à une autre date')).toBeInTheDocument();
  expect(within(day).getAllByText(/09:00–11:00/)).toHaveLength(3);
  expect(
    within(day).queryByRole('button', { name: 'Démarrer le transport' }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Historique (1)' }));
  const link = within(day).getAllByRole('link', { name: 'Voir la mission' })[0];
  expect(link).toHaveAttribute('href', '#carrier-mission-today');
  fireEvent.click(link);
  expect(screen.getByRole('button', { name: 'Tout (3)' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Démarrer le transport' })).toBeInTheDocument();
});
it('distingue une journée sans mission et signale une liste limitée', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          vehicles: [],
          shipments: [],
          quotes: [],
          isVerified: true,
          day: { date: '2026-11-01', total: 101, quotes: [] },
        }),
      ),
    ),
  );
  sessionStorage.setItem('transportgo-token', 'test');
  render(<CarrierDashboard />);
  const day = await screen.findByRole('region', { name: 'Missions du jour' });
  expect(
    within(day).getByText('Aucune mission du jour parmi les missions affichées.'),
  ).toBeInTheDocument();
  expect(
    within(day).getByText(/Les compteurs portent sur les missions affichées/),
  ).toBeInTheDocument();
});
