import { CompanyRequests } from './CompanyRequests';
import { ExclusiveClients } from './ExclusiveClients';
import { BillingAssignment, MonthlyBilling, type Billing } from './MonthlyBilling';
import { useEffect, useState, type FormEvent } from 'react';
import './delivery-print.css';

type Delivery = {
  requestCompanyName?: string | null;
  billing?: Billing | null;
  id: string;
  pickupAddress: string;
  dropoffAddress: string;
  pickupDate: string;
  description: string;
  weightKg: number;
  volumeM3: number;
  status: string;
  client: { firstName: string; lastName: string };
  acceptedQuote: {
    price: string;
    currency: string;
    vehicle: { plateNumber: string };
    carrier: { companyName: string };
  };
};
type Book = {
  shipments: Delivery[];
  total: number;
  page: number;
  pages: number;
  summary: {
    currency: string;
    agreed: string;
    delivered: string;
    paid: string;
    unpaid: string;
    unrecorded: string;
  }[];
};
const totalAmount = (value: string, currency: string) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency, maximumFractionDigits: 0 }).format(
    Number(value),
  );
const labels: Record<string, string> = {
  ACCEPTED: 'À démarrer',
  IN_TRANSIT: 'En transport',
  DELIVERED: 'Livré',
  CANCELLED: 'Annulé',
};
const date = (value: string) =>
  new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeZone: 'Africa/Djibouti',
  }).format(new Date(value));
const amount = (item: Delivery) =>
  new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: item.acceptedQuote.currency,
    maximumFractionDigits: 0,
  }).format(Number(item.acceptedQuote.price));

