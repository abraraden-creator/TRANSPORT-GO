import { useRef, useState, type FormEvent } from 'react';
export type ManagedVehicle = {
  id: string;
  plateNumber: string;
  type?: string;
  capacityKg: number;
  volumeM3: number;
  isActive?: boolean;
};
const types: Record<string, string> = {
  VAN: 'Fourgon / minibus',
  TRUCK_SMALL: 'Petit camion',
  TRUCK_MEDIUM: 'Camion moyen',
  TRUCK_LARGE: 'Grand camion',
  SEMI_TRAILER: 'Semi-remorque',
};
export function VehicleManager({
  vehicles,
  onSaved,
}: {
  vehicles: ManagedVehicle[];
  onSaved: (vehicle: ManagedVehicle) => void;
}) {
  const [editing, setEditing] = useState<ManagedVehicle | 'new' | null>(null);
  const [confirming, setConfirming] = useState<ManagedVehicle | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const busy = useRef(false);
  async function save(body: object, id?: string) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError('');
    setMessage('');
    try {
      const token = sessionStorage.getItem('transportgo-token');
      if (!token) throw new Error('Votre session a expiré. Reconnectez-vous.');
      const response = await fetch(`/api/carrier/vehicles${id ? `/${id}` : ''}`, {
        method: id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30000),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error?.message ?? 'Enregistrement impossible.');
      onSaved(data.vehicle);
      setEditing(null);
      setConfirming(null);
      setMessage('Véhicule enregistré.');
    } catch (cause) {
      setError(
        (cause instanceof Error ? cause.message : 'Le serveur ne répond pas.') +
          ' En cas de doute, actualisez les demandes avant de réessayer.',
      );
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void save(
      {
        type: data.get('type'),
        plateNumber: String(data.get('plateNumber')).trim(),
        capacityKg: Number(data.get('capacityKg')),
        volumeM3: Number(data.get('volumeM3')),
      },
      editing && editing !== 'new' ? editing.id : undefined,
    );
  }
  const vehicle = editing && editing !== 'new' ? editing : null;
  return (
    <div>
      <p className="mt-2 text-sm text-slate-600">
        Renseignez la charge utile et le volume disponibles pour vos marchandises.
      </p>
      {!vehicles.length && (
        <p className="mt-3">Aucun véhicule enregistré. Ajoutez votre premier véhicule.</p>
      )}
      <ul className="mt-4 space-y-3">
        {vehicles.map((item) => (
          <li key={item.id} className="rounded-xl border p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold">{item.plateNumber}</h3>
                <p>
                  {types[item.type ?? ''] ?? 'Véhicule'} · {item.capacityKg} kg · {item.volumeM3} m³
                </p>
                <span className="shipment-status">
                  {item.isActive === false ? 'Inactif' : 'Actif'}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    setEditing(item);
                    setConfirming(null);
                    setError('');
                    setMessage('');
                  }}
                  className="rounded border px-3 py-2"
                  aria-label={`Modifier ${item.plateNumber}`}
                >
                  Modifier
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    setConfirming(item);
                    setEditing(null);
                    setError('');
                    setMessage('');
                  }}
                  className="rounded border px-3 py-2"
                  aria-label={`${item.isActive === false ? 'Réactiver' : 'Désactiver'} ${item.plateNumber}`}
                >
                  {item.isActive === false ? 'Réactiver' : 'Désactiver'}
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {!editing && !confirming && (
        <button
          type="button"
          onClick={() => {
            setEditing('new');
            setError('');
            setMessage('');
          }}
          className="mt-4 rounded bg-teal-700 px-4 py-3 text-white"
        >
          Ajouter un véhicule
        </button>
      )}
      {confirming && (
        <div className="mt-4 rounded border p-4">
          <p>
            {confirming.isActive === false ? 'Réactiver' : 'Désactiver'} le véhicule{' '}
            {confirming.plateNumber} ?
          </p>
          <p className="text-sm text-slate-600">
            Un véhicule inactif ne peut plus être choisi pour de nouvelles offres. Son historique
            est conservé.
          </p>
          <button
            type="button"
            disabled={pending}
            onClick={() => void save({ isActive: confirming.isActive === false }, confirming.id)}
            className="mt-3 rounded bg-teal-700 px-4 py-2 text-white"
          >
            {pending ? 'Enregistrement…' : 'Confirmer'}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => setConfirming(null)}
            className="ml-3 rounded border px-4 py-2"
          >
            Annuler
          </button>
        </div>
      )}
      {editing && (
        <form
          key={vehicle?.id ?? 'new'}
          onSubmit={submit}
          className="mt-5 space-y-4 rounded-xl border p-5"
        >
          <h3 className="font-semibold">{vehicle ? 'Modifier le véhicule' : 'Nouveau véhicule'}</h3>
          <fieldset disabled={pending} className="space-y-4">
            <label className="block">
              Type de véhicule
              <select
                name="type"
                required
                defaultValue={vehicle?.type ?? 'VAN'}
                className="mt-1 w-full rounded border p-3"
              >
                {Object.entries(types).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              Immatriculation
              <input
                name="plateNumber"
                required
                minLength={2}
                maxLength={30}
                defaultValue={vehicle?.plateNumber ?? ''}
                className="mt-1 w-full rounded border p-3"
              />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                Charge utile en kg
                <input
                  name="capacityKg"
                  type="number"
                  required
                  min="0.01"
                  max="1000000"
                  step="0.01"
                  defaultValue={vehicle?.capacityKg ?? ''}
                  className="mt-1 w-full rounded border p-3"
                />
              </label>
              <label className="block">
                Volume disponible en m³
                <input
                  name="volumeM3"
                  type="number"
                  required
                  min="0.01"
                  max="10000"
                  step="0.01"
                  defaultValue={vehicle?.volumeM3 ?? ''}
                  className="mt-1 w-full rounded border p-3"
                />
              </label>
            </div>
            <p className="text-sm text-slate-600">
              Utilisez les capacités réelles de votre véhicule. La charge utile correspond au poids
              de marchandise autorisé, en tenant compte du conducteur et des équipements.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={pending}
                className="rounded bg-teal-700 px-4 py-3 text-white"
              >
                {pending ? 'Enregistrement…' : 'Enregistrer le véhicule'}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  setEditing(null);
                  setError('');
                }}
                className="rounded border px-4 py-3"
              >
                Annuler
              </button>
            </div>
          </fieldset>
        </form>
      )}
      {error && (
        <p role="alert" className="mt-3">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="mt-3 text-teal-800">
          {message}
        </p>
      )}
    </div>
  );
}
