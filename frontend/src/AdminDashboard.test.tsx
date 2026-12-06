import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminDashboard } from './AdminDashboard';
const carrier = {
  id: 'test',
  companyName: 'Entreprise test',
  licenseNumber: 'LIC-1',
  isVerified: false,
  user: {
    firstName: 'Ali',
    lastName: 'Test',
    email: 'ali@test.test',
    phone: '77000000',
    createdAt: '',
  },
  vehicles: [],
};
const dashboard = {
  carriers: [carrier],
  total: 1,
  page: 1,
  pageSize: 20,
  summary: { pending: 1, verified: 0, clients: 2, activeTransports: 1 },
};
const response = (body: unknown, ok = true) => ({ ok, json: async () => body });
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});
describe('Administration', () => {
  it('exige une confirmation avant validation puis actualise la liste', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(response(dashboard))
      .mockResolvedValueOnce(response({ success: true }))
      .mockResolvedValueOnce(response({ ...dashboard, carriers: [], total: 0 }));
    vi.stubGlobal('fetch', fetch);
    render(<AdminDashboard />);
    fireEvent.click(await screen.findByText('Vérifier ce transporteur'));
    expect(fetch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Confirmer la vérification'));
    await screen.findByText('Transporteur vérifié. Il peut proposer ses offres.');
    await screen.findByText('Aucun transporteur dans cette liste.');
    expect(fetch.mock.calls[1][0]).toBe('/api/admin/carriers/test/verify');
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ confirmed: true });
  });
  it('annule sans écriture', async () => {
    const fetch = vi.fn().mockResolvedValue(response(dashboard));
    vi.stubGlobal('fetch', fetch);
    render(<AdminDashboard />);
    fireEvent.click(await screen.findByText('Vérifier ce transporteur'));
    fireEvent.click(screen.getByText('Annuler'));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Confirmer la vérification')).not.toBeInTheDocument();
  });
  it('conserve la confirmation après une erreur serveur pour réessayer', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(response(dashboard))
      .mockResolvedValueOnce(response({ error: { message: 'Accès non autorisé.' } }, false));
    vi.stubGlobal('fetch', fetch);
    render(<AdminDashboard />);
    fireEvent.click(await screen.findByText('Vérifier ce transporteur'));
    fireEvent.click(screen.getByText('Confirmer la vérification'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Accès non autorisé.');
    await waitFor(() => expect(screen.getByText('Confirmer la vérification')).not.toBeDisabled());
  });
  it('affiche une erreur de chargement et permet de réessayer', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockRejectedValueOnce(Error('Indisponible'))
        .mockResolvedValue(response({ ...dashboard, carriers: [], total: 0 })),
    );
    render(<AdminDashboard />);
    await screen.findByRole('alert');
    fireEvent.click(screen.getByText('Actualiser l’administration'));
    await screen.findByText('Aucun transporteur dans cette liste.');
  });
});