export function DeliveryBook({
  verified = false,
  revision = 0,
}: {
  verified?: boolean;
  revision?: number;
}) {
  const [monthlyOpened, setMonthlyOpened] = useState(false);
  const [companiesOpened, setCompaniesOpened] = useState(false);
  const [opened, setOpened] = useState(false);
  const [filters, setFilters] = useState({ search: '', status: 'ALL', page: 1, sort: 'desc' });
  const [reload, setReload] = useState(0);
  const [book, setBook] = useState<Book | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Delivery | null>(null);

  useEffect(() => {
    if (!opened) return;
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => controller.abort(), 20000);
    setLoading(true);
    setError('');
    setBook(null);
    setSelected(null);
    const query = new URLSearchParams({ ...filters, page: String(filters.page) });
    fetch(`/api/carrier/delivery-book?${query}`, {
      headers: { Authorization: `Bearer ${sessionStorage.getItem('transportgo-token') ?? ''}` },
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (!response.ok || !data || !Array.isArray(data.shipments)) {
          throw new Error(
            response.status === 401 || response.status === 403
              ? 'Accès refusé. Vérifiez votre connexion et l’accès protégé.'
              : (data?.error?.message ?? 'Impossible de charger le carnet.'),
          );
        }
        if (active) setBook(data);
      })
      .catch((cause) => {
        if (active)
          setError(
            cause instanceof Error && cause.name !== 'AbortError'
              ? cause.message
              : 'Le serveur ne répond pas. Réessayez.',
          );
      })
      .finally(() => {
        clearTimeout(timer);
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [opened, filters, reload, revision]);

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setFilters({
      search: String(fields.get('search') ?? '').trim(),
      status: String(fields.get('status') ?? 'ALL'),
      page: 1,
      sort: filters.sort,
    });
  }

  return (
    <section
      id="delivery-book"
      aria-labelledby="delivery-book-title"
      className="mt-8 rounded-xl border p-5"
    >
      <h2 id="delivery-book-title" className="text-xl font-semibold">
        Carnet de livraison
      </h2>
      <p className="mt-2 text-slate-600">
        Entreprises réglant en fin de mois : livraisons, relevés et règlements. Les autres
        transports restent dans Mes missions et offres.
      </p>
      <button
        type="button"
        aria-expanded={opened}
        onClick={() => setOpened(!opened)}
        className="mt-3 rounded border px-4 py-3"
      >
        {opened ? 'Fermer le carnet' : 'Ouvrir le carnet'}
      </button>
      {opened && (
        <>
          <button
            type="button"
            aria-expanded={companiesOpened}
            aria-controls="book-companies"
            onClick={() => setCompaniesOpened(!companiesOpened)}
            className="mt-3 rounded border px-4 py-3"
          >
            Mes entreprises
          </button>
          {companiesOpened && (
            <div id="book-companies" className="mt-4 space-y-6">
              <div>
                <h3 className="text-lg font-semibold">Gérer mes entreprises</h3>
                <ExclusiveClients verified={verified} embedded inline />
              </div>
              <div>
                <h3 className="text-lg font-semibold">Demandes reçues</h3>
                <CompanyRequests
                  inline
                  revision={revision + reload}
                  onChanged={() => setReload((n) => n + 1)}
                />
              </div>
            </div>
          )}
          <form onSubmit={filter} className="mt-4 flex flex-wrap items-end gap-3">
            <label className="grow">
              Rechercher un trajet ou un client
              <input
                type="search"
                name="search"
                maxLength={100}
                className="mt-1 block w-full rounded border p-3"
              />
            </label>
            <label>
              Statut du transport
              <select name="status" className="mt-1 block rounded border p-3">
                <option value="ALL">Tous les statuts</option>
                {Object.entries(labels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <button className="rounded bg-teal-700 px-4 py-3 text-white">Rechercher</button>
          </form>
          <label className="mt-4 block">
            Classer par date de départ prévue
            <select
              value={filters.sort}
              onChange={(event) => setFilters((f) => ({ ...f, sort: event.target.value, page: 1 }))}
              className="mt-1 block w-full rounded border p-3"
            >
              <option value="desc">Plus récentes d’abord</option>
              <option value="asc">Plus anciennes d’abord</option>
            </select>
          </label>
          <button
            type="button"
            disabled={loading}
            onClick={() => setReload((n) => n + 1)}
            className="mt-3 rounded border px-4 py-3 disabled:opacity-50"
          >
            Actualiser le carnet
          </button>
          {loading && (
            <p role="status" className="mt-4">
              Chargement du carnet…
            </p>
          )}
          {error && (
            <p role="alert" className="mt-4 text-red-700">
              {error}
            </p>
          )}
          {book && (
            <>
              <p role="status" className="mt-4">
                {book.total} transport(s) · Page {book.page} sur {book.pages}
              </p>
              <aside
                aria-label="Calcul rapide du carnet"
                className="mt-4 rounded-xl bg-teal-50 p-4"
              >
                <h3 className="font-semibold">Calcul rapide</h3>
                <p className="mt-1 text-sm text-slate-600">
                  Totaux de tous les transports correspondant aux filtres, sur toutes les pages. Les
                  annulations sont exclues des montants.
                </p>
                {book.summary?.map((totals) => (
                  <dl key={totals.currency} className="mt-3 grid gap-3 sm:grid-cols-2">
                    {(
                      [
                        ['Prix convenus (hors annulations)', totals.agreed],
                        ['Total des transports livrés', totals.delivered],
                        ['Déjà payé — entreprises', totals.paid],
                        ['À encaisser — entreprises livrées', totals.unpaid],
                        ['Livré, paiement non renseigné', totals.unrecorded],
                      ] as const
                    ).map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-sm text-slate-600">{label}</dt>
                        <dd className="text-lg font-semibold">
                          {totalAmount(value, totals.currency)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ))}
              </aside>
              {!book.shipments.length && (
                <p className="mt-3">Aucun transport ne correspond à ces critères.</p>
              )}
              <ul className="mt-4 space-y-3">
                {book.shipments.map((item) => (
                  <li key={item.id} className="rounded border p-4">
                    <h3 className="font-semibold break-words">
                      {item.pickupAddress} → {item.dropoffAddress}
                    </h3>
                    <p>
                      {date(item.pickupDate)} · {labels[item.status] ?? item.status}
                    </p>
                    <p>
                      Client : {item.client.firstName} {item.client.lastName}
                    </p>
                    <p>
                      Prix convenu : {amount(item)} · {item.acceptedQuote.vehicle.plateNumber}
                    </p>
                    <button
                      type="button"
                      onClick={() => setSelected(item)}
                      className="mt-3 rounded border px-4 py-3"
                    >
                      Voir le bon de livraison
                    </button>
                    <BillingAssignment
                      companyName={item.requestCompanyName ?? undefined}
                      shipmentId={item.id}
                      billing={item.billing}
                      cancelled={item.status === 'CANCELLED'}
                      onSaved={() => setReload((n) => n + 1)}
                    />
                  </li>
                ))}
              </ul>
              <nav aria-label="Pages du carnet" className="mt-4 flex gap-3">
                <button
                  type="button"
                  disabled={book.page <= 1}
                  onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}
                  className="rounded border px-4 py-3 disabled:opacity-50"
                >
                  Précédente
                </button>
                <button
                  type="button"
                  disabled={book.page >= book.pages}
                  onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
                  className="rounded border px-4 py-3 disabled:opacity-50"
                >
                  Suivante
                </button>
              </nav>
            </>
          )}
          <button
            type="button"
            aria-expanded={monthlyOpened}
            onClick={() => setMonthlyOpened(!monthlyOpened)}
            className="mt-5 rounded border px-4 py-3"
          >
            {monthlyOpened
              ? 'Fermer les règlements entreprises'
              : 'Relevés et règlements entreprises'}
          </button>
          {monthlyOpened && (
            <MonthlyBilling
              revision={reload}
              noteOpen={!!selected}
              onPaid={() => setReload((n) => n + 1)}
              onPreview={() => setSelected(null)}
            />
          )}
          {selected && (
            <>
              <div className="mt-5 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="rounded bg-teal-700 px-4 py-3 text-white"
                >
                  Imprimer / Enregistrer en PDF
                </button>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="rounded border px-4 py-3"
                >
                  Fermer le bon
                </button>
              </div>
              <article
                id="delivery-note"
                aria-label="Bon de livraison"
                className="mt-4 space-y-4 rounded border bg-white p-5"
              >
                <h2 className="text-2xl font-bold">TransportGo — Bon de livraison</h2>
                <p className="break-words">Référence du transport : {selected.id}</p>
                <p>
                  Transporteur : {selected.acceptedQuote.carrier.companyName}
                  <br />
                  Véhicule : {selected.acceptedQuote.vehicle.plateNumber}
                </p>
                <p>
                  Client : {selected.client.firstName} {selected.client.lastName}
                </p>
                <p>
                  Date de départ prévue : {date(selected.pickupDate)}
                  <br />
                  Statut à l’édition : {labels[selected.status] ?? selected.status}
                </p>
                <p className="break-words">
                  Chargement : {selected.pickupAddress}
                  <br />
                  Livraison : {selected.dropoffAddress}
                </p>
                <p className="whitespace-pre-wrap break-words">
                  Marchandises : {selected.description}
                </p>
                <p>
                  {selected.weightKg} kg · {selected.volumeM3} m³
                  <br />
                  Prix convenu : {amount(selected)}
                </p>
                <p>
                  Ce document ne constitue pas une preuve de paiement. La réception est à compléter
                  sur papier.
                </p>
                {selected.status === 'CANCELLED' && <p className="font-bold">TRANSPORT ANNULÉ</p>}
                <hr />
                <p>
                  Nom du destinataire :
                  ................................................................
                </p>
                <p>
                  Date et heure de réception :
                  ........................................................
                </p>
                <p>
                  Réserves / état des marchandises :
                  ................................................
                </p>
                <p>
                  ..........................................................................................
                </p>
                <div className="flex justify-between gap-8 pb-16">
                  <p>Signature du destinataire</p>
                  <p>Signature du transporteur</p>
                </div>
              </article>
            </>
          )}
        </>
      )}
    </section>
  );
}
