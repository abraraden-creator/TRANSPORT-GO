import { CarrierClientContact } from './CarrierClientContact';
import { ShipmentExtras } from './ClientTools';
import { useEffect, useRef, useState, type FormEvent } from 'react';
type Shipment = {
  id: string;
  requestCompanyName: string | null;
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
  status: string;
};
type Vehicle = { id: string; plateNumber: string; capacityKg: number; volumeM3: number };
const labels: Record<string, string> = {
  PENDING: 'À accepter ou refuser',
  QUOTED: 'À accepter ou refuser',
  ACCEPTED: 'Acceptée',
  IN_TRANSIT: 'En cours de mission',
  DELIVERED: 'Livrée',
  CANCELLED: 'Refusée',
};
async function api(path: string, options: RequestInit = {}) {
  const response = await fetch('/api/carrier' + path, {
    ...options,
    signal: options.signal ?? AbortSignal.timeout(20000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + (sessionStorage.getItem('transportgo-token') ?? ''),
    },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data)
    throw new Error(
      data?.error?.message ?? 'Accès impossible. Vérifiez votre connexion et actualisez.',
    );
  return data;
}
export function CompanyRequests({
  revision,
  onChanged,
  inline = false,
}: {
  revision: number;
  onChanged: () => void;
  inline?: boolean;
}) {
  const [opened, setOpened] = useState(inline);
  const [group, setGroup] = useState('waiting');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{
    shipments: Shipment[];
    vehicles: Vehicle[];
    isVerified: boolean;
    total?: number;
    hasMore?: boolean;
  } | null>(null);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [confirmation, setConfirmation] = useState<{
    id: string;
    action: 'accept' | 'refuse' | 'start' | 'deliver';
  } | null>(null);
  useEffect(() => {
    if (!opened) return;
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => controller.abort(), 20000);
    setLoading(true);
    setError('');
    setConfirmation(null);
    api(`/company-requests?group=${group}&page=${page}`, { signal: controller.signal })
      .then((result) => {
        if (active) {
          if (page > 1 && result.shipments.length === 0) setPage(page - 1);
          else setData(result);
        }
      })
      .catch((cause) => {
        if (active)
          setError(
            cause.name === 'AbortError' ? 'Chargement trop long. Réessayez.' : cause.message,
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
  }, [opened, revision, reload, group, page]);
  async function confirm(event: FormEvent<HTMLFormElement>, shipment: Shipment) {
    event.preventDefault();
    if (!confirmation || lock.current) return;
    const fields = new FormData(event.currentTarget);
    const action = confirmation.action;
    lock.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const decision = action === 'accept' || action === 'refuse';
      await api(`/shipments/${shipment.id}/${decision ? 'company-decision' : 'progress'}`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          ...(action === 'accept'
            ? { vehicleId: fields.get('vehicleId'), price: Number(fields.get('price')) }
            : {}),
        }),
      });
      setConfirmation(null);
      setReload((n) => n + 1);
      onChanged();
      setMessage(
        action === 'accept'
          ? 'Demande acceptée au prix convenu.'
          : action === 'refuse'
            ? 'Demande refusée.'
            : action === 'start'
              ? 'Mission en cours.'
              : 'Livraison confirmée.',
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Action impossible. Actualisez avant de réessayer.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="mt-4">
      {!inline && (
        <button
          type="button"
          aria-expanded={opened}
          onClick={() => setOpened(!opened)}
          className="rounded border px-4 py-3"
        >
          {opened ? 'Fermer les demandes entreprises' : 'Demandes des entreprises'}
        </button>
      )}
      {opened && (
        <>
          <p className="mt-2 text-sm text-slate-600">
            Traitez d’abord les demandes en attente, des plus anciennes aux plus récentes.
            Acceptez uniquement au prix déjà convenu avec l’entreprise.
          </p>
          <label className="mt-3 block">
            Afficher les demandes entreprises
            <select value={group} disabled={busy || loading}
              onChange={(event) => { setGroup(event.target.value); setPage(1); setData(null); setConfirmation(null); }}
              className="mt-1 block w-full rounded border p-3">
              <option value="waiting">À traiter</option>
              <option value="active">Missions en cours</option>
              <option value="history">Historique</option>
              <option value="all">Toutes les demandes</option>
            </select>
          </label>
          <button
            type="button"
            disabled={busy || loading}
            onClick={() => setReload((n) => n + 1)}
            className="mt-2 rounded border px-4 py-3"
          >
            Actualiser les demandes entreprises
          </button>
          {loading && (
            <p role="status" className="mt-3">
              Chargement des demandes entreprises…
            </p>
          )}
          {message && (
            <p role="status" className="mt-3 text-teal-800">
              {message}
            </p>
          )}
          {error && (
            <p role="alert" className="mt-3 text-red-700">
              {error}
            </p>
          )}
          {!loading && data?.shipments.length === 0 && (
            <p className="mt-3">{group === 'waiting' ? 'Aucune demande entreprise à traiter.'
              : group === 'active' ? 'Aucune mission entreprise en cours.'
                : 'Aucune demande entreprise dans cette vue.'}</p>
          )}
          {!loading && !error && data && (
            <div className="mt-3 flex flex-wrap items-center gap-3" aria-label="Pages des demandes entreprises">
              <span>{data.total ?? data.shipments.length} demande(s) · Page {page}</span>
              <button type="button" disabled={busy || page === 1} className="rounded border px-4 py-3 disabled:opacity-50"
                onClick={() => { setPage(page - 1); setData(null); }}>Page précédente</button>
              <button type="button" disabled={busy || !data.hasMore} className="rounded border px-4 py-3 disabled:opacity-50"
                onClick={() => { setPage(page + 1); setData(null); }}>Page suivante</button>
            </div>
          )}
          <ul className="mt-4 space-y-3">
            {data?.shipments.map((shipment) => {
              const suitable = data.vehicles.filter(
                (vehicle) =>
                  vehicle.capacityKg >= shipment.weightKg && vehicle.volumeM3 >= shipment.volumeM3,
              );
              const waiting = ['PENDING', 'QUOTED'].includes(shipment.status);
              return (
                <li key={shipment.id} className="rounded border p-4">
                  <h3 className="font-semibold">{shipment.requestCompanyName}</h3>
                  <p className="break-words">
                    {shipment.pickupAddress} → {shipment.dropoffAddress}
                  </p>
                  <p>
                    {new Intl.DateTimeFormat('fr-FR', {
                      dateStyle: 'medium',
                      timeZone: 'Africa/Djibouti',
                    }).format(new Date(shipment.pickupDate))}{' '}
                    ·{' '}
                    {shipment.status === 'CANCELLED' && shipment.cancelledByClient
                      ? 'Annulée par le client'
                      : (labels[shipment.status] ?? shipment.status)}
                  </p>
                  <ShipmentExtras shipment={shipment} />
                  {['ACCEPTED', 'IN_TRANSIT', 'DELIVERED'].includes(shipment.status) && (
                    <CarrierClientContact shipmentId={shipment.id} />
                  )}
                  <p className="mt-2 whitespace-pre-wrap break-words">
                    {shipment.description} · {shipment.weightKg} kg · {shipment.volumeM3} m³
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy || loading || !data.isVerified || !waiting || !suitable.length}
                      onClick={() => setConfirmation({ id: shipment.id, action: 'accept' })}
                      className="rounded bg-teal-700 px-4 py-3 text-white disabled:opacity-50"
                    >
                      Accepter
                    </button>
                    <button
                      type="button"
                      disabled={busy || loading || !data.isVerified || !waiting}
                      onClick={() => setConfirmation({ id: shipment.id, action: 'refuse' })}
                      className="rounded border px-4 py-3 disabled:opacity-50"
                    >
                      Refuser
                    </button>
                    <button
                      type="button"
                      disabled={
                        busy || loading || !data.isVerified || shipment.status !== 'ACCEPTED'
                      }
                      onClick={() => setConfirmation({ id: shipment.id, action: 'start' })}
                      className="rounded border px-4 py-3 disabled:opacity-50"
                    >
                      En cours de mission
                    </button>
                    {shipment.status === 'IN_TRANSIT' && (
                      <button
                        type="button"
                        disabled={busy || loading}
                        onClick={() => setConfirmation({ id: shipment.id, action: 'deliver' })}
                        className="rounded border px-4 py-3"
                      >
                        Confirmer la livraison
                      </button>
                    )}
                  </div>
                  {waiting && !suitable.length && (
                    <p className="mt-2 text-amber-800">
                      Ajoutez un véhicule actif adapté au chargement pour accepter.
                    </p>
                  )}
                  {confirmation?.id === shipment.id && (
                    <form onSubmit={(event) => confirm(event, shipment)} className="mt-4 space-y-3">
                      <fieldset disabled={busy} className="space-y-3">
                        {confirmation.action === 'accept' ? (
                          <>
                            <label className="block">
                              Véhicule
                              <select
                                name="vehicleId"
                                required
                                className="mt-1 block w-full rounded border p-3"
                              >
                                {suitable.map((vehicle) => (
                                  <option key={vehicle.id} value={vehicle.id}>
                                    {vehicle.plateNumber}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="block">
                              Prix convenu avec l’entreprise en DJF
                              <input
                                name="price"
                                type="number"
                                inputMode="numeric"
                                required
                                min={1}
                                max={9999999999}
                                step={1}
                                className="mt-1 block w-full rounded border p-3"
                              />
                            </label>
                          </>
                        ) : (
                          <p>
                            {confirmation.action === 'refuse'
                              ? 'Refuser cette demande ? Elle sera fermée et l’entreprise sera informée.'
                              : confirmation.action === 'start'
                                ? 'Confirmez après la prise en charge de la marchandise.'
                                : 'Confirmez uniquement après la remise de la marchandise au destinataire.'}
                          </p>
                        )}
                        <button className="rounded bg-teal-700 px-4 py-3 text-white">
                          {busy ? 'Enregistrement…' : 'Confirmer'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmation(null)}
                          className="ml-2 rounded border px-4 py-3"
                        >
                          Annuler
                        </button>
                      </fieldset>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
