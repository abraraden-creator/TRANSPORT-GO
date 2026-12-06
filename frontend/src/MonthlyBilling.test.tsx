import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { BillingAssignment, MonthlyBilling } from './MonthlyBilling';
afterEach(() => {
  vi.unstubAllGlobals();
});
it('enregistre entreprise et échéance sans déclarer le transport payé', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ saved: true })));
  vi.stubGlobal('fetch', fetchMock);
  const saved = vi.fn();
  render(<BillingAssignment shipmentId="s1" cancelled={false} onSaved={saved} />);
  expect(screen.getByText('Paiement non renseigné.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Paiement entreprise en fin de mois' }));
  fireEvent.change(screen.getByLabelText('Nom de l’entreprise'), {
    target: { value: 'Entreprise Test' },
  });
  fireEvent.change(screen.getByLabelText('Mois du relevé'), { target: { value: '2026-11' } });
  expect(screen.getByLabelText('Date de paiement prévue')).toHaveValue('2026-11-30');
  fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le paiement mensuel' }));
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
    companyName: 'Entreprise Test',
    month: '2026-11',
    dueDate: '2026-11-30',
  });
});
it('demande une confirmation explicite du règlement global et envoie uniquement les livraisons impayées affichées', async () => {
  const entry = {
    shipmentId: 's1',
    companyName: 'Entreprise Test',
    month: '2026-10',
    dueDate: '2026-10-31',
    paidAt: null,
    shipment: {
      pickupAddress: 'Balbala',
      dropoffAddress: 'Port',
      pickupDate: '2026-10-01',
      acceptedQuote: { price: '15000', carrier: { companyName: 'Transport Test' } },
    },
  };
  const group = {
    companyKey: 'entreprise test',
    companyName: 'Entreprise Test',
    total: '30000',
    unpaid: '15000',
    entries: [entry, { ...entry, shipmentId: 's2', paidAt: '2026-10-01' }],
  };
  const fetchMock = vi
    .fn()
    .mockImplementation(
      async (_url, options) =>
        new Response(
          JSON.stringify(
            options?.method === 'POST' ? { count: 1, amount: '15000' } : { groups: [group] },
          ),
        ),
    );
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('print', vi.fn());
  const paid = vi.fn();
  const preview = vi.fn();
  render(<MonthlyBilling revision={0} noteOpen={false} onPaid={paid} onPreview={preview} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Voir le relevé mensuel' }));
  expect(screen.getByText('TransportGo — Relevé mensuel')).toBeInTheDocument();
  expect(preview).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le règlement reçu' }));
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/Confirmez uniquement si vous avez reçu/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Confirmer le paiement reçu' }));
  await waitFor(() => expect(paid).toHaveBeenCalledOnce());
  const call = fetchMock.mock.calls.find((call) => call[1]?.method === 'POST');
  expect(JSON.parse(call![1].body).shipmentIds).toEqual(['s1']);
});
it('verrouille les transports payés', () => {
  render(
    <BillingAssignment
      shipmentId="s1"
      cancelled={false}
      onSaved={vi.fn()}
      billing={{
        companyName: 'Test',
        month: '2026-10',
        dueDate: '2026-10-31',
        paidAt: '2026-10-29',
      }}
    />,
  );
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  expect(screen.getByText(/Payé le/)).toBeInTheDocument();
});
