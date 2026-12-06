import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShipmentTracking } from './ShipmentTracking';
vi.mock('react-leaflet', () => ({
  MapContainer: () => null,
  TileLayer: () => null,
  CircleMarker: () => null,
  Popup: () => null,
  useMap: () => ({ setView: vi.fn() }),
}));
const shipment = {
  id: 'gps',
  pickupAddress: 'Balbala',
  dropoffAddress: 'Port',
  status: 'IN_TRANSIT',
};
afterEach(() => vi.unstubAllGlobals());
describe('Suivi GPS', () => {
  it('attend une activation explicite avant toute localisation', () => {
    const watchPosition = vi.fn();
    vi.stubGlobal('navigator', { geolocation: { watchPosition } });
    render(<ShipmentTracking shipment={shipment} carrier />);
    expect(screen.getByRole('link', { name: /Voir l’itinéraire/ }).getAttribute('href')).toContain(
      'origin=Balbala',
    );
    expect(watchPosition).not.toHaveBeenCalled();
  });
  it('explique le refus de localisation et arrête le capteur', async () => {
    let failure: (error: { code: number }) => void = () => {};
    const clearWatch = vi.fn();
    const watchPosition = vi.fn((_success, error) => {
      failure = error;
      return 9;
    });
    vi.stubGlobal('navigator', { geolocation: { watchPosition, clearWatch } });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => new Response(JSON.stringify({ location: null }))),
    );
    render(<ShipmentTracking shipment={shipment} carrier />);
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le suivi GPS' }));
    fireEvent.click(screen.getByRole('button', { name: 'Partager ma position' }));
    expect(watchPosition).toHaveBeenCalledTimes(1);
    failure({ code: 1 });
    await waitFor(() => expect(screen.getByText(/Autorisez la localisation/)).toBeTruthy());
    expect(clearWatch).toHaveBeenCalledWith(9);
  });
  it('ne propose plus le partage après livraison', () => {
    render(<ShipmentTracking shipment={{ ...shipment, status: 'DELIVERED' }} carrier />);
    expect(screen.queryByRole('button', { name: 'Ouvrir le suivi GPS' })).toBeNull();
  });
});
