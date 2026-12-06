import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientDashboard } from './ClientDashboard';

const saved = {
  id: 'test-shipment',
  pickupAddress: 'Balbala',
  dropoffAddress: 'Port de Djibouti',
  pickupDate: '2099-06-19T21:00:00.000Z',
  weightKg: 250,
  volumeM3: 2.5,
  description: 'Cartons de matériel',
  status: 'PENDING',
};
function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
function fillForm() {
  fireEvent.change(screen.getByLabelText('Adresse de départ'), {
    target: { value: saved.pickupAddress },
  });
  fireEvent.change(screen.getByLabelText('Adresse de destination'), {
    target: { value: saved.dropoffAddress },
  });
  fireEvent.change(screen.getByLabelText('Date de départ'), { target: { value: '2099-06-20' } });
  fireEvent.change(screen.getByLabelText('Poids en kilogrammes'), { target: { value: '250' } });
  fireEvent.change(screen.getByLabelText('Volume en mètres cubes'), { target: { value: '2.5' } });
  fireEvent.change(screen.getByLabelText('Description des marchandises'), {
    target: { value: saved.description },
  });
}

describe('Espace client', () => {
  beforeEach(() => sessionStorage.setItem('transportgo-token', 'session-test'));
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it('envoie les données et affiche la demande seulement après sa sauvegarde', async () => {
    let complete: (value: Response) => void = () => {};
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response({ shipments: [] }))
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            complete = resolve;
          }),
      );
    vi.stubGlobal('fetch', fetchMock);
    render(<ClientDashboard />);
    await screen.findByText(/Vous n’avez pas encore de demande/);
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer ma demande' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('button', { name: 'Envoi en cours…' })).toBeDisabled();
    expect(screen.queryByText(/Votre demande a bien été enregistrée/)).not.toBeInTheDocument();
    complete(response({ shipment: saved }, 201));
    await screen.findByText(/Votre demande a bien été enregistrée/);
    expect(screen.getByRole('heading', { name: 'Balbala → Port de Djibouti' })).toBeInTheDocument();
    expect(screen.getByText('En attente d’offres')).toBeInTheDocument();
    expect(screen.getByLabelText('Adresse de départ')).toHaveValue('');
    const options = fetchMock.mock.calls[1][1];
    expect(options.headers.Authorization).toBe('Bearer session-test');
    expect(JSON.parse(options.body)).toMatchObject({
      weightKg: 250,
      volumeM3: 2.5,
      pickupDate: '2099-06-20',
    });
  });

  it('conserve le formulaire en cas de refus et explique une session expirée', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(response({ shipments: [] }))
        .mockResolvedValueOnce(response({}, 401)),
    );
    render(<ClientDashboard />);
    await screen.findByText(/Vous n’avez pas encore de demande/);
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer ma demande' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Votre session a expiré');
    expect(screen.getByLabelText('Adresse de départ')).toHaveValue('Balbala');
  });

  it('recharge les demandes enregistrées lors de l’ouverture de l’espace', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ shipments: [saved] })));
    render(<ClientDashboard />);
    expect(
      await screen.findByRole('heading', { name: 'Balbala → Port de Djibouti' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/20 juin 2099/)).toBeInTheDocument();
  });
  it('adresse les demandes de l’entreprise uniquement au transporteur autorisé sans afficher son carnet', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        response({
          shipments: [],
          invitations: [],
          connection: {
            carrierProfileId: 'carrier-dedicated',
            companyName: 'Entreprise Test',
            carrierName: 'Transport Test',
          },
        }),
      )
      .mockResolvedValueOnce(response({ shipment: saved }, 201));
    vi.stubGlobal('fetch', fetchMock);
    render(<ClientDashboard />);
    await screen.findByText('Votre transporteur dédié');
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer ma demande' }));
    await screen.findByText(/envoyée uniquement à votre transporteur dédié/);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).recipientCarrierId).toBe(
      'carrier-dedicated',
    );
    expect(screen.queryByRole('button', { name: 'Ouvrir le carnet' })).not.toBeInTheDocument();
    expect(screen.queryByText('Calcul rapide')).not.toBeInTheDocument();
  });
});
