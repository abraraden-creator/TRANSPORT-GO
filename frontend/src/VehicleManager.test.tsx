import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VehicleManager } from './VehicleManager';
const vehicle = {
  id: 'vehicle-test',
  type: 'VAN',
  plateNumber: 'DJ-TEST',
  capacityKg: 1000,
  volumeM3: 8,
  isActive: true,
};
const response = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
describe('Gestion des véhicules', () => {
  beforeEach(() => sessionStorage.setItem('transportgo-token', 'test-token'));
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });
  it('ajoute un véhicule et notifie le tableau de bord après succès', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ vehicle }, 201));
    const saved = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<VehicleManager vehicles={[]} onSaved={saved} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un véhicule' }));
    fireEvent.change(screen.getByLabelText('Immatriculation'), { target: { value: 'DJ-TEST' } });
    fireEvent.change(screen.getByLabelText('Charge utile en kg'), { target: { value: '1000' } });
    fireEvent.change(screen.getByLabelText('Volume disponible en m³'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le véhicule' }));
    await screen.findByText('Véhicule enregistré.');
    expect(fetchMock.mock.calls[0][0]).toBe('/api/carrier/vehicles');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      type: 'VAN',
      plateNumber: 'DJ-TEST',
      capacityKg: 1000,
      volumeM3: 8,
    });
    expect(saved).toHaveBeenCalledWith(vehicle);
  });
  it('conserve la saisie quand une modification est refusée', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(response({ error: { message: 'Véhicule associé à une offre' } }, 409)),
    );
    const saved = vi.fn();
    render(<VehicleManager vehicles={[vehicle]} onSaved={saved} />);
    fireEvent.click(screen.getByRole('button', { name: 'Modifier DJ-TEST' }));
    fireEvent.change(screen.getByLabelText('Charge utile en kg'), { target: { value: '900' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le véhicule' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Véhicule associé à une offre');
    expect(screen.getByLabelText('Charge utile en kg')).toHaveValue(900);
    expect(saved).not.toHaveBeenCalled();
  });
  it('demande confirmation avant de désactiver et empêche le double envoi', async () => {
    let resolve!: (value: Response) => void;
    const fetchMock = vi.fn<typeof fetch>(
      () =>
        new Promise<Response>((done) => {
          resolve = done;
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const saved = vi.fn();
    render(<VehicleManager vehicles={[vehicle]} onSaved={saved} />);
    fireEvent.click(screen.getByRole('button', { name: 'Désactiver DJ-TEST' }));
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    fireEvent.click(screen.getByRole('button', { name: 'Désactiver DJ-TEST' }));
    const confirm = screen.getByRole('button', { name: 'Confirmer' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/carrier/vehicles/vehicle-test',
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ isActive: false }) }),
    );
    resolve(response({ vehicle: { ...vehicle, isActive: false } }));
    await screen.findByText('Véhicule enregistré.');
    expect(saved).toHaveBeenCalledWith({ ...vehicle, isActive: false });
  });
  it('propose la réactivation des véhicules inactifs', () => {
    render(<VehicleManager vehicles={[{ ...vehicle, isActive: false }]} onSaved={vi.fn()} />);
    expect(screen.getByText('Inactif')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Réactiver DJ-TEST' })).toBeInTheDocument();
  });
});
