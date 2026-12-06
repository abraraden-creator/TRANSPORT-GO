import {
  CargoHelp,
  SavedAddresses,
  ClientShipmentActions,
  AssignedContact,
  ClientStatement,
  ShipmentExtras,
  type ClientShipment,
} from './ClientTools';
import { ClientConnections, type Connection, type Invitation } from './ExclusiveClients';
import { IndicativeRates } from './IndicativeRates';
import { ShipmentTracking } from './ShipmentTracking';
import { ShipmentReview } from './ShipmentReview';
import { ShipmentOffers } from './ShipmentOffers';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

type Shipment = ClientShipment;

const statuses: Record<string, string> = {
  PENDING: 'En attente d’offres',
  QUOTED: 'Offres reçues',
  ACCEPTED: 'Offre acceptée',
  IN_TRANSIT: 'En cours de transport',
  DELIVERED: 'Livrée',
  CANCELLED: 'Annulée',
};
const dateFormat = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Africa/Djibouti',
  dateStyle: 'medium',
});

async function shipmentRequest(path = '', options: RequestInit = {}) {
  const token = sessionStorage.getItem('transportgo-token');
  if (!token) throw new Error('Veuillez vous déconnecter puis vous reconnecter.');
  let response: Response;
  try {
    response = await fetch(`/api/shipments${path}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      signal: options.signal ?? AbortSignal.timeout(20000),
    });
  } catch {
    throw new Error('Le serveur ne répond pas. Vérifiez votre connexion et réessayez.');
  }
  const data = await response.json().catch(() => null);
  if (response.status === 401)
    throw new Error('Votre session a expiré. Déconnectez-vous puis reconnectez-vous.');
  if (response.status === 403) throw new Error('Cet espace est réservé aux comptes clients.');
  if (!response.ok)
    throw new Error(data?.error?.message ?? 'Le service est indisponible. Réessayez plus tard.');
  return data;
}

export function ClientDashboard() {
  const formRef = useRef<HTMLFormElement>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [formRevision, setFormRevision] = useState(0);
  const [category, setCategory] = useState('ALL');
  const [search, setSearch] = useState('');
  const [connection, setConnection] = useState<Connection | null>(null);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [routingReady, setRoutingReady] = useState(false);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [listError, setListError] = useState('');
  const inFlight = useRef(false);
  const listController = useRef<AbortController | null>(null);
  const inputClass = 'mt-1 w-full rounded border p-3';
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Djibouti',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  const refresh = useCallback(async () => {
    listController.current?.abort();
    const controller = new AbortController();
    listController.current = controller;
    setLoading(true);
    setRoutingReady(false);
    setListError('');
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const invitationId = new URLSearchParams(window.location.search).get('entreprise');
      const data = await shipmentRequest(
        invitationId ? '?invitation=' + encodeURIComponent(invitationId) : '',
        { signal: controller.signal },
      );
      if (!controller.signal.aborted) {
        setShipments(data.shipments);
        setConnection(data.connection ?? null);
        setInvitations(data.invitations ?? []);
        setRoutingReady(true);
      }
    } catch (cause) {
      if (listController.current === controller) {
        setListError(
          cause instanceof Error ? cause.message : 'Impossible de charger les demandes.',
        );
      }
    } finally {
      clearTimeout(timer);
      if (listController.current === controller) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    return () => {
      listController.current?.abort();
      listController.current = null;
    };
  }, [refresh]);

  const updateShipment = useCallback((updated: { id: string; status: string }) => {
    listController.current?.abort();
    listController.current = null;
    setLoading(false);
    setShipments((current) =>
      current.map((item) => (item.id === updated.id ? { ...item, status: updated.status } : item)),
    );
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || !routingReady || photoBusy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    inFlight.current = true;
    setSending(true);
    setError('');
    setMessage('');
    try {
      const data = await shipmentRequest('', {
        method: 'POST',
        body: JSON.stringify({
          ...(connection ? { recipientCarrierId: connection.carrierProfileId } : {}),
          pickupAddress: String(fields.get('pickupAddress') ?? '').trim(),
          dropoffAddress: String(fields.get('dropoffAddress') ?? '').trim(),
          pickupDate: fields.get('pickupDate'),
          pickupTimeStart: fields.get('pickupTimeStart') || null,
          pickupTimeEnd: fields.get('pickupTimeEnd') || null,
          cargoPhoto: photo,
          weightKg: Number(fields.get('weightKg')),
          volumeM3: Number(fields.get('volumeM3')),
          description: String(fields.get('description') ?? '').trim(),
        }),
      });
      // Stop an older list response from replacing the newly saved request.
      listController.current?.abort();
      listController.current = null;
      setLoading(false);
      setListError('');
      setShipments((current) =>
        [data.shipment, ...current.filter((item) => item.id !== data.shipment.id)].slice(0, 50),
      );
      setMessage(
        connection
          ? 'Votre demande a bien été enregistrée et envoyée uniquement à votre transporteur dédié.'
          : 'Votre demande a bien été enregistrée. Elle est en attente d’offres.',
      );
      form.reset();
      setPhoto(null);
      setFormRevision((n) => n + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossible d’envoyer la demande.');
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  function fillField(name: string, value: string) {
    const input = formRef.current?.elements.namedItem(name);
    if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement)
      input.value = value;
  }
  function repeatShipment(shipment: Shipment) {
    for (const name of [
      'pickupAddress',
      'dropoffAddress',
      'description',
      'weightKg',
      'volumeM3',
    ] as const)
      fillField(name, String(shipment[name]));
    fillField('pickupDate', '');
    fillField('pickupTimeStart', shipment.pickupTimeStart ?? '');
    fillField('pickupTimeEnd', shipment.pickupTimeEnd ?? '');
    setPhoto(shipment.cargoPhoto ?? null);
    setMessage(
      'Trajet recopié. Choisissez une nouvelle date et vérifiez le destinataire et le chargement avant d’envoyer.',
    );
    document.getElementById('new-shipment')?.scrollIntoView?.({ behavior: 'smooth' });
  }
  const group = (shipment: Shipment) =>
    ['PENDING', 'QUOTED'].includes(shipment.status)
      ? 'TODO'
      : ['ACCEPTED', 'IN_TRANSIT'].includes(shipment.status)
        ? 'ACTIVE'
        : 'DONE';
  const filteredShipments = shipments.filter(
    (shipment) =>
      (category === 'ALL' || group(shipment) === category) &&
      (shipment.pickupAddress + ' ' + shipment.dropoffAddress + ' ' + shipment.description)
        .toLocaleLowerCase('fr')
        .includes(search.trim().toLocaleLowerCase('fr')),
  );
  return (
    <main className="mobile-dashboard mx-auto max-w-3xl px-6 py-10">
      <h1 className="text-3xl font-bold">Mon espace client</h1>
      <p className="mt-2 mb-6 text-slate-600">
        Organisez vos petits transports en fourgon à Djibouti-ville et Balbala.
      </p>

      <nav aria-label="Raccourcis client" className="dashboard-shortcuts">
        <a href="#new-shipment">Nouvelle demande</a>
        <a href="#my-shipments">Mes demandes</a>
      </nav>
      <ClientConnections
        connection={connection}
        invitations={invitations}
        onAccepted={() => void refresh()}
      />
      <IndicativeRates />

      <section aria-labelledby="new-shipment" className="rounded-xl border p-5">
        <h2 id="new-shipment" className="mb-4 text-xl font-semibold">
          Nouvelle demande
        </h2>
        <p className="local-service-note">
          {connection
            ? 'Votre demande sera visible uniquement par votre transporteur dédié. Il pourra l’accepter au prix déjà convenu avec vous, ou la refuser. Vérifiez ce prix ensemble avant la prise en charge.'
            : 'Indiquez votre trajet et votre chargement. Les transporteurs proposent leur prix ; vous choisissez une offre avant de confirmer le transport.'}
        </p>
        <SavedAddresses onUse={fillField} />
        <form ref={formRef} onSubmit={submit} className="space-y-4">
          <fieldset disabled={sending || !routingReady} className="space-y-4">
            <p id="address-help" className="text-sm text-slate-600">
              Précisez le quartier, la rue et un repère pour retrouver chaque adresse.
            </p>
            <datalist id="local-areas">
              <option value="Djibouti-ville" />
              <option value="Balbala" />
            </datalist>
            <label className="block">
              Adresse de départ
              <input
                name="pickupAddress"
                placeholder="Exemple : Balbala, rue et repère de départ"
                list="local-areas"
                aria-describedby="address-help"
                required
                minLength={3}
                maxLength={300}
                className={inputClass}
              />
            </label>
            <label className="block">
              Adresse de destination
              <input
                name="dropoffAddress"
                placeholder="Exemple : Djibouti-ville, rue et repère d’arrivée"
                list="local-areas"
                aria-describedby="address-help"
                required
                minLength={3}
                maxLength={300}
                className={inputClass}
              />
            </label>
            <label className="block">
              Date de départ
              <input name="pickupDate" type="date" min={today} required className={inputClass} />
            </label>
            <p id="load-help" className="text-sm text-slate-600">
              Renseignez le poids et le volume estimés pour aider le transporteur à vérifier que le
              chargement convient à son véhicule.
            </p>
            <label className="block">
              Poids en kilogrammes
              <input
                name="weightKg"
                inputMode="decimal"
                aria-describedby="load-help"
                type="number"
                min="0.01"
                max="1000000"
                step="0.01"
                required
                className={inputClass}
              />
            </label>
            <label className="block">
              Volume en mètres cubes
              <input
                name="volumeM3"
                inputMode="decimal"
                aria-describedby="load-help"
                type="number"
                min="0.01"
                max="10000"
                step="0.01"
                required
                className={inputClass}
              />
            </label>
            <label className="block">
              Description des marchandises
              <textarea
                name="description"
                placeholder="Exemple : 6 cartons et une petite table. Précisez les dimensions, les objets fragiles, les étages et l’aide nécessaire au chargement."
                rows={4}
                minLength={3}
                maxLength={2000}
                required
                className={inputClass}
              />
            </label>
            <CargoHelp
              key={formRevision}
              photo={photo}
              onPhoto={setPhoto}
              onBusy={setPhotoBusy}
              onVolume={(volume) => fillField('volumeM3', volume)}
            />
            <button
              type="submit"
              className="w-full rounded bg-teal-700 p-3 text-white disabled:opacity-50"
              disabled={sending || photoBusy}
            >
              {photoBusy
                ? 'Préparation de la photo…'
                : sending
                  ? 'Envoi en cours…'
                  : 'Envoyer ma demande'}
            </button>
          </fieldset>
          {message && (
            <p role="status" className="text-teal-800">
              {message}
            </p>
          )}
          {error && (
            <p role="alert" className="text-red-700">
              {error}
            </p>
          )}
        </form>
      </section>

      <section aria-labelledby="my-shipments" className="mt-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="my-shipments" className="text-xl font-semibold">
            Mes demandes
          </h2>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading || sending}
            className="rounded border px-4 py-2 disabled:opacity-50"
          >
            Actualiser la liste
          </button>
        </div>
        {loading && (
          <p role="status" className="mt-4">
            Chargement des demandes…
          </p>
        )}
        {listError && (
          <p role="alert" className="mt-4 text-red-700">
            {listError}
          </p>
        )}
        {!loading && !listError && shipments.length === 0 && (
          <p className="mt-4 text-slate-600">
            Vous n’avez pas encore de demande. Créez la première avec le formulaire.
          </p>
        )}
        <div role="group" aria-label="Classer mes demandes" className="mt-4 flex flex-wrap gap-2">
          {(
            [
              ['ALL', 'Toutes'],
              ['TODO', 'À traiter'],
              ['ACTIVE', 'En cours'],
              ['DONE', 'Terminées'],
            ] as const
          ).map(([value, label]) => (
            <button
              type="button"
              key={value}
              aria-pressed={category === value}
              className={`rounded border px-4 py-3 ${category === value ? 'bg-teal-700 text-white' : ''}`}
              onClick={() => setCategory(value)}
            >
              {label} ({shipments.filter((item) => value === 'ALL' || group(item) === value).length}
              )
            </button>
          ))}
        </div>
        <label className="mt-3 block">
          Rechercher dans mes demandes
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className={inputClass}
          />
        </label>
        <p className="mt-2 text-sm text-slate-600">
          Classement sur vos 50 demandes les plus récentes. Terminées comprend les livraisons et les
          annulations.
        </p>
        {!loading && shipments.length > 0 && filteredShipments.length === 0 && (
          <p className="mt-3">Aucune demande dans cette sélection.</p>
        )}
        <ul className="mt-4 space-y-4">
          {filteredShipments.map((shipment) => (
            <li key={shipment.id} className="rounded-xl border bg-white p-5">
              <h3 className="font-semibold break-words">
                {shipment.pickupAddress} → {shipment.dropoffAddress}
              </h3>
              <p className="mt-2 shipment-status">
                {shipment.status === 'CANCELLED' &&
                shipment.recipientCarrierId &&
                !shipment.cancelledByClient
                  ? 'Refusée par le transporteur'
                  : (statuses[shipment.status] ?? shipment.status)}
              </p>
              <p className="mt-2">Départ : {dateFormat.format(new Date(shipment.pickupDate))}</p>
              <p>
                {shipment.weightKg} kg · {shipment.volumeM3} m³
              </p>
              <p className="mt-2 whitespace-pre-wrap break-words text-slate-600">
                {shipment.description}
              </p>
              <ShipmentExtras shipment={shipment} />
              <ClientShipmentActions
                shipment={shipment}
                onSaved={(updated) => {
                  setShipments((current) =>
                    current.map((item) => (item.id === updated.id ? updated : item)),
                  );
                  setMessage('Votre demande a été mise à jour.');
                }}
                onRepeat={() => repeatShipment(shipment)}
              />
              {['ACCEPTED', 'IN_TRANSIT', 'DELIVERED'].includes(shipment.status) && (
                <AssignedContact shipmentId={shipment.id} />
              )}
              <ShipmentTracking shipment={shipment} />
              {shipment.status === 'DELIVERED' && <ShipmentReview shipmentId={shipment.id} />}
              <ShipmentOffers
                key={shipment.updatedAt ?? shipment.id}
                shipmentId={shipment.id}
                shipmentStatus={shipment.status}
                onShipmentChange={updateShipment}
              />
            </li>
          ))}
        </ul>
        {shipments.length >= 50 && (
          <p className="mt-4 text-sm text-slate-600">
            Vos 50 demandes les plus récentes sont affichées.
          </p>
        )}
      </section>
      <ClientStatement />
    </main>
  );
}
