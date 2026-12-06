import { CarrierClientContact } from './CarrierClientContact';
import { ShipmentExtras } from './ClientTools';
import { BillingAssignment, type Billing } from './MonthlyBilling';
import { DeliveryBook } from './DeliveryBook';
import { IndicativeRates } from './IndicativeRates';
import { CarrierReviews } from './CarrierReviews';
import { ShipmentTracking } from './ShipmentTracking';
import { VehicleManager, type ManagedVehicle } from './VehicleManager';
import { useEffect, useRef, useState, type FormEvent } from 'react';

type Vehicle = ManagedVehicle;
type Shipment = {
  id: string;
  billing?: Billing | null;
  requestCompanyName?: string | null;
  recipientCarrierId?: string | null;
  pickupAddress: string;
  dropoffAddress: string;
  pickupDate: string;
  pickupTimeStart?: string | null;
  pickupTimeEnd?: string | null;
  cargoPhoto?: string | null;
  cancelledByClient?: boolean;
  weightKg: number;
  volumeM3: number;
  description: string;
  quotes: { id: string; price: string; currency: string; status: string }[];
};
type Quote = {
  id: string;
  shipmentId: string;
  vehicleId?: string;
  price: string;
  currency: string;
  status: string;
  message: string | null;
  shipment: Omit<Shipment, 'quotes'> & { status: string };
  vehicle: { plateNumber: string };
};
type Dashboard = {
  isVerified: boolean;
  vehicles: Vehicle[];
  shipments: Shipment[];
  quotes: Quote[];
  day?: { date: string; total: number; quotes: Quote[] };
};

const date = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'Africa/Djibouti' });
const money = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'DJF',
  maximumFractionDigits: 0,
});
const quoteStatus: Record<string, string> = {
  PENDING: 'En attente du client',
  ACCEPTED: 'Acceptée',
  REJECTED: 'Refusée',
  INVALIDATED: 'À refaire : demande modifiée',
};

const offerFilters = [
  ['all', 'Tout'],
  ['active', 'Missions en cours'],
  ['pending', 'Offres en attente'],
  ['history', 'Historique'],
] as const;
type OfferFilter = (typeof offerFilters)[number][0];
function offerGroup(quote: Quote): OfferFilter {
  if (['CANCELLED', 'DELIVERED'].includes(quote.shipment.status)) return 'history';
  if (quote.status === 'ACCEPTED' && ['ACCEPTED', 'IN_TRANSIT'].includes(quote.shipment.status))
    return 'active';
  return quote.status === 'PENDING' ? 'pending' : 'history';
}
function searchText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr');
}

