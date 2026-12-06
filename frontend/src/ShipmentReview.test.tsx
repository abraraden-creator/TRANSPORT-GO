import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShipmentReview } from './ShipmentReview';
const response = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
describe('Avis livraison', () => {
  beforeEach(() => sessionStorage.setItem('transportgo-token', 'test-token'));
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });
  it('enregistre la note et le commentaire après confirmation serveur', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response({ review: null, companyName: 'Hassan Transport' }))
      .mockResolvedValueOnce(response({ review: { rating: 5, comment: 'Ponctuel' } }, 201));
    vi.stubGlobal('fetch', fetchMock);
    render(<ShipmentReview shipmentId="shipment-test" />);
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Noter le transporteur' }));
    fireEvent.change(await screen.findByLabelText('Note'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Commentaire (facultatif)'), {
      target: { value: 'Ponctuel' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer mon avis' }));
    await screen.findByText('Votre avis est enregistré : 5/5');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ rating: 5, comment: 'Ponctuel' });
    expect(screen.queryByRole('button', { name: 'Enregistrer mon avis' })).not.toBeInTheDocument();
  });
  it('conserve le commentaire si le serveur refuse l’enregistrement', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(response({ review: null, companyName: 'Hassan' }))
        .mockResolvedValueOnce(response({ error: { message: 'Service indisponible' } }, 503)),
    );
    render(<ShipmentReview shipmentId="shipment-test" />);
    fireEvent.click(screen.getByRole('button', { name: 'Noter le transporteur' }));
    fireEvent.change(await screen.findByLabelText('Note'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Commentaire (facultatif)'), {
      target: { value: 'À conserver' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer mon avis' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Service indisponible');
    expect(screen.getByLabelText('Commentaire (facultatif)')).toHaveValue('À conserver');
  });
  it('affiche un avis existant après rechargement sans permettre un second envoi', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          response({ review: { rating: 4, comment: 'Merci' }, companyName: 'Hassan' }),
        ),
    );
    render(<ShipmentReview shipmentId="shipment-test" />);
    fireEvent.click(screen.getByRole('button', { name: 'Noter le transporteur' }));
    await screen.findByText('Votre avis est enregistré : 4/5');
    expect(screen.queryByLabelText('Note')).not.toBeInTheDocument();
  });
});
