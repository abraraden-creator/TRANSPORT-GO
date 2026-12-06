import { useEffect, useRef, useState } from 'react';

export function CarrierClientContact({ shipmentId }: { shipmentId: string }) {
  const [contact, setContact] = useState<{ name: string; phone: string } | null>(null);
  const [loading, setLoading] = useState(false),
    [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      const controller = request.current;
      request.current = null;
      controller?.abort();
    },
    [],
  );
  async function load() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const timer = setTimeout(() => controller.abort(), 20000);
    setLoading(true);
    setError('');
    setContact(null);
    try {
      const response = await fetch('/api/carrier/shipments/' + shipmentId + '/client-contact', {
        headers: { Authorization: 'Bearer ' + (sessionStorage.getItem('transportgo-token') ?? '') },
        signal: controller.signal,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data)
        throw new Error(data?.error?.message ?? 'Contact indisponible. Actualisez la mission.');
      if (!controller.signal.aborted) setContact(data);
    } catch (cause) {
      if (request.current === controller)
        setError(
          controller.signal.aborted ? 'Chargement trop long. Réessayez.' : (cause as Error).message,
        );
    } finally {
      clearTimeout(timer);
      if (request.current === controller) {
        request.current = null;
        setLoading(false);
      }
    }
  }
  const digits = contact?.phone.replace(/\D/g, '').replace(/^00/, '') ?? '';
  const phone = digits.length === 8 ? '253' + digits : digits;
  return (
    <div className="mt-3">
      <button
        type="button"
        disabled={loading}
        onClick={() => void load()}
        className="rounded border px-4 py-3"
      >
        {loading ? 'Chargement du contact…' : 'Contacter le client'}
      </button>
      {contact && (
        <div className="mt-3 rounded border p-3">
          <p className="font-medium">{contact.name}</p>
          <p>{contact.phone}</p>
          {/^[1-9]\d{7,14}$/.test(phone) ? (
            <div className="mt-2 flex flex-wrap gap-3">
              <a href={'tel:+' + phone} className="rounded border px-4 py-3">
                Appeler le client
              </a>
              <a
                href={'https://wa.me/' + phone}
                target="_blank"
                rel="noreferrer"
                className="rounded border px-4 py-3"
              >
                WhatsApp du client
              </a>
            </div>
          ) : (
            <p className="mt-2">Numéro à confirmer auprès du client.</p>
          )}
          <p className="mt-2 text-sm text-slate-600">
            WhatsApp ouvre une conversation sans envoyer de message. Le client doit disposer de
            WhatsApp.
          </p>
          <button
            type="button"
            className="mt-2 rounded border px-4 py-3"
            onClick={() => setContact(null)}
          >
            Masquer le contact
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