async function carrierRequest(path: string, options: RequestInit = {}) {
  const token = sessionStorage.getItem('transportgo-token');
  if (!token) throw new Error('Déconnectez-vous puis reconnectez-vous.');
  let response: Response;
  try {
    response = await fetch(`/api/carrier${path}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      signal: options.signal ?? AbortSignal.timeout(20000),
    });
  } catch {
    throw new Error('Le serveur ne répond pas. Réessayez dans un instant.');
  }
  const data = await response.json().catch(() => null);
  if (response.status === 401)
    throw new Error('Votre session a expiré. Déconnectez-vous puis reconnectez-vous.');
  if (!response.ok) throw new Error(data?.error?.message ?? 'Impossible de contacter le service.');
  return data;
}

function OfferForm({
  shipment,
  vehicles,
  verified,
  onSent,
}: {
  shipment: Shipment;
  vehicles: Vehicle[];
  verified: boolean;
  onSent: (quote: Quote) => void;
}) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const suitable = vehicles.filter(
    (vehicle) => vehicle.capacityKg >= shipment.weightKg && vehicle.volumeM3 >= shipment.volumeM3,
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const fields = new FormData(event.currentTarget);
    inFlight.current = true;
    setSending(true);
    setError('');
    try {
      const data = await carrierRequest(`/shipments/${shipment.id}/quotes`, {
        method: 'POST',
        body: JSON.stringify({
          vehicleId: fields.get('vehicleId'),
          price: Number(fields.get('price')),
          message: String(fields.get('message') ?? '').trim(),
        }),
      });
      onSent(data.quote);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossible d’envoyer votre offre.');
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  if (shipment.quotes.length)
    return (
      <p className="mt-4 font-medium text-teal-800">
        Offre envoyée : {money.format(Number(shipment.quotes[0].price))} —{' '}
        {quoteStatus[shipment.quotes[0].status] ?? shipment.quotes[0].status}
      </p>
    );
  if (!verified)
    return (
      <p className="mt-4 text-amber-800">
        Votre profil doit être vérifié avant d’envoyer une offre.
      </p>
    );
  if (!suitable.length)
    return (
      <p className="mt-4 text-slate-600">
        Aucun de vos véhicules actifs ne convient à ce poids et à ce volume.
      </p>
    );

  return (
    <form onSubmit={submit} className="mt-5 space-y-3 border-t pt-4">
      <fieldset disabled={sending} className="space-y-3">
        <label className="block">
          Véhicule
          <select
            name="vehicleId"
            required
            defaultValue={suitable[0].id}
            className="mt-1 w-full rounded border p-3"
          >
            {suitable.map((vehicle) => (
              <option key={vehicle.id} value={vehicle.id}>
                {vehicle.plateNumber} · {vehicle.capacityKg} kg · {vehicle.volumeM3} m³
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          Prix total en DJF
          <input
            name="price"
            inputMode="numeric"
            type="number"
            min="1"
            max="9999999999"
            step="1"
            required
            className="mt-1 w-full rounded border p-3"
          />
        </label>
        <label className="block">
          Message au client (facultatif)
          <textarea
            name="message"
            maxLength={2000}
            rows={2}
            className="mt-1 w-full rounded border p-3"
          />
        </label>
        <button
          type="submit"
          disabled={sending}
          className="rounded bg-teal-700 px-5 py-3 text-white disabled:opacity-50"
        >
          {sending ? 'Envoi en cours…' : 'Envoyer mon offre'}
        </button>
      </fieldset>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
    </form>
  );
}

function TransportProgress({
  quote,
  onChange,
}: {
  quote: Quote;
  onChange: (id: string, status: string) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const status = quote.shipment.status;
  const label = status === 'ACCEPTED' ? 'Démarrer le transport' : 'Confirmer la livraison';
  async function confirm() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError('');
    try {
      const data = await carrierRequest(`/shipments/${quote.shipmentId}/progress`, {
        method: 'POST',
        body: JSON.stringify({ action: status === 'ACCEPTED' ? 'start' : 'deliver' }),
      });
      onChange(data.shipment.id, data.shipment.status);
      setConfirming(false);
    } catch (cause) {
      setError(
        (cause instanceof Error ? cause.message : 'Action impossible.') +
          ' Actualisez vos offres pour vérifier le statut avant de réessayer.',
      );
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  if (quote.status !== 'ACCEPTED') return null;
  return (
    <div className="mt-3 space-y-3">
      <p role="status">
        {(
          {
            ACCEPTED: 'Transport à démarrer',
            IN_TRANSIT: 'En cours de transport',
            DELIVERED: 'Livrée',
            CANCELLED: 'Annulée',
          } as Record<string, string>
        )[status] ?? status}
      </p>
      {['ACCEPTED', 'IN_TRANSIT'].includes(status) &&
        (confirming ? (
          <div>
            <p>
              {status === 'ACCEPTED'
                ? 'Confirmez uniquement après la prise en charge de la marchandise.'
                : 'Confirmez uniquement après la remise de la marchandise au destinataire. Cette action termine le transport et ferme le suivi GPS.'}
            </p>
            <button
              type="button"
              disabled={pending}
              onClick={confirm}
              className="mt-2 rounded bg-teal-700 px-4 py-2 text-white disabled:opacity-50"
            >
              {pending ? 'Enregistrement…' : 'Confirmer'}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => setConfirming(false)}
              className="ml-3 rounded border px-4 py-2"
            >
              Annuler
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="rounded bg-teal-700 px-4 py-2 text-white"
          >
            {label}
          </button>
        ))}
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
export function CarrierDashboard() {
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reload, setReload] = useState(0);
  const [offerFilter, setOfferFilter] = useState<OfferFilter>('all');
  const [routeSearch, setRouteSearch] = useState('');
  const loadController = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    loadController.current = controller;
    let active = true;
    setLoading(true);
    setError('');
    const timer = setTimeout(() => controller.abort(), 20000);
    carrierRequest('/dashboard', { signal: controller.signal })
      .then((data) => {
        if (active && loadController.current === controller) setDashboard(data);
      })
      .catch((cause) => {
        if (active && loadController.current === controller) setError(cause.message);
      })
      .finally(() => {
        clearTimeout(timer);
        if (active && loadController.current === controller) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [reload]);

  function progressed(id: string, status: string) {
    loadController.current?.abort();
    loadController.current = null;
    setLoading(false);
    setDashboard((current) =>
      current
        ? {
            ...current,
            day: current.day
              ? {
                  ...current.day,
                  quotes: current.day.quotes.map((quote) =>
                    quote.shipmentId === id
                      ? { ...quote, shipment: { ...quote.shipment, status } }
                      : quote,
                  ),
                }
              : undefined,
            quotes: current.quotes.map((quote) =>
              quote.shipmentId === id
                ? { ...quote, shipment: { ...quote.shipment, status } }
                : quote,
            ),
          }
        : current,
    );
  }
  function vehicleSaved(vehicle: ManagedVehicle) {
    loadController.current?.abort();
    loadController.current = null;
    setLoading(false);
    setDashboard((current) =>
      current
        ? {
            ...current,
            vehicles: [...current.vehicles.filter((item) => item.id !== vehicle.id), vehicle].sort(
              (a, b) => a.plateNumber.localeCompare(b.plateNumber),
            ),
            quotes: current.quotes.map((quote) =>
              quote.vehicleId === vehicle.id
                ? { ...quote, vehicle: { plateNumber: vehicle.plateNumber } }
                : quote,
            ),
          }
        : current,
    );
  }
  function sent(quote: Quote) {
    loadController.current?.abort();
    loadController.current = null;
    setLoading(false);
    setMessage('Votre offre a été envoyée au client.');
    setDashboard((current) =>
      current
        ? {
            ...current,
            shipments: current.shipments.map((shipment) =>
              shipment.id === quote.shipmentId ? { ...shipment, quotes: [quote] } : shipment,
            ),
            quotes: [
              quote,
              ...current.quotes.filter((item) => item.shipmentId !== quote.shipmentId),
            ],
          }
        : current,
    );
  }

  const dayQuotes = dashboard?.day?.quotes ?? [];
  const dayDate = dashboard?.day?.date;
  const localDate = (value: string) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Djibouti',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(value));
  const todaysMissions = dayQuotes.filter(
    (quote) => localDate(quote.shipment.pickupDate) === dayDate,
  );
  const continuingMissions = dayQuotes.filter(
    (quote) =>
      localDate(quote.shipment.pickupDate) !== dayDate && quote.shipment.status === 'IN_TRANSIT',
  );
  const missionStatus = (status: string) =>
    (
      ({ ACCEPTED: 'À démarrer', IN_TRANSIT: 'En cours', DELIVERED: 'Livrée' }) as Record<
        string,
        string
      >
    )[status] ?? status;
  function dayCard(quote: Quote) {
    return (
      <li key={quote.id} className="rounded-xl border bg-white p-4">
        <p className="font-semibold">
          {quote.shipment.pickupAddress} → {quote.shipment.dropoffAddress}
        </p>
        <p className="mt-2 font-medium text-teal-800">{missionStatus(quote.shipment.status)}</p>
        <p>
          Départ prévu : {date.format(new Date(quote.shipment.pickupDate))}
          {quote.shipment.pickupTimeStart && quote.shipment.pickupTimeEnd
            ? ' · ' + quote.shipment.pickupTimeStart + '–' + quote.shipment.pickupTimeEnd
            : ' · Horaire à convenir'}
        </p>
        <p>
          {money.format(Number(quote.price))} · Véhicule {quote.vehicle.plateNumber}
        </p>
        <a
          href={'#carrier-mission-' + quote.shipmentId}
          onClick={() => setOfferFilter('all')}
          className="mt-3 inline-block rounded border px-4 py-3"
        >
          Voir la mission
        </a>
      </li>
    );
  }
  const filteredQuotes = (dashboard?.quotes ?? []).filter(
    (quote) => offerFilter === 'all' || offerGroup(quote) === offerFilter,
  );
  const filteredShipments = (dashboard?.shipments ?? []).filter((shipment) =>
    searchText(`${shipment.pickupAddress} ${shipment.dropoffAddress}`).includes(
      searchText(routeSearch.trim()),
    ),
  );

  return (
    <main className="mobile-dashboard mx-auto max-w-3xl px-6 py-10">
      <h1 className="text-3xl font-bold">Mon espace transporteur</h1>
      <nav aria-label="Raccourcis transporteur" className="dashboard-shortcuts">
        <a href="#carrier-offers">Mes missions et offres</a>
        <a href="#available-shipments">Demandes disponibles</a>
        <a href="#carrier-vehicles">Mes véhicules</a>
        <a href="#delivery-book">Carnet de livraison</a>
      </nav>
      <IndicativeRates />
      <p className="mt-2 text-slate-600">
        Consultez les demandes et proposez un prix total en DJF.
      </p>
      <aside className="mt-4 rounded-xl border bg-teal-50 p-4" aria-label="Bien commencer">
        <h2 className="font-semibold">Votre prochaine étape</h2>
        <p className="mt-2">Pour recevoir des missions, ajoutez votre fourgon dans Mes véhicules et faites vérifier votre profil.</p>
        <p className="mt-2">Pour une demande d’entreprise : ouvrez Carnet de livraison, puis Mes entreprises et Demandes reçues. La vue À traiter présente les demandes en attente.</p>
        <p className="mt-2">Après attribution, ouvrez la mission pour contacter le client, puis confirmez la prise en charge et la livraison.</p>
      </aside>
      <button
        type="button"
        onClick={() => setReload((value) => value + 1)}
        disabled={loading}
        className="mt-4 rounded border px-4 py-2 disabled:opacity-50"
      >
        Actualiser mon espace
      </button>
      {loading && (
        <p role="status" className="mt-4">
          Chargement des demandes…
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-red-700">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="mt-4 text-teal-800">
          {message}
        </p>
      )}
      {dashboard && (
        <>
          {dashboard.day && (
            <section
              aria-labelledby="carrier-day-title"
              className="mt-6 rounded-xl border bg-teal-50 p-5"
            >
              <h2 id="carrier-day-title" className="text-xl font-semibold">
                Missions du jour
              </h2>
              <p className="mt-2">
                {date.format(new Date(dashboard.day.date + 'T00:00:00+03:00'))} · Heure de Djibouti
              </p>
              <p className="mt-2 text-sm text-slate-600">
                Actualisez votre espace pour récupérer les dernières missions et leur statut.
              </p>
              <div className="mt-3 flex flex-wrap gap-3" aria-label="Résumé des missions du jour">
                <p>
                  À démarrer :{' '}
                  <strong>
                    {todaysMissions.filter((quote) => quote.shipment.status === 'ACCEPTED').length}
                  </strong>
                </p>
                <p>
                  En cours :{' '}
                  <strong>
                    {
                      todaysMissions.filter((quote) => quote.shipment.status === 'IN_TRANSIT')
                        .length
                    }
                  </strong>
                </p>
                <p>
                  Livrées :{' '}
                  <strong>
                    {todaysMissions.filter((quote) => quote.shipment.status === 'DELIVERED').length}
                  </strong>
                </p>
              </div>
              {!todaysMissions.length && (
                <p className="mt-3">
                  {dashboard.day.total > dayQuotes.length
                    ? 'Aucune mission du jour parmi les missions affichées.'
                    : 'Aucune mission prévue aujourd’hui.'}
                </p>
              )}
              <ul className="mt-4 space-y-3">{todaysMissions.map(dayCard)}</ul>
              {continuingMissions.length > 0 && (
                <>
                  <h3 className="mt-5 font-semibold">
                    À poursuivre — départ prévu à une autre date
                  </h3>
                  <ul className="mt-3 space-y-3">{continuingMissions.map(dayCard)}</ul>
                </>
              )}
              {dashboard.day.total > dayQuotes.length && (
                <p className="mt-3 text-amber-800">
                  Affichage limité aux {dayQuotes.length} premières missions sur{' '}
                  {dashboard.day.total}. Les compteurs portent sur les missions affichées. Consultez
                  aussi Mes transports et offres.
                </p>
              )}
            </section>
          )}
          <section aria-labelledby="carrier-offers" className="mt-10">
            <h2 id="carrier-offers" className="text-xl font-semibold">
              Mes transports et offres
            </h2>
            <p className="mt-2 text-slate-600">
              Après acceptation, le transport reste ici. Les transports à démarrer ou en cours
              apparaissent en premier.
            </p>
            {!dashboard.quotes.length && (
              <p className="mt-4">Vous n’avez pas encore envoyé d’offre.</p>
            )}
            <div
              role="group"
              aria-label="Filtrer mes missions et offres"
              className="mt-4 flex flex-wrap gap-2"
            >
              {offerFilters.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={offerFilter === value}
                  onClick={() => setOfferFilter(value)}
                  className={`min-h-11 rounded-lg border px-4 py-3 ${offerFilter === value ? 'bg-teal-700 text-white' : 'bg-white text-slate-700'}`}
                >
                  {label} (
                  {value === 'all'
                    ? dashboard.quotes.length
                    : dashboard.quotes.filter((quote) => offerGroup(quote) === value).length}
                  )
                </button>
              ))}
            </div>
            {dashboard.quotes.length > 0 && !filteredQuotes.length && (
              <p role="status" className="mt-4">
                Aucun transport ou offre dans cette catégorie.
              </p>
            )}
            <ul className="mt-4 space-y-3">
              {[...filteredQuotes]
                .sort(
                  (a, b) =>
                    Number(
                      b.status === 'ACCEPTED' &&
                        ['ACCEPTED', 'IN_TRANSIT'].includes(b.shipment.status),
                    ) -
                    Number(
                      a.status === 'ACCEPTED' &&
                        ['ACCEPTED', 'IN_TRANSIT'].includes(a.shipment.status),
                    ),
                )
                .map((quote) => (
                  <li
                    key={quote.id}
                    id={`carrier-mission-${quote.shipmentId}`}
                    className="scroll-mt-4 rounded-xl border p-5"
                  >
                    <h3 className="font-semibold break-words">
                      {quote.shipment.pickupAddress} → {quote.shipment.dropoffAddress}
                    </h3>
                    <p className="mt-2">
                      {money.format(Number(quote.price))} · {quote.vehicle.plateNumber}
                    </p>
                    <p className="text-teal-800">{quoteStatus[quote.status] ?? quote.status}</p>
                    <p className="mt-2">
                      Départ : {date.format(new Date(quote.shipment.pickupDate))}
                    </p>
                    <p>
                      {quote.shipment.weightKg} kg · {quote.shipment.volumeM3} m³
                    </p>
                    <p className="mt-2 whitespace-pre-wrap break-words text-slate-600">
                      {quote.shipment.description}
                    </p>
                    <ShipmentExtras shipment={quote.shipment} />
                    <TransportProgress quote={quote} onChange={progressed} />
                    {quote.status === 'ACCEPTED' &&
                      ['ACCEPTED', 'IN_TRANSIT', 'DELIVERED'].includes(quote.shipment.status) && (
                        <CarrierClientContact shipmentId={quote.shipmentId} />
                      )}
                    {quote.status === 'ACCEPTED' && quote.shipment.status !== 'CANCELLED' && (
                      <BillingAssignment
                        shipmentId={quote.shipmentId}
                        companyName={quote.shipment.requestCompanyName ?? undefined}
                        billing={quote.shipment.billing}
                        cancelled={false}
                        onSaved={() => setReload((n) => n + 1)}
                      />
                    )}
                    {quote.status === 'ACCEPTED' && (
                      <ShipmentTracking
                        shipment={{ ...quote.shipment, id: quote.shipmentId }}
                        carrier
                      />
                    )}
                  </li>
                ))}
            </ul>
          </section>
          <section aria-labelledby="carrier-vehicles" className="mt-8 rounded-xl border p-5">
            <h2 id="carrier-vehicles" className="text-xl font-semibold">
              Mes véhicules
            </h2>
            <VehicleManager vehicles={dashboard.vehicles} onSaved={vehicleSaved} />
            {!dashboard.isVerified && (
              <p className="mt-3 text-amber-800">
                Profil en attente de vérification. Vous pouvez consulter les demandes, mais pas
                encore envoyer d’offres.
              </p>
            )}
          </section>
          <DeliveryBook verified={dashboard.isVerified} revision={reload} />
          <CarrierReviews />
          <section aria-labelledby="available-shipments" className="mt-8">
            <h2 id="available-shipments" className="text-xl font-semibold">
              Demandes disponibles
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Les 50 demandes ouvertes les plus récentes, pour aujourd’hui ou une date future.
            </p>
            {!dashboard.shipments.length && (
              <p className="mt-4">Aucune demande disponible pour le moment.</p>
            )}
            <label className="mt-4 block">
              Rechercher un lieu de départ ou d’arrivée
              <input
                type="search"
                value={routeSearch}
                onChange={(event) => setRouteSearch(event.target.value)}
                placeholder="Ex. : Balbala, centre-ville…"
                className="mt-1 w-full rounded-lg border p-3"
              />
            </label>
            <p role="status" className="mt-2 text-sm text-slate-600">
              {filteredShipments.length} demande(s) affichée(s) sur {dashboard.shipments.length}{' '}
              chargée(s).
            </p>
            {routeSearch && (
              <button
                type="button"
                onClick={() => setRouteSearch('')}
                className="mt-2 min-h-11 rounded border px-4 py-2"
              >
                Effacer la recherche
              </button>
            )}
            {dashboard.shipments.length > 0 && !filteredShipments.length && (
              <p className="mt-4">
                Aucune demande ne correspond à ce trajet. Essayez un autre lieu.
              </p>
            )}
            <ul className="mt-4 space-y-5">
              {filteredShipments.map((shipment) => (
                <li key={shipment.id} className="rounded-xl border bg-white p-5">
                  <h3 className="font-semibold break-words">
                    {shipment.pickupAddress} → {shipment.dropoffAddress}
                  </h3>
                  {shipment.requestCompanyName && (
                    <p className="mt-2 font-medium text-teal-800">
                      {shipment.requestCompanyName} — demande réservée à vous
                    </p>
                  )}
                  <p className="mt-2">Départ : {date.format(new Date(shipment.pickupDate))}</p>
                  <p>
                    {shipment.weightKg} kg · {shipment.volumeM3} m³
                  </p>
                  <p className="mt-2 whitespace-pre-wrap break-words text-slate-600">
                    {shipment.description}
                  </p>
                  <ShipmentExtras shipment={shipment} />
                  <OfferForm
                    shipment={shipment}
                    vehicles={dashboard.vehicles.filter((vehicle) => vehicle.isActive !== false)}
                    verified={dashboard.isVerified}
                    onSent={sent}
                  />
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </main>
  );
}
