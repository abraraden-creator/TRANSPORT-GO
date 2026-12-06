import { AdminShipments } from './AdminShipments';
import { useEffect, useRef, useState } from 'react';
type Carrier = {
  id: string;
  companyName: string;
  licenseNumber: string;
  isVerified: boolean;
  user: { firstName: string; lastName: string; email: string; phone: string; createdAt: string };
  vehicles: {
    id: string;
    type: string;
    plateNumber: string;
    capacityKg: number;
    volumeM3: number;
    isActive: boolean;
  }[];
};
type Dashboard = {
  carriers: Carrier[];
  total: number;
  page: number;
  pageSize: number;
  summary: { pending: number; verified: number; clients: number; activeTransports: number };
};
async function request(path: string, options: RequestInit = {}) {
  const response = await fetch('/api/admin' + path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + sessionStorage.getItem('transportgo-token'),
    },
    signal: options.signal ?? AbortSignal.timeout(20000),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw Error(body?.error?.message ?? 'Le service est indisponible. Réessayez.');
  return body;
}
const types: Record<string, string> = {
  VAN: 'Fourgon',
  TRUCK_SMALL: 'Petit camion',
  TRUCK_MEDIUM: 'Camion moyen',
  TRUCK_LARGE: 'Grand camion',
  SEMI_TRAILER: 'Semi-remorque',
};
export function AdminDashboard() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [status, setStatus] = useState('pending');
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Carrier | null>(null);
  const [busy, setBusy] = useState(false);
  const mutation = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setData(null);
    request('/carriers?status=' + status + '&page=' + page, { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(e.message || 'Impossible de charger les transporteurs.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [status, page, reload]);
  async function verify() {
    if (!selected || mutation.current) return;
    mutation.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request('/carriers/' + selected.id + '/verify', {
        method: 'POST',
        body: JSON.stringify({ confirmed: true }),
      });
      if (mounted.current) {
        setSelected(null);
        setNotice('Transporteur vérifié. Il peut proposer ses offres.');
        setReload((n) => n + 1);
      }
    } catch (e) {
      if (mounted.current)
        setError((e as Error).message || 'Impossible de vérifier le transporteur. Réessayez.');
    } finally {
      mutation.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <main className="mobile-dashboard mx-auto max-w-6xl px-6 py-10">
      <h1 className="text-3xl font-bold">Administration</h1>
      <p className="mt-2">
        Vérifiez les informations des transporteurs avant de les autoriser à proposer des offres.
      </p>
      {notice && (
        <p role="status" className="mt-4">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4">
          {error}
        </p>
      )}
      {data && (
        <dl className="my-6 grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            ['À vérifier', data.summary.pending],
            ['Transporteurs vérifiés', data.summary.verified],
            ['Clients', data.summary.clients],
            ['Transports actifs', data.summary.activeTransports],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border p-4">
              <dt>{label}</dt>
              <dd className="text-2xl font-bold">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <AdminShipments />
      <section className="mt-6" aria-label="Gestion des transporteurs">
        <h2 className="text-xl font-semibold">Transporteurs</h2>
        <div className="my-4 flex flex-wrap items-center gap-3">
          <label>
            Afficher{' '}
            <select
              value={status}
              disabled={busy || !!selected}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
                setNotice('');
              }}
            >
              <option value="pending">À vérifier</option>
              <option value="verified">Vérifiés</option>
              <option value="all">Tous</option>
            </select>
          </label>
          <button
            className="rounded border px-4 py-2"
            disabled={busy || loading || !!selected}
            onClick={() => setReload((n) => n + 1)}
          >
            Actualiser l’administration
          </button>
        </div>
        {loading && <p role="status">Chargement…</p>}
        {data && !loading && (
          <>
            <p>{data.total} transporteur(s)</p>
            {!data.carriers.length && <p className="mt-4">Aucun transporteur dans cette liste.</p>}
            <ul className="mt-4 space-y-4">
              {data.carriers.map((carrier) => (
                <li key={carrier.id} className="rounded-xl border p-5 break-words">
                  <h3 className="text-lg font-semibold">{carrier.companyName}</h3>
                  <p>{carrier.isVerified ? 'Vérifié' : 'À vérifier'}</p>
                  <p>
                    {carrier.user.firstName} {carrier.user.lastName}
                  </p>
                  <p>
                    {carrier.user.email} · {carrier.user.phone}
                  </p>
                  <p>Numéro de licence déclaré : {carrier.licenseNumber}</p>
                  <details className="mt-3">
                    <summary>Véhicules ({carrier.vehicles.length})</summary>
                    {!carrier.vehicles.length && <p>Aucun véhicule enregistré.</p>}
                    <ul>
                      {carrier.vehicles.map((v) => (
                        <li key={v.id}>
                          {types[v.type] ?? v.type} · {v.plateNumber} · {v.capacityKg} kg ·{' '}
                          {v.volumeM3} m³ · {v.isActive ? 'Actif' : 'Inactif'}
                        </li>
                      ))}
                    </ul>
                  </details>
                  {!carrier.isVerified && (
                    <button
                      className="mt-4 rounded border px-4 py-2"
                      disabled={busy || !!selected}
                      onClick={() => {
                        setSelected(carrier);
                        setError('');
                        setNotice('');
                      }}
                    >
                      Vérifier ce transporteur
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <nav aria-label="Pages des transporteurs" className="mt-4 flex items-center gap-3">
              <button
                disabled={page === 1 || busy || !!selected}
                onClick={() => setPage((p) => p - 1)}
              >
                Précédent
              </button>
              <span>Page {page}</span>
              <button
                disabled={page * data.pageSize >= data.total || busy || !!selected}
                onClick={() => setPage((p) => p + 1)}
              >
                Suivant
              </button>
            </nav>
          </>
        )}
        {selected && (
          <section
            role="region"
            aria-label="Confirmation de vérification"
            className="mt-5 rounded-xl border p-5"
          >
            <h3 className="text-lg font-semibold">Vérifier {selected.companyName} ?</h3>
            <p>
              Confirmez uniquement après avoir contrôlé l’identité et la licence{' '}
              {selected.licenseNumber} du transporteur. Les informations affichées sont
              déclaratives.
            </p>
            <p>Cette validation lui permettra de proposer des offres aux clients.</p>
            <div className="mt-4 flex gap-3">
              <button disabled={busy} onClick={verify}>
                {busy ? 'Enregistrement…' : 'Confirmer la vérification'}
              </button>
              <button disabled={busy} onClick={() => setSelected(null)}>
                Annuler
              </button>
            </div>
          </section>
        )}
      </section>
    </main>
  );
}
