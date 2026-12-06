import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CarrierClientContact } from './CarrierClientContact';
afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});
it('charge le client uniquement sur clic et prépare les liens sans envoyer de message', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(
      new Response(JSON.stringify({ name: 'Client Test', phone: '+253 77 11 22 33' })),
    );
  vi.stubGlobal('fetch', fetch);
  sessionStorage.setItem('transportgo-token', 'carrier-session');
  render(<CarrierClientContact shipmentId="shipment" />);
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Contacter le client' }));
  expect(await screen.findByRole('link', { name: 'Appeler le client' })).toHaveAttribute(
    'href',
    'tel:+25377112233',
  );
  expect(screen.getByRole('link', { name: 'WhatsApp du client' })).toHaveAttribute(
    'href',
    'https://wa.me/25377112233',
  );
  expect(fetch.mock.calls[0][0]).toBe('/api/carrier/shipments/shipment/client-contact');
  expect(fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer carrier-session');
  fireEvent.click(screen.getByRole('button', { name: 'Masquer le contact' }));
  expect(screen.queryByText('Client Test')).not.toBeInTheDocument();
});
it('affiche le refus du serveur sans conserver un ancien contact', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ name: 'Client Test', phone: '77112233' })))
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { message: 'Mission non attribuée' } }), {
        status: 404,
      }),
    );
  vi.stubGlobal('fetch', fetch);
  render(<CarrierClientContact shipmentId="shipment" />);
  fireEvent.click(screen.getByRole('button', { name: 'Contacter le client' }));
  await screen.findByText('Client Test');
  fireEvent.click(screen.getByRole('button', { name: 'Contacter le client' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Mission non attribuée');
  expect(screen.queryByText('Client Test')).not.toBeInTheDocument();
});
it('annule la requête lorsque la mission disparaît et ne produit pas de lien pour un numéro invalide', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify({ name: 'Client', phone: 'inconnu' })));
  vi.stubGlobal('fetch', fetch);
  const view = render(<CarrierClientContact shipmentId="shipment" />);
  fireEvent.click(screen.getByRole('button', { name: 'Contacter le client' }));
  await screen.findByText('Numéro à confirmer auprès du client.');
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  view.unmount();
  let signal: AbortSignal | undefined;
  fetch.mockImplementation((_path, options) => {
    signal = options.signal;
    return new Promise(() => {});
  });
  const second = render(<CarrierClientContact shipmentId="other" />);
  fireEvent.click(screen.getByRole('button', { name: 'Contacter le client' }));
  await waitFor(() => expect(signal).toBeDefined());
  second.unmount();
  expect(signal?.aborted).toBe(true);
});
