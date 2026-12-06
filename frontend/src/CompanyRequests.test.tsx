import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CompanyRequests } from './CompanyRequests';
afterEach(() => vi.unstubAllGlobals());
it('parcourt les demandes à traiter puis remet la pagination à zéro en changeant de vue', async () => {
  const fetchMock = vi.fn().mockImplementation(async (url) => {
    const page = new URL(url, 'http://localhost').searchParams.get('page');
    return new Response(JSON.stringify({ isVerified: true, vehicles: [], total: 51,
      hasMore: page === '1', shipments: [{ id: 's' + page, requestCompanyName: 'Entreprise page ' + page,
        pickupAddress: 'Balbala', dropoffAddress: 'Port', pickupDate: '2099-01-01',
        weightKg: 100, volumeM3: 2, description: 'Cartons', status: 'PENDING' }] }));
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<CompanyRequests revision={0} onChanged={vi.fn()} inline />);
  await screen.findByText('Entreprise page 1');
  expect(fetchMock.mock.calls[0][0]).toBe('/api/carrier/company-requests?group=waiting&page=1');
  fireEvent.click(screen.getByRole('button', { name: 'Page suivante' }));
  await screen.findByText('Entreprise page 2');
  expect(screen.getByRole('button', { name: 'Page suivante' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Afficher les demandes entreprises'), { target: { value: 'history' } });
  await waitFor(() => expect(fetchMock.mock.calls.at(-1)![0]).toBe('/api/carrier/company-requests?group=history&page=1'));
  await screen.findByText('Entreprise page 1');
});
it('accepte au prix saisi puis démarre la mission après confirmation', async () => {
  let status = 'PENDING';
  const fetchMock = vi.fn().mockImplementation(async (_url, options) => {
    if (options?.method === 'POST') {
      const input = JSON.parse(options.body);
      status = input.action === 'accept' ? 'ACCEPTED' : 'IN_TRANSIT';
      return new Response(JSON.stringify({ shipment: { id: 's1', status } }));
    }
    return new Response(
      JSON.stringify({
        isVerified: true,
        vehicles: [{ id: 'v1', plateNumber: 'DJ-TEST', capacityKg: 500, volumeM3: 5 }],
        shipments: [
          {
            id: 's1',
            requestCompanyName: 'Entreprise Test',
            pickupAddress: 'Balbala',
            dropoffAddress: 'Port',
            pickupDate: '2099-01-01',
            description: 'Cartons',
            weightKg: 100,
            volumeM3: 2,
            status,
          },
        ],
      }),
    );
  });
  vi.stubGlobal('fetch', fetchMock);
  const changed = vi.fn();
  render(<CompanyRequests revision={0} onChanged={changed} />);
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Demandes des entreprises' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Accepter' }));
  expect(fetchMock.mock.calls.filter((call) => call[1]?.method === 'POST')).toHaveLength(0);
  fireEvent.change(screen.getByLabelText('Prix convenu avec l’entreprise en DJF'), {
    target: { value: '17500' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'En cours de mission' })).toBeEnabled(),
  );
  const accepted = fetchMock.mock.calls.find((call) => call[1]?.method === 'POST');
  expect(JSON.parse(accepted![1].body)).toEqual({
    action: 'accept',
    vehicleId: 'v1',
    price: 17500,
  });
  fireEvent.click(screen.getByRole('button', { name: 'En cours de mission' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
  await waitFor(() => expect(changed).toHaveBeenCalledTimes(2));
  const posts = fetchMock.mock.calls.filter((call) => call[1]?.method === 'POST');
  expect(posts[1][0]).toBe('/api/carrier/shipments/s1/progress');
  expect(JSON.parse(posts[1][1].body)).toEqual({ action: 'start' });
});
