import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CarrierDashboard } from './CarrierDashboard';
import { ShipmentOffers } from './ShipmentOffers';

const shipment = {
  id: 'shipment-test',
  pickupAddress: 'Balbala',
  dropoffAddress: 'Port',
  pickupDate: '2099-06-20',
  weightKg: 100,
  volumeM3: 2,
  description: 'Cartons de test',
  quotes: [],
};
const vehicle = { id: 'vehicle-test', plateNumber: 'DJ-TEST', capacityKg: 1000, volumeM3: 10 };
const quote = {
  id: 'quote-test',
  shipmentId: shipment.id,
  vehicleId: vehicle.id,
  price: '15000',
  currency: 'DJF',
  message: 'Disponible',
  status: 'PENDING',
  shipment,
  vehicle,
};
function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
const dashboard = { isVerified: true, vehicles: [vehicle], shipments: [shipment], quotes: [] };

describe('Offres transporteur', () => {
  beforeEach(() => sessionStorage.setItem('transportgo-token', 'session-test'));
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it('confirme chaque étape du transport et affiche la livraison après réponse serveur', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        response({
          ...dashboard,
          shipments: [],
          quotes: [{ ...quote, status: 'ACCEPTED', shipment: { ...shipment, status: 'ACCEPTED' } }],
        }),
      )
      .mockResolvedValueOnce(response({ shipment: { id: shipment.id, status: 'IN_TRANSIT' } }))
      .mockResolvedValueOnce(response({ shipment: { id: shipment.id, status: 'DELIVERED' } }));
    vi.stubGlobal('fetch', fetchMock);
    render(<CarrierDashboard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Démarrer le transport' }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    fireEvent.click(screen.getByRole('button', { name: 'Démarrer le transport' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmer la livraison' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    await screen.findByText('Livrée');
    expect(screen.getByText(/Transport livré : le suivi GPS est terminé/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Mes transports et offres' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ouvrir le suivi GPS' })).not.toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ action: 'start' });
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ action: 'deliver' });
    expect(
      screen.queryByRole('button', { name: 'Confirmer la livraison' }),
    ).not.toBeInTheDocument();
  });
  it('envoie le prix et le véhicule, puis affiche la confirmation', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response(dashboard))
      .mockResolvedValueOnce(response({ quote }, 201));
    vi.stubGlobal('fetch', fetchMock);
    render(<CarrierDashboard />);
    await screen.findByLabelText('Prix total en DJF');
    fireEvent.change(screen.getByLabelText('Prix total en DJF'), { target: { value: '15000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer mon offre' }));
    await screen.findByText('Votre offre a été envoyée au client.');
    expect(fetchMock.mock.calls[1][0]).toBe('/api/carrier/shipments/shipment-test/quotes');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({
      price: 15000,
      vehicleId: 'vehicle-test',
    });
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer session-test');
    expect(screen.queryByRole('button', { name: 'Envoyer mon offre' })).not.toBeInTheDocument();
  });

  it('garde le prix saisi si le serveur refuse l’offre', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(response(dashboard))
        .mockResolvedValueOnce(
          response({ error: { message: 'Vous avez déjà proposé un prix.' } }, 409),
        ),
    );
    render(<CarrierDashboard />);
    await screen.findByLabelText('Prix total en DJF');
    fireEvent.change(screen.getByLabelText('Prix total en DJF'), { target: { value: '15000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer mon offre' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Vous avez déjà proposé un prix.');
    expect(screen.getByLabelText('Prix total en DJF')).toHaveValue(15000);
  });

  it('ne propose pas de formulaire à un profil non vérifié', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(response({ ...dashboard, isVerified: false })),
    );
    render(<CarrierDashboard />);
    await screen.findByText(/Profil en attente de vérification/);
    expect(screen.queryByRole('button', { name: 'Envoyer mon offre' })).not.toBeInTheDocument();
  });

  it('permet au client de lire les offres reçues sur sa demande', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      response({
        quotes: [{ ...quote, carrier: { companyName: 'Fret Test', isVerified: true }, vehicle }],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    render(<ShipmentOffers shipmentId="shipment-test" />);
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Voir les offres' }));
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: /Fret Test/ })).toBeInTheDocument(),
    );
    expect(fetchMock.mock.calls[0][0]).toBe('/api/shipments/shipment-test/quotes');
    expect(screen.getByRole('button', { name: 'Accepter cette offre' })).toBeInTheDocument();
  });
});

vi.mock('./CarrierReviews', () => ({ CarrierReviews: () => null }));
