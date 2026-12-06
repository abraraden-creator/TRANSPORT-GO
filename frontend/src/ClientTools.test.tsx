import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  CargoHelp,
  AssignedContact,
  ClientShipmentActions,
  ClientStatement,
  SavedAddresses,
} from './ClientTools';
import { ClientDashboard } from './ClientDashboard';

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const shipment = {
  id: 'shipment-test',
  pickupAddress: 'Balbala dépôt',
  dropoffAddress: 'Port',
  pickupDate: '2099-06-20T00:00:00Z',
  weightKg: 100,
  volumeM3: 2,
  description: 'Cartons privés',
  status: 'QUOTED',
  updatedAt: '2099-01-01T00:00:00.000Z',
};

it('calcule le volume à partir des dimensions saisies et refuse un fichier non photo', async () => {
  const volume = vi.fn(),
    photo = vi.fn();
  render(<CargoHelp photo={null} onPhoto={photo} onBusy={vi.fn()} onVolume={volume} />);
  fireEvent.click(screen.getByText('Aide pour estimer mon chargement'));
  fireEvent.change(screen.getByLabelText('Longueur (cm)'), { target: { value: '100' } });
  fireEvent.change(screen.getByLabelText('Largeur (cm)'), { target: { value: '50' } });
  fireEvent.change(screen.getByLabelText('Hauteur (cm)'), { target: { value: '40' } });
  fireEvent.change(screen.getByLabelText('Nombre d’objets identiques'), { target: { value: '3' } });
  fireEvent.click(screen.getByRole('button', { name: 'Utiliser ce volume estimé' }));
  expect(volume).toHaveBeenCalledWith('0.6');
  fireEvent.change(screen.getByLabelText('Photo du chargement (facultative)'), {
    target: { files: [new File(['bad'], 'bad.svg', { type: 'image/svg+xml' })] },
  });
  expect(await screen.findByRole('alert')).toHaveTextContent('JPG, PNG ou WebP');
  expect(photo).toHaveBeenCalledWith(null);
});

it('classe les demandes et recopie un trajet sans l’envoyer ni conserver sa date', async () => {
  sessionStorage.setItem('transportgo-token', 'test-session');
  const fetch = vi
    .fn()
    .mockResolvedValue(
      response({
        shipments: [
          shipment,
          {
            ...shipment,
            id: 'active',
            status: 'IN_TRANSIT',
            pickupAddress: 'Dépôt actif',
            description: 'Chargement actif',
          },
          {
            ...shipment,
            id: 'done',
            status: 'DELIVERED',
            pickupAddress: 'Dépôt terminé',
            description: 'Chargement livré',
          },
        ],
        invitations: [],
        connection: null,
      }),
    );
  vi.stubGlobal('fetch', fetch);
  render(<ClientDashboard />);
  await screen.findByRole('heading', { name: 'Balbala dépôt → Port' });
  fireEvent.click(screen.getByRole('button', { name: 'En cours (1)' }));
  expect(screen.queryByRole('heading', { name: 'Balbala dépôt → Port' })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Dépôt actif → Port' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Refaire ce transport' }));
  expect(screen.getByLabelText('Adresse de départ')).toHaveValue('Dépôt actif');
  expect(screen.getByLabelText('Date de départ')).toHaveValue('');
  expect(fetch.mock.calls.every((call) => !call[1]?.method || call[1].method === 'GET')).toBe(true);
});

it('demande confirmation avant annulation et envoie la version courante', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(response({ shipment: { ...shipment, status: 'CANCELLED' } }));
  vi.stubGlobal('fetch', fetch);
  const saved = vi.fn();
  render(<ClientShipmentActions shipment={shipment} onSaved={saved} onRepeat={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Annuler ma demande' }));
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Confirmer l’annulation' }));
  await waitFor(() => expect(saved).toHaveBeenCalled());
  expect(fetch.mock.calls[0][0]).toBe('/api/shipments/shipment-test/cancel');
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ version: shipment.updatedAt });
});

it('enregistre une modification avec son créneau et explique les anciennes offres invalidées', async () => {
  const fetch = vi.fn().mockResolvedValue(response({ shipment }));
  vi.stubGlobal('fetch', fetch);
  render(<ClientShipmentActions shipment={shipment} onSaved={vi.fn()} onRepeat={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Modifier ma demande' }));
  expect(screen.getByText(/les anciennes offres seront invalidées/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Nouveau départ'), {
    target: { value: 'Nouveau départ' },
  });
  fireEvent.change(screen.getByLabelText('À partir de'), { target: { value: '10:00' } });
  fireEvent.change(screen.getByLabelText('Jusqu’à'), { target: { value: '12:00' } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirmer la modification' }));
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(fetch.mock.calls[0][1].method).toBe('PATCH');
  expect(JSON.parse(fetch.mock.calls[0][1].body).shipment).toMatchObject({
    pickupAddress: 'Nouveau départ',
    pickupTimeStart: '10:00',
    pickupTimeEnd: '12:00',
  });
});

it('ouvre les coordonnées seulement à la demande et prépare des liens sans envoyer de message', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(response({ name: 'Mon transporteur', phone: '77112233' }));
  vi.stubGlobal('fetch', fetch);
  render(<AssignedContact shipmentId="shipment-test" />);
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Contacter mon transporteur' }));
  expect(await screen.findByRole('link', { name: 'Appeler' })).toHaveAttribute(
    'href',
    'tel:+25377112233',
  );
  expect(screen.getByRole('link', { name: 'Ouvrir WhatsApp' })).toHaveAttribute(
    'href',
    'https://wa.me/25377112233',
  );
});

it('charge les adresses privées à l’ouverture et permet de les utiliser au départ', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(
      response({ addresses: [{ id: 'address', label: 'Dépôt', address: 'Balbala dépôt' }] }),
    );
  vi.stubGlobal('fetch', fetch);
  const use = vi.fn();
  render(<SavedAddresses onUse={use} />);
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Mes adresses habituelles' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Utiliser au départ' }));
  expect(use).toHaveBeenCalledWith('pickupAddress', 'Balbala dépôt');
});

it('charge le relevé du mois sélectionné sans afficher des données périmées après une erreur', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      response({
        shipments: [],
        totals: [{ currency: 'DJF', delivered: '15000', paid: '0', unpaid: '15000' }],
      }),
    )
    .mockResolvedValueOnce(response({ error: { message: 'Base indisponible' } }, 503));
  vi.stubGlobal('fetch', fetch);
  render(<ClientStatement />);
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Consulter mon relevé mensuel' }));
  await screen.findByText('Total livré');
  fireEvent.change(screen.getByLabelText('Mois du relevé'), { target: { value: '2099-06' } });
  expect(await screen.findByRole('alert')).toHaveTextContent('Base indisponible');
  expect(screen.queryByText('Total livré')).not.toBeInTheDocument();
});
