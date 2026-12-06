import { useCallback, useEffect, useRef, useState } from 'react';

type Notification = {
  id: string;
  title: string;
  message: string;
  createdAt: string;
  readAt: string | null;
};
type Inbox = { notifications: Notification[]; unreadCount: number };
export function Notifications() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Inbox | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const mutation = useRef(false);
  const load = useCallback(async () => {
    if (mutation.current) return;
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    try {
      const response = await fetch('/api/notifications', {
        headers: { Authorization: 'Bearer ' + sessionStorage.getItem('transportgo-token') },
        signal: request.signal,
      });
      if (!response.ok) throw new Error('Impossible de charger les notifications.');
      const inbox: Inbox = await response.json();
      if (!request.signal.aborted && mounted.current) {
        setData(inbox);
        setError('');
      }
    } catch (e) {
      if (!request.signal.aborted && mounted.current) setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    mounted.current = true;
    void load();
    const refresh = () => {
      if (document.visibilityState === 'visible') void load();
    };
    const timer = window.setInterval(refresh, 15000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      mounted.current = false;
      controller.current?.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [load]);
  async function markRead(id?: string) {
    if (mutation.current) return;
    mutation.current = true;
    controller.current?.abort();
    setBusy(true);
    setError('');
    try {
      const response = await fetch(
        id ? '/api/notifications/' + id + '/read' : '/api/notifications/read-all',
        {
          method: id ? 'PATCH' : 'POST',
          headers: { Authorization: 'Bearer ' + sessionStorage.getItem('transportgo-token') },
        },
      );
      if (!response.ok)
        throw new Error('Impossible de marquer les notifications comme lues. Réessayez.');
    } catch (e) {
      if (mounted.current) setError((e as Error).message);
      return;
    } finally {
      mutation.current = false;
      if (mounted.current) setBusy(false);
    }
    if (mounted.current) await load();
  }
  return (
    <section className="notifications" aria-label="Notifications">
      <button
        type="button"
        className="nav-button"
        aria-expanded={open}
        aria-controls="notification-list"
        onClick={() => {
          setOpen(!open);
          if (!open) void load();
        }}
      >
        Notifications{' '}
        {data && data.unreadCount > 0 && (
          <span className="notification-count">{data.unreadCount} non lues</span>
        )}
      </button>
      {open && (
        <div className="notification-panel" id="notification-list">
          <div className="notification-heading">
            <h2>Vos notifications</h2>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Fermer les notifications"
            >
              Fermer
            </button>
          </div>
          <p className="text-sm text-slate-600">
            Nouvelles offres et étapes de vos transports. Mise à jour automatique toutes les 15
            secondes.
          </p>
          <div className="notification-actions">
            <button type="button" disabled={busy} onClick={() => void load()}>
              Actualiser
            </button>
            {!!data?.unreadCount && (
              <button type="button" disabled={busy} onClick={() => void markRead()}>
                Tout marquer comme lu
              </button>
            )}
          </div>
          {error && <p role="alert">{error}</p>}
          {!data && !error && <p role="status">Chargement…</p>}
          {data && !data.notifications.length && <p>Vous n’avez pas encore de notifications.</p>}
          {data && (
            <ul>
              {data.notifications.map((item) => (
                <li
                  key={item.id}
                  className={item.readAt ? 'notification-item' : 'notification-item unread'}
                >
                  <strong>{item.title}</strong>
                  {!item.readAt && <span className="notification-new">Non lue</span>}
                  <p>{item.message}</p>
                  <time dateTime={item.createdAt}>
                    {new Date(item.createdAt).toLocaleString('fr-FR', {
                      timeZone: 'Africa/Djibouti',
                    })}
                  </time>
                  {!item.readAt && (
                    <button type="button" disabled={busy} onClick={() => void markRead(item.id)}>
                      Marquer comme lu
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {data && data.notifications.length === 50 && (
            <p>Les 50 notifications les plus récentes sont affichées.</p>
          )}
        </div>
      )}
    </section>
  );
}
