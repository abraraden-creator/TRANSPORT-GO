import { useEffect, useState } from 'react';
type Reviews = {
  count: number;
  average: number | null;
  reviews: {
    id: string;
    rating: number;
    comment: string | null;
    createdAt: string;
    author: { firstName: string };
    shipment: { pickupAddress: string; dropoffAddress: string };
  }[];
};
export function CarrierReviews() {
  const [data, setData] = useState<Reviews | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    fetch('/api/carrier/reviews', {
      headers: { Authorization: 'Bearer ' + sessionStorage.getItem('transportgo-token') },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw Error('Impossible de charger les avis.');
        return response.json();
      })
      .then(setData)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [reload]);
  return (
    <section className="mt-8 rounded-xl border p-5" aria-label="Avis reçus">
      <h2 className="text-xl font-semibold">Avis reçus</h2>
      <button
        type="button"
        className="mt-3 rounded border px-4 py-2"
        onClick={() => setReload((n) => n + 1)}
      >
        Actualiser les avis
      </button>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p>Chargement des avis…</p>}
      {data && (
        <>
          <p className="mt-3">
            {data.count
              ? Number(data.average).toFixed(1) + ' / 5 · ' + data.count + ' avis'
              : 'Vous n’avez pas encore reçu d’avis.'}
          </p>
          <ul className="mt-4 space-y-4">
            {data.reviews.map((review) => (
              <li key={review.id} className="border-t pt-3">
                <p>
                  <strong>{review.rating} / 5</strong> · {review.author.firstName} ·{' '}
                  {new Date(review.createdAt).toLocaleDateString('fr-FR', {
                    timeZone: 'Africa/Djibouti',
                  })}
                </p>
                <p className="text-sm text-slate-600">
                  {review.shipment.pickupAddress} → {review.shipment.dropoffAddress}
                </p>
                {review.comment && (
                  <p className="mt-2 whitespace-pre-wrap break-words">{review.comment}</p>
                )}
              </li>
            ))}
          </ul>
          {data.count > 50 && <p>Les 50 avis les plus récents sont affichés.</p>}
        </>
      )}
    </section>
  );
}
