import { useEffect, useRef, useState, type FormEvent } from 'react';
import './delivery-print.css';

export type Billing = {
  companyName: string;
  month: string;
  dueDate: string;
  paidAt: string | null;
};
type Entry = Billing & {
  shipmentId: string;
  shipment: {
    pickupAddress: string;
    dropoffAddress: string;
    pickupDate: string;
    acceptedQuote: { price: string; carrier: { companyName: string } };
  };
};
type Group = {
  companyKey: string;
  companyName: string;
  total: string;
  unpaid: string;
  entries: Entry[];
};
const today = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Djibouti',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
const money = (value: string) =>
  new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'DJF',
    maximumFractionDigits: 0,
  }).format(Number(value));
const day = (value: string) =>
  new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Djibouti', dateStyle: 'medium' }).format(
    new Date(value),
  );
function monthEnd(value: string) {
  const [year, month] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}
async function api(path: string, options: RequestInit = {}) {
  const response = await fetch(`/api/carrier${path}`, {
    ...options,
    signal: options.signal ?? AbortSignal.timeout(20000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sessionStorage.getItem('transportgo-token') ?? ''}`,
    },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data)
    throw new Error(
      response.status === 401 || response.status === 403
        ? 'Accès refusé. Vérifiez votre connexion.'
        : (data?.error?.message ??
            'Impossible de contacter le service. Actualisez avant de réessayer.'),
    );
  return data;
}

export function BillingAssignment({
  shipmentId,
  companyName,
  billing,
  cancelled,
  onSaved,
}: {
  shipmentId: string;
  companyName?: string;
  billing?: Billing | null;
  cancelled: boolean;
  onSaved: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [period, setPeriod] = useState(billing?.month ?? today().slice(0, 7));
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState('');
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await api(`/shipments/${shipmentId}/billing`, {
        method: 'PUT',
        body: JSON.stringify({
          companyName: fields.get('companyName'),
          month: period,
          dueDate: fields.get('dueDate'),
        }),
      });
      onSaved();
      setEditing(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Enregistrement impossible.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function remove() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await api(`/shipments/${shipmentId}/billing`, { method: 'DELETE' });
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Suppression impossible.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="mt-4 border-t pt-3">
      {billing ? (
        <p>
          Entreprise : {billing.companyName} · Relevé : {billing.month}
          <br />
          Échéance : {day(billing.dueDate)} ·{' '}
          {billing.paidAt ? `Payé le ${day(billing.paidAt)}` : 'À encaisser après livraison'}
        </p>
      ) : (
        <p className="text-slate-600">Paiement non renseigné.</p>
      )}
      {!cancelled && !billing?.paidAt && (
        <button
          type="button"
          className="mt-2 rounded border px-4 py-3"
          onClick={() => setEditing(!editing)}
        >
          {editing
            ? 'Fermer le paiement'
            : billing
              ? 'Modifier le paiement mensuel'
              : 'Paiement entreprise en fin de mois'}
        </button>
      )}
      {editing && (
        <form onSubmit={save} className="mt-3 space-y-3">
          <fieldset disabled={busy} className="space-y-3">
            <label className="block">
              Nom de l’entreprise
              <input
                name="companyName"
                required
                maxLength={160}
                defaultValue={billing?.companyName ?? companyName}
                className="mt-1 block w-full rounded border p-3"
              />
            </label>
            <p className="text-sm text-slate-600">
              Utilisez le même nom pour regrouper les livraisons d’une entreprise.
            </p>
            <label className="block">
              Mois du relevé
              <input
                type="month"
                required
                min="2000-01"
                max="2099-12"
                value={period}
                onChange={(e) => {
                  if (e.target.value) setPeriod(e.target.value);
                }}
                className="mt-1 block rounded border p-3"
              />
            </label>
            <label className="block">
              Date de paiement prévue
              <input
                key={period}
                type="date"
                name="dueDate"
                required
                min="2000-01-01"
                max="2099-12-31"
                defaultValue={
                  billing?.month === period ? billing.dueDate.slice(0, 10) : monthEnd(period)
                }
                className="mt-1 block rounded border p-3"
              />
            </label>
            <button className="rounded bg-teal-700 px-4 py-3 text-white">
              {busy ? 'Enregistrement…' : 'Enregistrer le paiement mensuel'}
            </button>
            {billing && (
              <button type="button" onClick={remove} className="ml-2 rounded border px-4 py-3">
                Retirer du relevé
              </button>
            )}
          </fieldset>
        </form>
      )}
      {error && (
        <p role="alert" className="mt-2 text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

export function MonthlyBilling({
  revision,
  onPaid,
  onPreview,
  noteOpen,
}: {
  revision: number;
  onPaid: () => void;
  onPreview: () => void;
  noteOpen: boolean;
}) {
  const [period, setPeriod] = useState(today().slice(0, 7));
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Group | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (noteOpen) setSelected(null);
  }, [noteOpen]);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => controller.abort(), 20000);
    setGroups(null);
    setSelected(null);
    setConfirming(null);
    setError('');
    setLoading(true);
    api(`/monthly-billing?month=${period}`, { signal: controller.signal })
      .then((data) => {
        if (active) setGroups(data.groups);
      })
      .catch((cause) => {
        if (active)
          setError(
            cause instanceof Error && cause.name !== 'AbortError'
              ? cause.message
              : 'Chargement impossible. Réessayez.',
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
  }, [period, revision, reload]);

  async function receive(event: FormEvent<HTMLFormElement>, group: Group) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await api('/monthly-payments', {
        method: 'POST',
        body: JSON.stringify({
          companyKey: group.companyKey,
          month: period,
          receivedOn: fields.get('receivedOn'),
          shipmentIds: group.entries.filter((e) => !e.paidAt).map((e) => e.shipmentId),
        }),
      });
      setConfirming(null);
      setSelected(null);
      setReload((n) => n + 1);
      onPaid();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Enregistrement impossible. Actualisez le relevé.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="monthly-billing-title" className="mt-6 border-t pt-5">
      <h3 id="monthly-billing-title" className="text-xl font-semibold">
        Règlements des entreprises
      </h3>
      <p className="mt-2 text-slate-600">
        Un relevé par entreprise et par mois. Seuls les transports livrés et ajoutés au paiement
        mensuel sont comptés. Le mois est celui choisi dans le carnet.
      </p>
      <label className="mt-3 block">
        Mois à consulter
        <input
          type="month"
          required
          min="2000-01"
          max="2099-12"
          value={period}
          disabled={busy}
          onChange={(e) => {
            if (e.target.value) setPeriod(e.target.value);
          }}
          className="mt-1 block rounded border p-3"
        />
      </label>
      <button
        type="button"
        disabled={busy || loading}
        onClick={() => setReload((n) => n + 1)}
        className="mt-3 rounded border px-4 py-3 disabled:opacity-50"
      >
        Actualiser les relevés
      </button>
      {loading && (
        <p role="status" className="mt-3">
          Chargement des relevés…
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-red-700">
          {error}
        </p>
      )}
      {groups?.length === 0 && <p className="mt-3">Aucune livraison d’entreprise pour ce mois.</p>}
      <ul className="mt-4 space-y-4">
        {groups?.map((group) => (
          <li key={group.companyKey} className="rounded border p-4">
            <h4 className="font-semibold">{group.companyName}</h4>
            <p>
              {group.entries.length} livraison(s) · Total : {money(group.total)}
            </p>
            <p>À encaisser : {money(group.unpaid)}</p>
            {Number(group.unpaid) === 0 && (
              <p className="font-medium text-teal-800">Relevé réglé</p>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                onPreview();
                setSelected(group);
              }}
              className="mt-3 rounded border px-4 py-3"
            >
              Voir le relevé mensuel
            </button>
            {Number(group.unpaid) > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setConfirming(group.companyKey);
                  setError('');
                }}
                className="mt-3 rounded border px-4 py-3"
              >
                Enregistrer le règlement reçu
              </button>
            )}
            {confirming === group.companyKey && (
              <form onSubmit={(e) => receive(e, group)} className="mt-4 space-y-3">
                <p>
                  Confirmez uniquement si vous avez reçu la totalité du solde de{' '}
                  {money(group.unpaid)} pour {group.companyName}.
                </p>
                <label className="block">
                  Date de réception du paiement
                  <input
                    type="date"
                    name="receivedOn"
                    required
                    max={today()}
                    min="2000-01-01"
                    defaultValue={today()}
                    disabled={busy}
                    className="mt-1 block rounded border p-3"
                  />
                </label>
                <button disabled={busy} className="rounded bg-teal-700 px-4 py-3 text-white">
                  {busy ? 'Enregistrement…' : 'Confirmer le paiement reçu'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirming(null)}
                  className="ml-2 rounded border px-4 py-3"
                >
                  Annuler
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>
      {selected && (
        <>
          <button
            type="button"
            onClick={() => window.print()}
            className="mt-4 rounded bg-teal-700 px-4 py-3 text-white"
          >
            Imprimer le relevé / PDF
          </button>
          <button
            type="button"
            onClick={() => setSelected(null)}
            className="ml-2 rounded border px-4 py-3"
          >
            Fermer le relevé
          </button>
          <article id="monthly-statement" className="mt-4 space-y-4 rounded border bg-white p-5">
            <h2 className="text-2xl font-bold">TransportGo — Relevé mensuel</h2>
            <p>Transporteur : {selected.entries[0]?.shipment.acceptedQuote.carrier.companyName}</p>
            <p>
              Entreprise : {selected.companyName}
              <br />
              Mois : {period}
              <br />
              Édité le : {day(today())}
            </p>
            <p>Récapitulatif des livraisons et des paiements enregistrés.</p>
            <ol className="space-y-3">
              {selected.entries.map((entry) => (
                <li key={entry.shipmentId} className="border-b pb-3 break-words">
                  <p>Référence : {entry.shipmentId}</p>
                  <p>
                    Départ prévu : {day(entry.shipment.pickupDate)} · {entry.shipment.pickupAddress}{' '}
                    → {entry.shipment.dropoffAddress}
                  </p>
                  <p>
                    {money(entry.shipment.acceptedQuote.price)} · Échéance : {day(entry.dueDate)}
                  </p>
                  <p>{entry.paidAt ? `Payé le ${day(entry.paidAt)}` : 'À encaisser'}</p>
                </li>
              ))}
            </ol>
            <p className="font-bold">
              Total : {money(selected.total)}
              <br />
              Solde à encaisser : {money(selected.unpaid)}
            </p>
          </article>
        </>
      )}
    </section>
  );
}
