import { useState, type FormEvent } from 'react';

export function Login({ onSuccess }: { onSuccess?: (role: string) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [accessRequired, setAccessRequired] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setMessage('');
    setAccessRequired(false);

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json().catch(() => null);
      if (!data) {
        if (response.status === 401 || response.status === 403 || response.redirected) {
          setAccessRequired(true);
          setMessage(
            'L’accès protégé doit être renouvelé. Rouvrez l’accès et validez votre e-mail, puis reconnectez-vous à Transport Go.',
          );
        } else {
          setMessage(
            'Le service a renvoyé une réponse inattendue. Actualisez la page puis réessayez.',
          );
        }
        return;
      }

      if (!response.ok) {
        setMessage(data.error?.message ?? 'Connexion impossible.');
        return;
      }

      sessionStorage.setItem('transportgo-token', data.token);
      onSuccess?.(data.user.role);
      setPassword('');
      setMessage(`Bienvenue ${data.user.firstName} !`);
    } catch {
      setMessage('Le serveur est inaccessible. Vérifie que Transport Go est démarré.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-md px-6 py-16">
      <h1 className="mb-6 text-3xl font-bold">Connexion à Transport Go</h1>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="email" className="block mb-1">
            Adresse e-mail
          </label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            className="w-full rounded border p-3"
          />
        </div>

        <div>
          <label htmlFor="password" className="block mb-1">
            Mot de passe
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            className="w-full rounded border p-3"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded bg-teal-700 p-3 text-white disabled:opacity-50"
        >
          {loading ? 'Connexion en cours…' : 'Se connecter'}
        </button>

        <p role="status">{message}</p>
        {accessRequired && (
          <a href="/?connexion=1" className="block rounded border p-3 text-center text-teal-800">
            Rouvrir l’accès protégé
          </a>
        )}
      </form>
    </main>
  );
}
