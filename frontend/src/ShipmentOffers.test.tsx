import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShipmentOffers } from './ShipmentOffers';

const first = {
  id: 'offer-a',
  price: '15000',
  currency: 'DJF',
  status: 'PENDING',
  message: 'Disponible',
  carrier: { companyName: 'Fret Test', isVerified: true },
  vehicle: { type: 'VAN', capacityKg: 1000, volumeM3: 10 },
};
const second = {
  ...first,
  id: 'offer-b',
  carrier: { companyName: 'Autre transport', isVerified: true },
};
const initial = {
  quotes: [first, second],
  shipment: { id: 'shipment-test', status: 'QUOTED', acceptedQuoteId: null },
};
function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Choix du transporteur', () => {
  beforeEach(() => sessionStorage.setItem('transportgo-token', 'session-test'));
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it('affiche le prix et le transporteur à confirmer avant tout envoi', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(initial));
    vi.stubGlobal('fetch', fetchMock);
    render(<ShipmentOffers shipmentId="shipment-test" />);
    fireEvent.click(screen.getByRole('button', { name: 'Voir les offres' }));
    const choices = await screen.findAllByRole('button', { name: 'Accepter cette offre' });
    fireEvent.click(choices[0]);
    expect(screen.getByText(/Confirmer l’offre de Fret Test pour/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(
      screen.queryByRole('button', { name: 'Confirmer l’acceptation' }),
    ).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('confirme une seule fois et met à jour la demande et les offres après la réponse', async () => {
    let complete: (value: Response) => void = () => {};
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response(initial))
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            complete = resolve;
          }),
      );
    const changed = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<ShipmentOffers shipmentId="shipment-test" onShipmentChange={changed} />);
    fireEvent.click(screen.getByRole('button', { name: 'Voir les offres' }));
    fireEvent.click((await screen.findAllByRole('button', { name: 'Accepter cette offre' }))[0]);
    const confirmation = screen.getByRole('button', { name: 'Confirmer l’acceptation' });
    fireEvent.click(confirmation);
    fireEvent.click(confirmation);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('button', { name: 'Acceptation en cours…' })).toBeDisabled();
    expect(screen.queryByText(/Offre acceptée. Votre transport/)).not.toBeInTheDocument();
    complete(
      response({
        shipment: { id: 'shipment-test', status: 'ACCEPTED', acceptedQuoteId: 'offer-a' },
      }),
    );
    await screen.findByText(/Offre acceptée. Votre transport/);
    expect(changed).toHaveBeenLastCalledWith({
      id: 'shipment-test',
      status: 'ACCEPTED',
      acceptedQuoteId: 'offer-a',
    });
    expect(screen.getByText(/Refusée/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accepter cette offre' })).not.toBeInTheDocument();
    expect(fetchMock.mock.calls[1][0]).toBe('/api/shipments/shipment-test/quotes/offer-a/accept');
    expect(fetchMock.mock.calls[1][1]).toMatchObject({
      method: 'POST',
      body: '{}',
      headers: { Authorization: 'Bearer session-test' },
    });
  });

  it('affiche un conflit sans annoncer une réussite', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(response(initial))
        .mockResolvedValueOnce(
          response({ error: { message: 'Une offre a déjà été choisie.' } }, 409),
        ),
    );
    render(<ShipmentOffers shipmentId="shipment-test" />);
    fireEvent.click(screen.getByRole('button', { name: 'Voir les offres' }));
    fireEvent.click((await screen.findAllByRole('button', { name: 'Accepter cette offre' }))[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer l’acceptation' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Une offre a déjà été choisie.');
    expect(screen.queryByText(/Offre acceptée. Votre transport/)).not.toBeInTheDocument();
  });

  it('ne permet plus un nouveau choix après rechargement d’une demande attribuée', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        response({
          quotes: [
            { ...first, status: 'ACCEPTED' },
            { ...second, status: 'REJECTED' },
          ],
          shipment: { id: 'shipment-test', status: 'ACCEPTED', acceptedQuoteId: 'offer-a' },
        }),
      ),
    );
    render(<ShipmentOffers shipmentId="shipment-test" />);
    fireEvent.click(screen.getByRole('button', { name: 'Voir les offres' }));
    await screen.findByRole('heading', { name: /Fret Test/ });
    expect(screen.queryByRole('button', { name: 'Accepter cette offre' })).not.toBeInTheDocument();
  });
});
