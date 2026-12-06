import { useEffect, useRef, useState } from 'react';

type Offer = {
  id: string;
  price: string;
  currency: string;
  status: string;
  message: string | null;
  carrier: { companyName: string; isVerified: boolean };
  vehicle: { type: string; capacityKg: number; volumeM3: number };
};
export type ShipmentUpdate = { id: string; status: string; acceptedQuoteId?: string | null };
const statuses: Record<string, string> = {
  PENDING: 'En attente',
  ACCEPTED: 'Acceptée',
  REJECTED: 'Refusée',
  INVALIDATED: 'Demande modifiée : ancienne offre invalidée',
};
const money = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'DJF',
  maximumFractionDigits: 0,
});

export function ShipmentOffers({
  shipmentId,
  shipmentStatus = 'QUOTED',
  onShipmentChange,
}: {
  shipmentId: string;
  shipmentStatus?: string;
  onShipmentChange?: (shipment: ShipmentUpdate) => void;
}) {
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [currentStatus, setCurrentStatus] = useState(shipmentStatus);
  const [loading, setLoading] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const controller = useRef<AbortController | null>(null);
  const acceptController = useRef<AbortController | null>(null);
  useEffect(() => {
    setCurrentStatus(shipmentStatus);
  }, [shipmentStatus]);
  useEffect(
    () => () => {
      controller.current?.abort();
      controller.current = null;
      acceptController.current?.abort();
      acceptController.current = null;
    },
    [],
  );

  async function load() {
    if (controller.current || acceptController.current) return;
    const current = new AbortController();
    controller.current = current;
    const timer = setTimeout(() => current.abort(), 20000);
    setLoading(true);
    setError('');
    setSelected(null);
    try {
      const token = sessionStorage.getItem('transportgo-token');
      if (!token) throw new Error('Reconnectez-vous pour consulter les offres.');
      const response = await fetch(`/api/shipments/${shipmentId}/quotes`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: current.signal,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(data?.error?.message ?? 'Impossible de charger les offres.');
      if (controller.current === current) {
        setOffers(data.quotes);
        if (data.shipment) {
          setCurrentStatus(data.shipment.status);
          onShipmentChange?.(data.shipment);
        }
      }
    } catch (cause) {
      if (controller.current === current)
        setError(
          current.signal.aborted
            ? 'Le serveur met trop de temps à répondre. Réessayez.'
            : cause instanceof Error
              ? cause.message
              : 'Impossible de charger les offres.',
        );
    } finally {
      clearTimeout(timer);
      if (controller.current === current) {
        controller.current = null;
        setLoading(false);
      }
    }
  }

  async function accept(offerId: string) {
    if (acceptController.current || controller.current) return;
    const current = new AbortController();
    acceptController.current = current;
    const timer = setTimeout(() => current.abort(), 30000);
    setAccepting(true);
    setError('');
    setMessage('');
    try {
      const token = sessionStorage.getItem('transportgo-token');
      if (!token) throw new Error('Reconnectez-vous avant d’accepter une offre.');
      const response = await fetch(`/api/shipments/${shipmentId}/quotes/${offerId}/accept`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: '{}',
        signal: current.signal,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(data?.error?.message ?? 'Impossible d’accepter cette offre.');
      if (acceptController.current === current) {
        setOffers(
          (previous) =>
            previous?.map((offer) => ({
              ...offer,
              status:
                offer.id === data.shipment.acceptedQuoteId
                  ? 'ACCEPTED'
                  : offer.status === 'PENDING'
                    ? 'REJECTED'
                    : offer.status,
            })) ?? null,
        );
        setCurrentStatus(data.shipment.status);
        setSelected(null);
        setMessage('Offre acceptée. Votre transport est attribué au transporteur choisi.');
        onShipmentChange?.(data.shipment);
      }
    } catch (cause) {
      if (acceptController.current === current)
        setError(
          current.signal.aborted || !(cause instanceof Error) || cause instanceof TypeError
            ? 'L’acceptation n’a pas pu être confirmée. Actualisez les offres avant de réessayer.'
            : cause.message,
        );
    } finally {
      clearTimeout(timer);
      if (acceptController.current === current) {
        acceptController.current = null;
        setAccepting(false);
      }
    }
  }

  const open =
    ['PENDING', 'QUOTED'].includes(currentStatus) &&
    !offers?.some((offer) => offer.status === 'ACCEPTED');
  return (
    <div className="mt-4 border-t pt-4">
      <button
        type="button"
        onClick={() => void load()}
        disabled={loading || accepting}
        className="rounded border px-4 py-2 disabled:opacity-50"
      >
        {loading ? 'Chargement des offres…' : offers ? 'Actualiser les offres' : 'Voir les offres'}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-red-700">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="mt-3 text-teal-800">
          {message}
        </p>
      )}
      {offers?.length === 0 && (
        <p className="mt-3 text-slate-600">Aucune offre reçue pour cette demande.</p>
      )}
      {offers && offers.length > 0 && (
        <ul className="mt-3 space-y-3">
          {offers.map((offer) => (
            <li key={offer.id} className="rounded border bg-slate-50 p-4">
              <h4 className="font-semibold">
                {offer.carrier.companyName} — {money.format(Number(offer.price))}
              </h4>
              <p className="text-sm">
                {offer.carrier.isVerified ? 'Transporteur vérifié' : 'Transporteur non vérifié'} ·{' '}
                {statuses[offer.status] ?? offer.status}
              </p>
              <p className="mt-1 text-sm">
                Véhicule : {offer.vehicle.capacityKg} kg · {offer.vehicle.volumeM3} m³
              </p>
              {offer.message && (
                <p className="mt-2 whitespace-pre-wrap break-words">{offer.message}</p>
              )}
              {open &&
                offer.status === 'PENDING' &&
                offer.carrier.isVerified &&
                (selected === offer.id ? (
                  <div className="mt-3 rounded border border-teal-700 p-3">
                    <p>
                      Confirmer l’offre de {offer.carrier.companyName} pour{' '}
                      {money.format(Number(offer.price))} ? Les autres offres seront refusées.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-3">
                      <button
                        type="button"
                        onClick={() => void accept(offer.id)}
                        disabled={accepting || loading}
                        className="rounded bg-teal-700 px-4 py-2 text-white disabled:opacity-50"
                      >
                        {accepting ? 'Acceptation en cours…' : 'Confirmer l’acceptation'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelected(null)}
                        disabled={accepting}
                        className="rounded border px-4 py-2 disabled:opacity-50"
                      >
                        Annuler
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(offer.id);
                      setError('');
                    }}
                    disabled={accepting || loading}
                    className="mt-3 rounded bg-teal-700 px-4 py-2 text-white disabled:opacity-50"
                  >
                    Accepter cette offre
                  </button>
                ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
