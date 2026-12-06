import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CarrierDashboard } from './CarrierDashboard';

vi.mock('./CarrierReviews', () => ({ CarrierReviews: () => null }));
vi.mock('./ShipmentTracking', () => ({ ShipmentTracking: () => null }));
vi.mock('./VehicleManager', () => ({ VehicleManager: () => null }));

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

it('filtre les missions par statut et recherche les trajets sans tenir compte des accents', async () => {
  const shipment = {
    id: 's1',
    pickupAddress: 'École de Balbala',
    dropoffAddress: 'Port',
    pickupDate: '2099-06-20',
    weightKg: 100,
    volumeM3: 2,
    description: 'Cartons',
    quotes: [],
  };
  const quote = {
    id: 'q1',
    shipmentId: 's1',
    price: '15000',
    currency: 'DJF',
    message: null,
    vehicle: { plateNumber: 'DJ-TEST' },
    status: 'ACCEPTED',
    shipment: { ...shipment, status: 'IN_TRANSIT' },
  };
  const fetchMock = vi
    .fn()
    .mockResolvedValue(
      new Response(
        JSON.stringify({
          isVerified: true,
          vehicles: [],
          shipments: [shipment],
          quotes: [
            quote,
            {
              ...quote,
              id: 'q2',
              shipmentId: 's2',
              shipment: {
                ...shipment,
                id: 's2',
                pickupAddress: 'Ancienne mission',
                status: 'DELIVERED',
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );
  sessionStorage.setItem('transportgo-token', 'test');
  vi.stubGlobal('fetch', fetchMock);
  render(<CarrierDashboard />);
  fireEvent.click(await screen.findByRole('button', { name: 'Missions en cours (1)' }));
  expect(screen.queryByText(/Ancienne mission/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Historique (1)' }));
  expect(screen.getByText(/Ancienne mission/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Offres en attente (0)' }));
  expect(screen.getByText('Aucun transport ou offre dans cette catégorie.')).toBeInTheDocument();
  const search = screen.getByRole('searchbox');
  fireEvent.change(search, { target: { value: 'ecole' } });
  expect(screen.getByText('1 demande(s) affichée(s) sur 1 chargée(s).')).toBeInTheDocument();
  fireEvent.change(search, { target: { value: 'inconnu' } });
  expect(screen.getByText(/Aucune demande ne correspond/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Effacer la recherche' }));
  expect(search).toHaveValue('');
  expect(screen.getByText('1 demande(s) affichée(s) sur 1 chargée(s).')).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
