import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ClientConnections, ExclusiveClients } from './ExclusiveClients';
afterEach(() => vi.unstubAllGlobals());
it('réserve le choix aux entreprises autorisées et demande confirmation au client', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ accepted: true })));
  vi.stubGlobal('fetch', fetchMock);
  const accepted = vi.fn();
  render(
    <ClientConnections
      connection={null}
      invitations={[{ id: 'invite', companyName: 'Entreprise Test', carrierName: 'Mon Fourgon' }]}
      onAccepted={accepted}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Accepter l’invitation' }));
  expect(fetchMock).not.toHaveBeenCalled();
  expect(
    screen.getByText(/toutes vos prochaines demandes seront adressées exclusivement/),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Confirmer mon transporteur dédié' }));
  await waitFor(() => expect(accepted).toHaveBeenCalledOnce());
  expect(fetchMock.mock.calls[0][0]).toBe('/api/shipments/connections/invite/accept');
});
it('ajoute une entreprise par son nom sans demander un e-mail', async () => {
  const fetchMock = vi
    .fn()
    .mockImplementation(
      async (_url, options) =>
        new Response(
          JSON.stringify(options?.method === 'POST' ? { invited: true } : { clients: [] }),
        ),
    );
  vi.stubGlobal('fetch', fetchMock);
  render(<ExclusiveClients verified />);
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Gérer les entreprises autorisées' }));
  await screen.findByText('Aucune entreprise autorisée pour le moment.');
  fireEvent.change(screen.getByLabelText('Nom de l’entreprise'), {
    target: { value: 'Entreprise Test' },
  });

  fireEvent.click(screen.getByRole('button', { name: 'Ajouter l’entreprise' }));
  expect(await screen.findByText(/Entreprise ajoutée/)).toBeInTheDocument();
  const call = fetchMock.mock.calls.find((call) => call[1]?.method === 'POST');
  expect(JSON.parse(call![1].body)).toEqual({
    companyName: 'Entreprise Test',
  });
});
it('affiche le transporteur dédié sans accès au carnet privé', () => {
  render(
    <ClientConnections
      connection={{
        carrierProfileId: 'c1',
        companyName: 'Entreprise Test',
        carrierName: 'Mon Fourgon',
      }}
      invitations={[]}
      onAccepted={vi.fn()}
    />,
  );
  expect(screen.getByText('Votre transporteur dédié')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /carnet/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
