import { useRef, useState, type FormEvent } from 'react';

type Review = { rating: number; comment: string | null };
async function reviewRequest(id: string, input?: { rating: number; comment: string }) {
  const token = sessionStorage.getItem('transportgo-token');
  if (!token) throw new Error('Reconnectez-vous pour laisser un avis.');
  const response = await fetch(`/api/shipments/${id}/review`, {
    method: input ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    ...(input ? { body: JSON.stringify(input) } : {}),
    signal: AbortSignal.timeout(30000),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message ?? 'Impossible de charger votre avis.');
  return data;
}
export function ShipmentReview({ shipmentId }: { shipmentId: string }) {
  const [opened, setOpened] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [pending, setPending] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  const [company, setCompany] = useState('');
  const [error, setError] = useState('');
  const busy = useRef(false);
  async function load() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError('');
    setOpened(true);
    try {
      const data = await reviewRequest(shipmentId);
      setReview(data.review);
      setCompany(data.companyName);
      setLoaded(true);
    } catch (cause) {
      setError(
        cause instanceof Error && cause.name !== 'TimeoutError'
          ? cause.message
          : 'Le serveur ne répond pas. Réessayez.',
      );
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const fields = new FormData(event.currentTarget);
    busy.current = true;
    setPending(true);
    setError('');
    try {
      const data = await reviewRequest(shipmentId, {
        rating: Number(fields.get('rating')),
        comment: String(fields.get('comment') ?? '').trim(),
      });
      setReview(data.review);
    } catch (cause) {
      setError(
        (cause instanceof Error ? cause.message : 'Enregistrement impossible.') +
          ' En cas de doute, consultez votre avis avant de réessayer.',
      );
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return (
    <section aria-label="Avis sur la livraison" className="mt-4 border-t pt-4">
      <button
        type="button"
        disabled={pending}
        onClick={load}
        className="rounded border px-4 py-2 disabled:opacity-50"
      >
        {opened ? 'Consulter mon avis' : 'Noter le transporteur'}
      </button>
      {pending && <p role="status">Chargement…</p>}
      {error && (
        <p role="alert" className="mt-2 text-red-700">
          {error}
        </p>
      )}
      {opened &&
        loaded &&
        (review ? (
          <div className="mt-3">
            <p role="status">Votre avis est enregistré : {review.rating}/5</p>
            {review.comment && (
              <p className="mt-2 whitespace-pre-wrap break-words">{review.comment}</p>
            )}
          </div>
        ) : (
          <form onSubmit={submit} className="mt-3 space-y-3">
            <p>Votre avis sur {company}</p>
            <fieldset disabled={pending} className="space-y-3">
              <label className="block">
                Note
                <select name="rating" required defaultValue="" className="ml-3 rounded border p-2">
                  <option value="" disabled>
                    Choisir une note
                  </option>
                  {[1, 2, 3, 4, 5].map((value) => (
                    <option key={value} value={value}>
                      {value}/5
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                Commentaire (facultatif)
                <textarea
                  name="comment"
                  maxLength={2000}
                  rows={3}
                  className="mt-1 w-full rounded border p-3"
                />
              </label>
              <button
                type="submit"
                disabled={pending}
                className="rounded bg-teal-700 px-4 py-2 text-white disabled:opacity-50"
              >
                Enregistrer mon avis
              </button>
            </fieldset>
          </form>
        ))}
    </section>
  );
}
