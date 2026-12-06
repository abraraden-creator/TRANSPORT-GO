import { useEffect, useRef, useState, type FormEvent } from 'react';

async function request(path: string, options: RequestInit = {}) {
  const response = await fetch(path, {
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
        ? 'Accès refusé. Vérifiez votre connexion et votre profil.'
        : (data?.error?.message ?? 'Service indisponible. Actualisez avant de réessayer.'),
    );
  return data;
}
function companyUrl(id: string) {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('entreprise', id);
  return url.toString();
}
type Client = { id: string; email: string | null; companyName: string; acceptedAt: string | null };
export type Connection = { carrierProfileId: string; companyName: string; carrierName: string };
export type Invitation = { id: string; companyName: string; carrierName: string };

export function ExclusiveClients({
  verified,
  embedded = false,
  inline = false,
}: {
  verified: boolean;
  embedded?: boolean;
  inline?: boolean;
}) {
  const Container = embedded ? 'div' : 'section';
  const [opened, setOpened] = useState(inline);
  const [clients, setClients] = useState<Client[]>([]);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);
  useEffect(() => {
    if (!opened) return;
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => controller.abort(), 20000);
    setLoading(true);
    setError('');
    request('/api/carrier/clients', { signal: controller.signal })
      .then((data) => {
        if (active) setClients(data.clients);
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
  }, [opened, reload]);
  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    lock.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await request('/api/carrier/clients', {
        method: 'POST',
        body: JSON.stringify({
          companyName: fields.get('companyName'),
        }),
      });
      form.reset();
      setReload((n) => n + 1);
      setMessage(
        'Entreprise ajoutée. Vous pouvez lui transmettre son lien client privé pour recevoir ses demandes.',
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Enregistrement impossible.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function remove(id: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await request(`/api/carrier/clients/${id}`, { method: 'DELETE' });
      setClients((current) => current.filter((client) => client.id !== id));
      setRemoving(null);
      setMessage('Autorisation retirée. Les demandes déjà envoyées restent privées et conservées.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Retrait impossible.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Container
      id="exclusive-clients"
      aria-labelledby={embedded ? undefined : 'exclusive-clients-title'}
      className={embedded ? 'mt-3' : 'mt-8 rounded-xl border p-5'}
    >
      {!embedded && (
        <h2 id="exclusive-clients-title" className="text-xl font-semibold">
          Mes entreprises autorisées
        </h2>
      )}
      {(!embedded || opened) && (
        <p className="mt-2 text-slate-600">
          Ce carnet est destiné aux entreprises qui règlent en fin de mois. Choisissez celles dont
          les nouvelles demandes vous seront adressées exclusivement. Elles voient leurs demandes,
          tandis que votre carnet et vos règlements restent privés.
        </p>
      )}
      {!inline && (
        <button
          type="button"
          aria-expanded={opened}
          onClick={() => setOpened(!opened)}
          className="mt-3 rounded border px-4 py-3"
        >
          {opened
            ? 'Fermer les autorisations'
            : embedded
              ? 'Mes entreprises autorisées'
              : 'Gérer les entreprises autorisées'}
        </button>
      )}
      {opened && (
        <>
          <form onSubmit={invite} className="mt-4 space-y-3">
            <fieldset disabled={busy || !verified} className="space-y-3">
              <label className="block">
                Nom de l’entreprise
                <input
                  name="companyName"
                  required
                  maxLength={160}
                  className="mt-1 block w-full rounded border p-3"
                />
              </label>
              <button className="rounded bg-teal-700 px-4 py-3 text-white">
                {busy ? 'Enregistrement…' : 'Ajouter l’entreprise'}
              </button>
            </fieldset>
          </form>
          {!verified && (
            <p className="mt-2 text-amber-800">
              Votre profil doit être vérifié pour autoriser une entreprise.
            </p>
          )}
          <button
            type="button"
            disabled={loading || busy}
            onClick={() => setReload((n) => n + 1)}
            className="mt-3 rounded border px-4 py-3"
          >
            Actualiser les autorisations
          </button>
          {loading && (
            <p role="status" className="mt-3">
              Chargement des entreprises…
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
          {!loading && !clients.length && !error && (
            <p className="mt-3">Aucune entreprise autorisée pour le moment.</p>
          )}
          <ul className="mt-4 space-y-3">
            {clients.map((client) => (
              <li key={client.id} className="rounded border p-4 break-words">
                <h3 className="font-semibold">{client.companyName}</h3>

                <p>
                  {client.acceptedAt
                    ? 'Active — demandes réservées à vous'
                    : 'En attente de connexion de l’entreprise'}
                </p>
                {!client.acceptedAt && !client.email && (
                  <details className="mt-3">
                    <summary className="cursor-pointer">Lien client privé</summary>
                    <p className="mt-2 text-sm">
                      À transmettre uniquement à cette entreprise. Elle se connecte ou crée son
                      compte client pour utiliser ce lien.
                    </p>
                    <input
                      readOnly
                      aria-label="Lien client privé"
                      className="mt-2 w-full rounded border p-3"
                      value={companyUrl(client.id)}
                      onFocus={(event) => event.currentTarget.select()}
                    />
                    <button
                      type="button"
                      className="mt-2 rounded border px-4 py-3"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(companyUrl(client.id));
                          setMessage('Lien client copié.');
                        } catch {
                          setMessage('Sélectionnez le lien ci-dessus pour le copier.');
                        }
                      }}
                    >
                      Copier le lien client
                    </button>
                  </details>
                )}
                {removing === client.id ? (
                  <div className="mt-3">
                    <p>
                      Retirer cette autorisation pour les prochaines demandes ? Les transports
                      existants restent conservés.
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => remove(client.id)}
                      className="mt-2 rounded border px-4 py-3"
                    >
                      Confirmer le retrait
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setRemoving(null)}
                      className="ml-2 rounded border px-4 py-3"
                    >
                      Annuler
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setRemoving(client.id)}
                    className="mt-3 rounded border px-4 py-3"
                  >
                    Retirer l’autorisation
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </Container>
  );
}

export function ClientConnections({
  connection,
  invitations,
  onAccepted,
}: {
  connection: Connection | null;
  invitations: Invitation[];
  onAccepted: () => void;
}) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState('');
  async function accept(id: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await request(`/api/shipments/connections/${id}/accept`, { method: 'POST' });
      setConfirming(null);
      onAccepted();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Acceptation impossible.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  if (connection)
    return (
      <aside className="mb-5 rounded-xl border bg-teal-50 p-4">
        <h2 className="font-semibold">Votre transporteur dédié</h2>
        <p>
          {connection.companyName} · {connection.carrierName}
        </p>
        <p>
          Vos nouvelles demandes sont envoyées uniquement à ce transporteur. Vous consultez vos
          propres demandes et leurs offres.
        </p>
      </aside>
    );
  if (!invitations.length) return null;
  return (
    <section aria-label="Invitations des transporteurs" className="mb-5 rounded-xl border p-4">
      <h2 className="text-xl font-semibold">Invitations entreprise</h2>
      {invitations.map((invitation) => (
        <div key={invitation.id} className="mt-3 rounded border p-3">
          <p>
            {invitation.carrierName} vous invite pour {invitation.companyName}.
          </p>
          {confirming === invitation.id ? (
            <>
              <p className="mt-2">
                En acceptant, toutes vos prochaines demandes seront adressées exclusivement à{' '}
                {invitation.carrierName}. Vos anciennes demandes conservent leur fonctionnement.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => accept(invitation.id)}
                className="mt-3 rounded bg-teal-700 px-4 py-3 text-white"
              >
                Confirmer mon transporteur dédié
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirming(null)}
                className="ml-2 rounded border px-4 py-3"
              >
                Annuler
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirming(invitation.id)}
              className="mt-3 rounded border px-4 py-3"
            >
              Accepter l’invitation
            </button>
          )}
        </div>
      ))}
      {error && (
        <p role="alert" className="mt-3 text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
