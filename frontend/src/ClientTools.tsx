import { useEffect, useRef, useState, type FormEvent } from 'react';

export type ClientShipment = {
  id: string;
  recipientCarrierId?: string | null;
  pickupAddress: string;
  dropoffAddress: string;
  pickupDate: string;
  pickupTimeStart?: string | null;
  pickupTimeEnd?: string | null;
  weightKg: number;
  volumeM3: number;
  description: string;
  cargoPhoto?: string | null;
  cancelledByClient?: boolean;
  updatedAt?: string;
  status: string;
};
export async function clientApi(path: string, options: RequestInit = {}) {
  const response = await fetch('/api/shipments' + path, {
    ...options,
    signal: options.signal ?? AbortSignal.timeout(20000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + (sessionStorage.getItem('transportgo-token') ?? ''),
    },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data)
    throw new Error(data?.error?.message ?? 'Service indisponible. Réessayez.');
  return data;
}
const inputClass = 'mt-1 block w-full rounded border p-3';
const dateText = (value: string) =>
  new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Djibouti', dateStyle: 'medium' }).format(
    new Date(value),
  );
const money = (value: string, currency: string) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency, maximumFractionDigits: 0 }).format(
    Number(value),
  );
export function ShipmentExtras({
  shipment,
}: {
  shipment: Pick<ClientShipment, 'pickupTimeStart' | 'pickupTimeEnd' | 'cargoPhoto'>;
}) {
  return (
    <>
      {shipment.pickupTimeStart && shipment.pickupTimeEnd && (
        <p className="mt-2">
          Créneau souhaité : {shipment.pickupTimeStart}–{shipment.pickupTimeEnd} (heure de Djibouti)
        </p>
      )}
      {shipment.cargoPhoto && (
        <details className="mt-2">
          <summary className="cursor-pointer py-2">Photo du chargement</summary>
          <img
            src={shipment.cargoPhoto}
            alt="Chargement fourni par le client"
            className="mt-2 max-h-72 max-w-full rounded object-contain"
          />
        </details>
      )}
    </>
  );
}
export function CargoHelp({
  photo,
  onPhoto,
  onBusy,
  onVolume,
  initialStart = '',
  initialEnd = '',
}: {
  photo: string | null;
  onPhoto: (photo: string | null) => void;
  onBusy: (busy: boolean) => void;
  onVolume: (volume: string) => void;
  initialStart?: string;
  initialEnd?: string;
}) {
  const [dimensions, setDimensions] = useState({ length: '', width: '', height: '', count: '1' });
  const [error, setError] = useState('');
  const photoGeneration = useRef(0);
  useEffect(
    () => () => {
      photoGeneration.current++;
    },
    [],
  );
  async function choosePhoto(file?: File) {
    const generation = ++photoGeneration.current;
    setError('');
    if (!file) {
      onPhoto(null);
      onBusy(false);
      return;
    }
    if (
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      file.size > 10 * 1024 * 1024
    ) {
      setError('Choisissez une photo JPG, PNG ou WebP de moins de 10 Mo.');
      onPhoto(null);
      onBusy(false);
      return;
    }
    onBusy(true);
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const ratio = Math.min(1, 800 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * ratio));
      canvas.height = Math.max(1, Math.round(img.height * ratio));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Traitement photo indisponible.');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(img, 0, 0, canvas.width, canvas.height);
      let result = canvas.toDataURL('image/jpeg', 0.65);
      if (result.length > 160000) result = canvas.toDataURL('image/jpeg', 0.35);
      if (result.length > 160000)
        throw new Error('Cette photo reste trop volumineuse. Essayez une photo plus simple.');
      if (generation === photoGeneration.current) onPhoto(result);
    } catch (cause) {
      if (generation === photoGeneration.current) {
        onPhoto(null);
        setError(cause instanceof Error ? cause.message : 'Photo illisible.');
      }
    } finally {
      URL.revokeObjectURL(url);
      if (generation === photoGeneration.current) onBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <details className="rounded border bg-slate-50 p-3">
        <summary className="cursor-pointer py-2 font-medium">
          Aide pour estimer mon chargement
        </summary>
        <p className="mt-2 text-sm">
          Poids : additionnez le poids indiqué sur les emballages, ou utilisez une balance. Le
          transporteur vérifiera que son véhicule convient. Les valeurs restent des estimations.
        </p>
        <p className="mt-2 text-sm">
          Pour des objets de mêmes dimensions, calculez leur volume avec leurs mesures réelles, en
          centimètres.
        </p>
        <div className="mt-2 grid grid-cols-2 gap-3">
          {(
            [
              ['length', 'Longueur (cm)'],
              ['width', 'Largeur (cm)'],
              ['height', 'Hauteur (cm)'],
              ['count', 'Nombre d’objets identiques'],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                type="number"
                min={key === 'count' ? 1 : 0.1}
                step={key === 'count' ? 1 : 0.1}
                max={key === 'count' ? 10000 : 10000}
                value={dimensions[key]}
                onChange={(e) => setDimensions({ ...dimensions, [key]: e.target.value })}
                className={inputClass}
              />
            </label>
          ))}
        </div>
        <button
          type="button"
          className="mt-3 rounded border px-4 py-3"
          onClick={() => {
            const values = Object.values(dimensions).map(Number);
            const volume =
              (Number(dimensions.length) *
                Number(dimensions.width) *
                Number(dimensions.height) *
                Number(dimensions.count)) /
              1000000;
            if (
              values.some((v) => !Number.isFinite(v) || v <= 0) ||
              !Number.isInteger(Number(dimensions.count)) ||
              volume > 10000
            ) {
              setError('Renseignez des dimensions positives et un nombre entier d’objets.');
              return;
            }
            onVolume(String(Math.max(0.01, Math.ceil(volume * 100) / 100)));
            setError('');
          }}
        >
          Utiliser ce volume estimé
        </button>
      </details>
      <div>
        <p className="font-medium">Créneau de départ souhaité (facultatif)</p>
        <p className="text-sm text-slate-600">
          Heure de Djibouti. Laissez les deux champs vides si vous êtes flexible. À confirmer avec
          le transporteur.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <label>
            À partir de
            <input
              name="pickupTimeStart"
              type="time"
              defaultValue={initialStart}
              className={inputClass}
            />
          </label>
          <label>
            Jusqu’à
            <input
              name="pickupTimeEnd"
              type="time"
              defaultValue={initialEnd}
              className={inputClass}
            />
          </label>
        </div>
      </div>
      <label className="block">
        Photo du chargement (facultative)
        <input
          type="file"
          aria-label="Photo du chargement (facultative)"
          accept="image/jpeg,image/png,image/webp"
          className={inputClass}
          onChange={(event) => void choosePhoto(event.target.files?.[0])}
        />
        <span className="text-sm text-slate-600">
          Photo visible par les transporteurs pouvant consulter votre demande. Évitez d’y montrer
          des personnes ou des documents privés.
        </span>
      </label>
      {photo && (
        <div>
          <img
            src={photo}
            alt="Aperçu de votre chargement"
            className="max-h-48 max-w-full rounded"
          />
          <button
            type="button"
            className="mt-2 rounded border px-4 py-3"
            onClick={() => {
              photoGeneration.current++;
              onPhoto(null);
              onBusy(false);
            }}
          >
            Retirer la photo
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

type Address = { id: string; label: string; address: string };
export function SavedAddresses({
  onUse,
}: {
  onUse: (field: 'pickupAddress' | 'dropoffAddress', value: string) => void;
}) {
  const [opened, setOpened] = useState(false),
    [addresses, setAddresses] = useState<Address[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [remove, setRemove] = useState<string | null>(null);
  const lock = useRef(false);
  useEffect(() => {
    if (!opened) return;
    const controller = new AbortController();
    setError('');
    setBusy(true);
    clientApi('/addresses', { signal: controller.signal })
      .then((data) => setAddresses(data.addresses))
      .catch((cause) => {
        if (!controller.signal.aborted) setError(cause.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [opened]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || busy) return;
    lock.current = true;
    const form = event.currentTarget,
      fields = new FormData(form);
    setBusy(true);
    setError('');
    try {
      const data = await clientApi('/addresses', {
        method: 'POST',
        body: JSON.stringify({ label: fields.get('label'), address: fields.get('address') }),
      });
      setAddresses((current) => [...current, data.address]);
      form.reset();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="mb-4">
      <button
        type="button"
        aria-expanded={opened}
        onClick={() => setOpened(!opened)}
        className="rounded border px-4 py-3"
      >
        Mes adresses habituelles
      </button>
      {opened && (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-slate-600">
            Ces adresses sont privées à votre compte. Jusqu’à 30 adresses.
          </p>
          <form onSubmit={save} className="space-y-3">
            <fieldset disabled={busy}>
              <label>
                Nom de l’adresse
                <input
                  name="label"
                  required
                  maxLength={80}
                  placeholder="Exemple : Dépôt"
                  className={inputClass}
                />
              </label>
              <label>
                Adresse à enregistrer
                <input
                  name="address"
                  required
                  minLength={3}
                  maxLength={300}
                  className={inputClass}
                />
              </label>
              <button className="mt-3 rounded border px-4 py-3">Enregistrer l’adresse</button>
            </fieldset>
          </form>
          {busy && <p role="status">Chargement…</p>}
          {error && (
            <p role="alert" className="text-red-700">
              {error}
            </p>
          )}
          {!busy && !addresses.length && <p>Aucune adresse enregistrée.</p>}
          <ul className="space-y-3">
            {addresses.map((address) => (
              <li key={address.id} className="rounded border p-3">
                <strong>{address.label}</strong>
                <p>{address.address}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    className="rounded border px-4 py-3"
                    onClick={() => onUse('pickupAddress', address.address)}
                  >
                    Utiliser au départ
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className="rounded border px-4 py-3"
                    onClick={() => onUse('dropoffAddress', address.address)}
                  >
                    Utiliser à l’arrivée
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className="rounded border px-4 py-3"
                    onClick={() => setRemove(address.id)}
                  >
                    Supprimer
                  </button>
                </div>
                {remove === address.id && (
                  <div className="mt-2">
                    <p>Supprimer cette adresse enregistrée ? Vos transports sont conservés.</p>
                    <button
                      type="button"
                      disabled={busy}
                      className="rounded border px-4 py-3"
                      onClick={async () => {
                        if (lock.current) return;
                        lock.current = true;
                        setBusy(true);
                        setError('');
                        try {
                          await clientApi('/addresses/' + address.id, { method: 'DELETE' });
                          setAddresses((current) =>
                            current.filter((item) => item.id !== address.id),
                          );
                          setRemove(null);
                        } catch (cause) {
                          setError((cause as Error).message);
                        } finally {
                          lock.current = false;
                          setBusy(false);
                        }
                      }}
                    >
                      Confirmer la suppression
                    </button>
                    <button
                      type="button"
                      className="ml-2 rounded border px-4 py-3"
                      onClick={() => setRemove(null)}
                    >
                      Conserver
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function ClientShipmentActions({
  shipment,
  onSaved,
  onRepeat,
}: {
  shipment: ClientShipment;
  onSaved: (shipment: ClientShipment) => void;
  onRepeat: () => void;
}) {
  const [action, setAction] = useState<'edit' | 'cancel' | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [photo, setPhoto] = useState<string | null>(shipment.cargoPhoto ?? null),
    [photoBusy, setPhotoBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null),
    lock = useRef(false);
  const editable = ['PENDING', 'QUOTED'].includes(shipment.status);
  useEffect(() => {
    setAction(null);
    setError('');
    setPhoto(shipment.cargoPhoto ?? null);
  }, [shipment.updatedAt, shipment.status, shipment.cargoPhoto]);
  async function send(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (lock.current || photoBusy) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      let body: object = { version: shipment.updatedAt };
      if (action === 'edit' && form.current) {
        const fields = new FormData(form.current);
        body = {
          ...body,
          shipment: {
            ...(shipment.recipientCarrierId
              ? { recipientCarrierId: shipment.recipientCarrierId }
              : {}),
            pickupAddress: fields.get('pickupAddress'),
            dropoffAddress: fields.get('dropoffAddress'),
            pickupDate: fields.get('pickupDate'),
            weightKg: Number(fields.get('weightKg')),
            volumeM3: Number(fields.get('volumeM3')),
            description: fields.get('description'),
            pickupTimeStart: fields.get('pickupTimeStart') || null,
            pickupTimeEnd: fields.get('pickupTimeEnd') || null,
            cargoPhoto: photo,
          },
        };
      }
      const data = await clientApi('/' + shipment.id + (action === 'cancel' ? '/cancel' : ''), {
        method: action === 'cancel' ? 'POST' : 'PATCH',
        body: JSON.stringify(body),
      });
      setAction(null);
      onSaved(data.shipment);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="mt-4">
      <div className="flex flex-wrap gap-2">
        {editable && (
          <>
            <button
              type="button"
              disabled={busy}
              className="rounded border px-4 py-3"
              onClick={() => {
                setAction('edit');
                setError('');
              }}
            >
              Modifier ma demande
            </button>
            <button
              type="button"
              disabled={busy}
              className="rounded border px-4 py-3"
              onClick={() => {
                setAction('cancel');
                setError('');
              }}
            >
              Annuler ma demande
            </button>
          </>
        )}
        <button
          type="button"
          disabled={busy}
          className="rounded border px-4 py-3"
          onClick={onRepeat}
        >
          Refaire ce transport
        </button>
      </div>
      {action === 'edit' && (
        <form ref={form} onSubmit={send} className="mt-3 space-y-3 rounded border p-4">
          <p className="text-amber-800">
            Après modification, les anciennes offres seront invalidées. Les transporteurs devront
            proposer un nouveau prix.
          </p>
          <fieldset disabled={busy || photoBusy} className="space-y-3">
            <label className="block">
              Nouveau départ
              <input
                name="pickupAddress"
                defaultValue={shipment.pickupAddress}
                required
                minLength={3}
                maxLength={300}
                className={inputClass}
              />
            </label>
            <label className="block">
              Nouvelle destination
              <input
                name="dropoffAddress"
                defaultValue={shipment.dropoffAddress}
                required
                minLength={3}
                maxLength={300}
                className={inputClass}
              />
            </label>
            <label className="block">
              Nouvelle date
              <input
                name="pickupDate"
                type="date"
                required
                defaultValue={new Intl.DateTimeFormat('en-CA', {
                  timeZone: 'Africa/Djibouti',
                  year: 'numeric',
                  month: '2-digit',
                  day: '2-digit',
                }).format(new Date(shipment.pickupDate))}
                className={inputClass}
              />
            </label>
            <label className="block">
              Poids estimé (kg)
              <input
                name="weightKg"
                type="number"
                inputMode="decimal"
                min="0.01"
                max="1000000"
                step="0.01"
                required
                defaultValue={shipment.weightKg}
                className={inputClass}
              />
            </label>
            <label className="block">
              Volume estimé (m³)
              <input
                name="volumeM3"
                type="number"
                inputMode="decimal"
                min="0.01"
                max="10000"
                step="0.01"
                required
                defaultValue={shipment.volumeM3}
                className={inputClass}
              />
            </label>
            <label className="block">
              Marchandises
              <textarea
                name="description"
                minLength={3}
                maxLength={2000}
                required
                defaultValue={shipment.description}
                className={inputClass}
              />
            </label>
            <CargoHelp
              photo={photo}
              onPhoto={setPhoto}
              onBusy={setPhotoBusy}
              initialStart={shipment.pickupTimeStart ?? ''}
              initialEnd={shipment.pickupTimeEnd ?? ''}
              onVolume={(volume) => {
                const input = form.current?.elements.namedItem('volumeM3');
                if (input instanceof HTMLInputElement) input.value = volume;
              }}
            />
            <button type="submit" className="rounded bg-teal-700 px-4 py-3 text-white">
              {busy ? 'Enregistrement…' : 'Confirmer la modification'}
            </button>
          </fieldset>
        </form>
      )}
      {action === 'cancel' && (
        <div className="mt-3 rounded border p-4">
          <p>
            Annuler cette demande ? Les offres seront fermées et les transporteurs concernés seront
            informés.
          </p>
          <button
            type="button"
            disabled={busy}
            className="mt-2 rounded border px-4 py-3"
            onClick={() => void send()}
          >
            {busy ? 'Annulation…' : 'Confirmer l’annulation'}
          </button>
        </div>
      )}
      {action && (
        <button
          type="button"
          disabled={busy}
          className="mt-2 rounded border px-4 py-3"
          onClick={() => setAction(null)}
        >
          Fermer sans enregistrer
        </button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

export function AssignedContact({ shipmentId }: { shipmentId: string }) {
  const [contact, setContact] = useState<{ name: string; phone: string } | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const digits = contact?.phone.replace(/\D/g, '') ?? '';
  const number = digits.length === 8 ? '253' + digits : digits;
  return (
    <div className="mt-3">
      <button
        type="button"
        disabled={busy}
        className="rounded border px-4 py-3"
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            setContact(await clientApi('/' + shipmentId + '/contact'));
          } catch (cause) {
            setError((cause as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        Contacter mon transporteur
      </button>
      {contact && (
        <div className="mt-2">
          <p>
            {contact.name} · {contact.phone}
          </p>
          {/^\d{8,15}$/.test(number) ? (
            <div className="mt-2 flex flex-wrap gap-3">
              <a className="rounded border px-4 py-3" href={'tel:+' + number}>
                Appeler
              </a>
              <a
                className="rounded border px-4 py-3"
                href={'https://wa.me/' + number}
                target="_blank"
                rel="noreferrer"
              >
                Ouvrir WhatsApp
              </a>
            </div>
          ) : (
            <p>Numéro à confirmer auprès du transporteur.</p>
          )}
          <p className="mt-2 text-sm text-slate-600">
            WhatsApp ouvre une conversation sans envoyer de message. La disponibilité du
            transporteur sur WhatsApp n’est pas garantie.
          </p>
        </div>
      )}
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

type Statement = {
  shipments: {
    id: string;
    pickupAddress: string;
    dropoffAddress: string;
    pickupDate: string;
    status: string;
    acceptedQuote: { price: string; currency: string };
    billing: { companyName: string; dueDate: string; paidAt: string | null };
  }[];
  totals: { currency: string; delivered: string; paid: string; unpaid: string }[];
};
export function ClientStatement() {
  const [opened, setOpened] = useState(false),
    [month, setMonth] = useState(
      new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Africa/Djibouti',
        year: 'numeric',
        month: '2-digit',
      })
        .format(new Date())
        .slice(0, 7),
    );
  const [data, setData] = useState<Statement | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [reload, setReload] = useState(0);
  useEffect(() => {
    if (!opened) return;
    const controller = new AbortController();
    setBusy(true);
    setError('');
    setData(null);
    clientApi('/monthly-statement?month=' + encodeURIComponent(month), {
      signal: controller.signal,
    })
      .then(setData)
      .catch((cause) => {
        if (!controller.signal.aborted) setError(cause.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [opened, month, reload]);
  return (
    <section className="mt-8 rounded-xl border p-5">
      <h2 className="text-xl font-semibold">Mon relevé entreprise</h2>
      <p className="mt-2 text-slate-600">
        Vos seuls transports configurés en paiement mensuel par le transporteur. Les montants à
        régler concernent les livraisons terminées ; ce relevé ne déclenche aucun paiement.
      </p>
      <button
        type="button"
        aria-expanded={opened}
        onClick={() => setOpened(!opened)}
        className="mt-3 rounded border px-4 py-3"
      >
        {opened ? 'Fermer mon relevé' : 'Consulter mon relevé mensuel'}
      </button>
      {opened && (
        <div className="mt-3 space-y-3">
          <label>
            Mois du relevé
            <input
              type="month"
              value={month}
              min="2000-01"
              max="2099-12"
              onChange={(event) => {
                if (event.target.value) setMonth(event.target.value);
              }}
              className={inputClass}
            />
          </label>
          <button
            type="button"
            disabled={busy}
            className="rounded border px-4 py-3"
            onClick={() => setReload((n) => n + 1)}
          >
            Actualiser mon relevé
          </button>
          {busy && <p role="status">Chargement du relevé…</p>}
          {error && (
            <p role="alert" className="text-red-700">
              {error}
            </p>
          )}
          {data && (
            <>
              {data.totals.map((total) => (
                <dl key={total.currency} className="rounded bg-slate-50 p-3">
                  <dt>Total livré</dt>
                  <dd>{money(total.delivered, total.currency)}</dd>
                  <dt>Déjà réglé, selon le transporteur</dt>
                  <dd>{money(total.paid, total.currency)}</dd>
                  <dt>Reste à régler sur les livraisons</dt>
                  <dd>{money(total.unpaid, total.currency)}</dd>
                </dl>
              ))}
              {!data.shipments.length && <p>Aucun transport en paiement mensuel pour ce mois.</p>}
              <ul className="space-y-3">
                {data.shipments.map((row) => (
                  <li key={row.id} className="rounded border p-3">
                    <strong>
                      {row.pickupAddress} → {row.dropoffAddress}
                    </strong>
                    <p>
                      {row.billing.companyName} · Départ : {dateText(row.pickupDate)}
                    </p>
                    <p>
                      {money(row.acceptedQuote.price, row.acceptedQuote.currency)} ·{' '}
                      {row.status === 'DELIVERED'
                        ? 'Livré'
                        : row.status === 'IN_TRANSIT'
                          ? 'En cours'
                          : 'À réaliser'}
                    </p>
                    <p>Échéance : {dateText(row.billing.dueDate)}</p>
                    <p>
                      {row.billing.paidAt
                        ? 'Règlement enregistré le ' + dateText(row.billing.paidAt)
                        : row.status === 'DELIVERED'
                          ? 'Règlement non encore enregistré'
                          : 'À réaliser, exclu du reste à régler'}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
