import { AdminDashboard } from './AdminDashboard';
import { useEffect, useRef, useState } from 'react';
import { Notifications } from './Notifications';
import { Login } from './Login';
import { Register } from './Register';
import { ClientDashboard } from './ClientDashboard';
import { CarrierDashboard } from './CarrierDashboard';

function Brand() {
  return (
    <div className="brand">
      <span className="brand-symbol" aria-hidden="true">
        <svg viewBox="0 0 32 32" fill="none">
          <path
            d="M5 9h14v13H5zM19 14h5l4 5v3h-9"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <circle cx="10" cy="23" r="3" fill="currentColor" />
          <circle cx="24" cy="23" r="3" fill="currentColor" />
        </svg>
      </span>
      <span>
        Transport <strong>Go</strong>
        <small>VOTRE TRANSPORT, SIMPLEMENT</small>
      </span>
    </div>
  );
}
function JourneyIllustration() {
  return (
    <svg className="journey-art" viewBox="0 0 500 235" fill="none" aria-hidden="true">
      <circle cx="260" cy="112" r="98" fill="#ffffff" fillOpacity=".04" />
      <circle cx="260" cy="112" r="70" stroke="#ffffff" strokeOpacity=".08" />
      <path
        d="M40 179h420M60 164c35 0 22-97 80-97s37 125 100 125 58-110 139-110h48"
        stroke="#74d6bc"
        strokeWidth="2"
        strokeDasharray="6 8"
      />
      <path
        d="M80 49c-14 0-22 10-22 22 0 16 22 36 22 36s22-20 22-36c0-12-8-22-22-22Z"
        fill="#f6bc73"
      />
      <circle cx="80" cy="71" r="7" fill="#152f3a" />
      <path
        d="M420 60c-14 0-22 10-22 22 0 16 22 36 22 36s22-20 22-36c0-12-8-22-22-22Z"
        fill="#74d6bc"
      />
      <circle cx="420" cy="82" r="7" fill="#152f3a" />
      <rect x="158" y="90" width="135" height="76" rx="9" fill="#f8faf4" />
      <path d="M293 112h38l32 32v22h-70v-54Z" fill="#74d6bc" />
      <path d="M307 122h19l19 21h-38v-21Z" fill="#183f49" />
      <rect x="150" y="162" width="219" height="10" rx="5" fill="#d7e5df" />
      <circle cx="191" cy="172" r="18" fill="#102831" />
      <circle cx="191" cy="172" r="8" fill="#b8cfc8" />
      <circle cx="330" cy="172" r="18" fill="#102831" />
      <circle cx="330" cy="172" r="8" fill="#b8cfc8" />
      <path d="M191 112h65M191 125h44" stroke="#0c8069" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}
export function App() {
  const [screen, setScreen] = useState('login');
  const [role, setRole] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(() => !!sessionStorage.getItem('transportgo-token'));
  const [sessionError, setSessionError] = useState('');
  const [sessionRevision, setSessionRevision] = useState(0);
  const sessionRequest = useRef<AbortController | null>(null);
  useEffect(() => {
    const token = sessionStorage.getItem('transportgo-token');
    if (!token) {
      setRestoring(false);
      return;
    }
    const controller = new AbortController();
    sessionRequest.current = controller;
    let active = true,
      timedOut = false;
    setRestoring(true);
    setSessionError('');
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 20000);
    void (async () => {
      try {
        const response = await fetch('/api/auth/me', {
          headers: { Authorization: 'Bearer ' + token },
          signal: controller.signal,
        });
        if (!active || controller.signal.aborted) return;
        if (response.status === 401 || response.status === 403) {
          sessionStorage.removeItem('transportgo-token');
          setRestoring(false);
          return;
        }
        const data = await response.json().catch(() => null);
        if (!response.ok || !['CLIENT', 'CARRIER', 'ADMIN'].includes(data?.user?.role))
          throw new Error(
            'Impossible de reprendre votre connexion. Vérifiez que TransportGo et sa base sont disponibles.',
          );
        if (active && !controller.signal.aborted) {
          setRole(data.user.role);
          setRestoring(false);
        }
      } catch (cause) {
        if (active && (timedOut || !controller.signal.aborted))
          setSessionError(
            timedOut
              ? 'La connexion prend trop de temps. Réessayez.'
              : cause instanceof Error
                ? cause.message
                : 'Connexion indisponible.',
          );
      } finally {
        clearTimeout(timer);
        if (sessionRequest.current === controller) sessionRequest.current = null;
      }
    })();
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [sessionRevision]);

  function logout() {
    sessionRequest.current?.abort();
    sessionRequest.current = null;
    setRestoring(false);
    setSessionError('');
    sessionStorage.removeItem('transportgo-token');
    setRole(null);
    setScreen('login');
  }
  if (restoring)
    return (
      <div className="app-shell">
        <header className="site-header">
          <div className="header-content">
            <Brand />
          </div>
        </header>
        <main className="mx-auto max-w-lg px-6 py-16">
          <h1 className="text-2xl font-semibold">Reprise de votre connexion</h1>
          {sessionError ? (
            <>
              <p role="alert" className="mt-4 text-red-700">
                {sessionError}
              </p>
              <button
                type="button"
                className="mt-4 rounded border px-4 py-3"
                onClick={() => setSessionRevision((n) => n + 1)}
              >
                Réessayer la connexion
              </button>
            </>
          ) : (
            <p role="status" className="mt-4">
              Vérification de votre session…
            </p>
          )}
          <button type="button" className="ml-3 mt-4 rounded border px-4 py-3" onClick={logout}>
            Se déconnecter
          </button>
        </main>
      </div>
    );
  return (
    <div className={role ? 'app-shell workspace' : 'app-shell'}>
      <header className="site-header">
        <div className="header-content">
          <Brand />
          <nav aria-label="Navigation principale">
            {role ? (
              <>
                <Notifications />
                <span className="account-label">
                  {role === 'CLIENT'
                    ? 'Espace client'
                    : role === 'CARRIER'
                      ? 'Espace transporteur'
                      : 'Administration'}
                </span>
                <button onClick={logout} className="nav-button">
                  Se déconnecter
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => setScreen('login')}
                  aria-current={screen === 'login' ? 'page' : undefined}
                  className="nav-button"
                >
                  Connexion
                </button>
                <button
                  onClick={() => setScreen('register')}
                  aria-current={screen === 'register' ? 'page' : undefined}
                  className="nav-button"
                >
                  Inscription
                </button>
              </>
            )}
          </nav>
        </div>
      </header>
      {role ? (
        <>
          {role === 'CLIENT' ? (
            <ClientDashboard />
          ) : role === 'CARRIER' ? (
            <CarrierDashboard />
          ) : (
            <AdminDashboard />
          )}
        </>
      ) : (
        <div className="auth-layout">
          <aside className="welcome-panel">
            <div className="eyebrow">
              <span /> CONNECTER. TRANSPORTER. LIVRER.
            </div>
            <h2>
              Vos petits transports.
              <br />
              En fourgon.
            </h2>
            <p className="welcome-description">
              Pour vos marchandises à Djibouti-ville et Balbala : indiquez le trajet, comparez les
              offres des transporteurs et suivez votre livraison.
            </p>
            <JourneyIllustration />
            <ol className="journey-steps">
              <li>
                <span>01</span>Déposez votre demande
              </li>
              <li>
                <span>02</span>Choisissez votre offre
              </li>
              <li>
                <span>03</span>Suivez la livraison
              </li>
            </ol>
            <div className="welcome-footnote">
              Djibouti-ville · Balbala · Transport de marchandises
            </div>
          </aside>
          <div className="auth-form-panel">
            <div className="form-eyebrow">
              {screen === 'login' ? 'HEUREUX DE VOUS RETROUVER' : 'BIENVENUE À BORD'}
            </div>
            {screen === 'login' ? <Login onSuccess={setRole} /> : <Register onSuccess={setRole} />}
          </div>
        </div>
      )}
      <footer className="site-footer">
        <span>Transport Go</span>
        <span>Du départ à la livraison.</span>
      </footer>
    </div>
  );
}
