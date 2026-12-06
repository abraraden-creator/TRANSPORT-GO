import { useEffect, useState } from 'react';
const statuses: Record<string, string> = {
  all: 'Tous les statuts',
  PENDING: 'En attente d’offres',
  QUOTED: 'Offres reçues',
  ACCEPTED: 'À démarrer',
  IN_TRANSIT: 'En cours',
  DELIVERED: 'Livré',
  CANCELLED: 'Annulé',
};
type Shipment = {
  id: string;
  pickupAddress: string;
  dropoffAddress: string;
  pickupDate: string;
  status: string;
  weightKg: number;
  volumeM3: number;
  description: string;
  client: { firstName: string; lastName: string; email: string };
  _count: { quotes: number };
  acceptedQuote: null | {
    price: string;
    currency: string;
    carrier: { companyName: string; user: { firstName: string; lastName: string } };
    vehicle: { plateNumber: string };
  };
};
type Result = { shipments: Shipment[]; total: number; pageSize: number };
const date = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'Africa/Djibouti' });
export function AdminShipments() {
  const [opened, setOpened] = useState(false);
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!opened) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    let active = true;
    setLoading(true);
    setData(null);
    setError('');
    fetch('/api/admin/shipments?status=' + status + '&page=' + page, {
      headers: { Authorization: 'Bearer ' + sessionStorage.getItem('transportgo-token') },
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok)
          throw Error(body?.error?.message ?? 'Impossible de charger les transports.');
        if (active) setData(body);
      })
      .catch((e) => {
        if (active)
          setError(controller.signal.aborted ? 'Le serveur ne répond pas. Réessayez.' : e.message);
      })
      .finally(() => {
        clearTimeout(timer);
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [opened, status, page, reload]);
  return (
    <section className="mt-8 rounded-xl border p-5" aria-label="Suivi des transports">
      <h2 className="text-xl font-semibold">Suivi des transports</h2>
      <p className="mt-2">Consultez les demandes et les missions de tous les comptes.</p>
      <button className="mt-3 rounded border px-4 py-3" onClick={() => setOpened(!opened)}>
        {opened ? 'Masquer les transports' : 'Consulter les transports'}
      </button>
      {opened && (
        <>
          <div className="my-4 flex flex-wrap items-center gap-3">
            <label>
              Statut du transport{' '}
              <select
                className="rounded border p-3"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
              >
                {Object.entries(statuses).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="rounded border px-4 py-3"
              disabled={loading}
              onClick={() => setReload((n) => n + 1)}
            >
              Actualiser les transports
            </button>
          </div>
          {loading && <p role="status">Chargement des transports…</p>}
          {error && (
            <p role="alert" className="text-red-700">
              {error}
            </p>
          )}
          {data && (
            <>
              <p>{data.total} transport(s)</p>
              {!data.shipments.length && <p className="mt-3">Aucun transport dans cette liste.</p>}
              <ul className="mt-4 space-y-4">
                {data.shipments.map((s) => (
                  <li key={s.id} className="rounded-xl border p-4 break-words">
                    <h3 className="font-semibold">
                      {s.pickupAddress} → {s.dropoffAddress}
                    </h3>
                    <p className="mt-2 text-teal-800">{statuses[s.status] ?? s.status}</p>
                    <p>Départ : {date.format(new Date(s.pickupDate))}</p>
                    <p>
                      Client : {s.client.firstName} {s.client.lastName} · {s.client.email}
                    </p>
                    <p>{s._count.quotes} offre(s) reçue(s)</p>
                    {s.acceptedQuote ? (
                      <>
                        <p>
                          Transporteur : {s.acceptedQuote.carrier.companyName} ·{' '}
                          {s.acceptedQuote.carrier.user.firstName}{' '}
                          {s.acceptedQuote.carrier.user.lastName}
                        </p>
                        <p>Véhicule : {s.acceptedQuote.vehicle.plateNumber}</p>
                        <p>
                          Prix accepté :{' '}
                          {new Intl.NumberFormat('fr-FR', {
                            style: 'currency',
                            currency: s.acceptedQuote.currency,
                          }).format(Number(s.acceptedQuote.price))}
                        </p>
                      </>
                    ) : (
                      <p>Aucun transporteur attribué.</p>
                    )}
                    <details className="mt-3">
                      <summary>Détails du chargement</summary>
                      <p>
                        {s.weightKg} kg · {s.volumeM3} m³
                      </p>
                      <p className="whitespace-pre-wrap">{s.description}</p>
                    </details>
                  </li>
                ))}
              </ul>
              <nav
                aria-label="Pages des transports"
                className="mt-4 flex flex-wrap items-center gap-3"
              >
                <button
                  className="rounded border p-3"
                  disabled={page === 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Page précédente
                </button>
                <span>Page {page}</span>
                <button
                  className="rounded border p-3"
                  disabled={page * data.pageSize >= data.total}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Page suivante
                </button>
              </nav>
            </>
          )}
        </>
      )}
    </section>
  );
}
