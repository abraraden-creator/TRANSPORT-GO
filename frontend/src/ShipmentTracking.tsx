import { useCallback, useEffect, useRef, useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
type Position = { latitude: number; longitude: number; accuracy: number; updatedAt: string };
type Shipment = { id: string; status: string; pickupAddress: string; dropoffAddress: string };
function Follow({ position }: { position: Position }) {
  const map = useMap();
  useEffect(() => {
    map.setView([position.latitude, position.longitude], 14);
  }, [map, position]);
  return null;
}
async function request(url: string, method = 'GET', body?: unknown) {
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: 'Bearer ' + sessionStorage.getItem('transportgo-token'),
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error?.message ?? 'Suivi indisponible.');
  return data;
}
export function ShipmentTracking({
  shipment,
  carrier = false,
}: {
  shipment: Shipment;
  carrier?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [position, setPosition] = useState<Position | null>(null);
  const [error, setError] = useState('');
  const [stopping, setStopping] = useState(false);
  const [clock, setClock] = useState(Date.now());
  const url = carrier
    ? '/api/carrier/shipments/' + shipment.id + '/location'
    : '/api/shipments/' + shipment.id + '/location';
  const posting = useRef(false);
  const [pollError, setPollError] = useState('');
  const watch = useRef<number | null>(null);
  const generation = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    if (!open || shipment.status !== 'IN_TRANSIT') return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const data = await request(url);
        if (active) {
          setPosition(data.location);
          setPollError('');
        }
      } catch (e) {
        if (active) setPollError(e instanceof Error ? e.message : 'Suivi indisponible.');
      } finally {
        if (active) {
          setClock(Date.now());
          timer = setTimeout(() => void poll(), 10000);
        }
      }
    }
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, url, shipment.status]);
  const stopSensor = useCallback(() => {
    generation.current++;
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
  }, []);
  useEffect(() => stopSensor, [url, shipment.status, stopSensor]);
  function start() {
    if (!navigator.geolocation) {
      setError('La géolocalisation est indisponible sur cet appareil.');
      return;
    }
    if (watch.current !== null) return;
    setError('');
    setSharing(true);
    const current = ++generation.current;
    let last = 0;
    watch.current = navigator.geolocation.watchPosition(
      (p) => {
        if (current !== generation.current || posting.current || Date.now() - last < 10000) return;
        last = Date.now();
        posting.current = true;
        const body = {
          latitude: p.coords.latitude,
          longitude: p.coords.longitude,
          accuracy: p.coords.accuracy,
        };
        queue.current = queue.current
          .catch(() => undefined)
          .then(async () => {
            if (current !== generation.current) {
              posting.current = false;
              return;
            }
            try {
              const data = await request(url, 'POST', body);
              if (current === generation.current) {
                setPosition(data.location);
                setClock(Date.now());
                setError('');
              }
            } catch (e) {
              if (current === generation.current)
                setError(e instanceof Error ? e.message : 'Position non envoyée.');
            } finally {
              posting.current = false;
            }
          });
      },
      (e) => {
        setError(
          e.code === 1
            ? 'Autorisez la localisation dans votre navigateur pour partager votre position.'
            : 'Position GPS indisponible. Vérifiez le signal et réessayez.',
        );
        if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
        watch.current = null;
        generation.current++;
        setSharing(false);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    );
  }
  async function stop() {
    generation.current++;
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    setSharing(false);
    setStopping(true);
    try {
      await queue.current;
      await request(url, 'DELETE');
      setPosition(null);
      setError('');
    } catch {
      setError(
        'Envoi arrêté. Impossible d’effacer la dernière position : réessayez avec « Arrêter le partage ».',
      );
    } finally {
      setStopping(false);
    }
  }
  const route =
    'https://www.google.com/maps/dir/?' +
    new URLSearchParams({
      api: '1',
      origin: shipment.pickupAddress,
      destination: shipment.dropoffAddress,
      travelmode: 'driving',
    });
  return (
    <section className="mt-4 rounded border p-4" aria-label="GPS et itinéraire">
      <h4 className="font-semibold">GPS et itinéraire</h4>
      <a
        href={route}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-2 inline-block text-teal-800 underline"
      >
        Voir l’itinéraire dans Google Maps
      </a>
      {shipment.status === 'DELIVERED' && (
        <p className="mt-3 text-slate-600">
          Transport livré : le suivi GPS est terminé. Le trajet reste consultable ci-dessus.
        </p>
      )}
      {shipment.status === 'ACCEPTED' && (
        <p className="mt-3 text-slate-600">
          Le suivi GPS sera disponible après le démarrage du transport.
        </p>
      )}
      {shipment.status === 'IN_TRANSIT' && (
        <>
          <button
            type="button"
            className="ml-3 rounded border px-3 py-2"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? 'Masquer la carte' : 'Ouvrir le suivi GPS'}
          </button>
          {open && (
            <div className="mt-3 space-y-3">
              {carrier && (
                <>
                  <p>
                    Votre position est partagée uniquement avec le client de ce transport. Gardez
                    cette page ouverte ; le suivi peut être interrompu en arrière-plan.
                  </p>
                  <button
                    type="button"
                    disabled={stopping}
                    className="rounded bg-teal-700 px-4 py-2 text-white disabled:opacity-50"
                    onClick={() => (sharing ? void stop() : start())}
                  >
                    {stopping ? 'Arrêt…' : sharing ? 'Arrêter le partage' : 'Partager ma position'}
                  </button>
                  {!sharing && position && (
                    <button
                      type="button"
                      disabled={stopping}
                      className="ml-3 rounded border px-3 py-2"
                      onClick={() => void stop()}
                    >
                      Arrêter le partage
                    </button>
                  )}
                </>
              )}
              {(error || pollError) && (
                <p role="alert" className="text-red-700">
                  {error || pollError}
                </p>
              )}
              {position ? (
                <>
                  <p role="status">
                    Dernière position :{' '}
                    {new Date(position.updatedAt).toLocaleTimeString('fr-FR', {
                      timeZone: 'Africa/Djibouti',
                    })}{' '}
                    · précision ±{Math.round(position.accuracy)} m
                    {clock - new Date(position.updatedAt).getTime() > 60000
                      ? ' · Position ancienne, le suivi est peut-être interrompu.'
                      : ''}
                  </p>
                  <MapContainer
                    center={[position.latitude, position.longitude]}
                    zoom={14}
                    style={{ height: 300, width: '100%', zIndex: 0 }}
                  >
                    <TileLayer
                      attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                      url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                    />
                    <Follow position={position} />
                    <CircleMarker center={[position.latitude, position.longitude]} radius={10}>
                      <Popup>Dernière position du transporteur</Popup>
                    </CircleMarker>
                  </MapContainer>
                  <a
                    href={
                      'https://www.google.com/maps/search/?' +
                      new URLSearchParams({
                        api: '1',
                        query: position.latitude + ',' + position.longitude,
                      })
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block underline"
                  >
                    Ouvrir cette position dans Google Maps
                  </a>
                </>
              ) : (
                <p>Aucune position partagée pour le moment.</p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
