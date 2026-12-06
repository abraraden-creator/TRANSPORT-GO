import { useState, type FormEvent } from 'react';

export function Register({ onSuccess }: { onSuccess?: (role: string) => void }) {
  const [role, setRole] = useState('CLIENT');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);

    setLoading(true);
    setMessage('');

    const account = {
      firstName: fields.get('firstName'),
      lastName: fields.get('lastName'),
      phone: fields.get('phone'),
      email: fields.get('email'),
      password: fields.get('password'),
      role,
      ...(role === 'CARRIER'
        ? {
            companyName: fields.get('companyName'),
            licenseNumber: fields.get('licenseNumber'),
          }
        : {}),
    };

    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(account),
      });

      const data = await response.json();

      if (!response.ok) {
        setMessage(data.error?.message ?? 'Inscription impossible.');
        return;
      }

      sessionStorage.setItem('transportgo-token', data.token);
      onSuccess?.(data.user.role);
      form.reset();
      setMessage(`Compte créé. Bienvenue ${data.user.firstName} !`);
    } catch {
      setMessage('Serveur inaccessible. Vérifie que les services sont démarrés.');
    } finally {
      setLoading(false);
    }
  }

  const inputClass = 'mt-1 w-full rounded border p-3';

  return (
    <main className="mx-auto max-w-md px-6 py-10">
      <h1 className="mb-6 text-3xl font-bold">Créer un compte</h1>

      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block">
          Prénom
          <input
            name="firstName"
            autoComplete="given-name"
            maxLength={100}
            required
            className={inputClass}
          />
        </label>

        <label className="block">
          Nom
          <input
            name="lastName"
            autoComplete="family-name"
            maxLength={100}
            required
            className={inputClass}
          />
        </label>

        <label className="block">
          Téléphone
          <input
            name="phone"
            type="tel"
            autoComplete="tel"
            minLength={6}
            maxLength={30}
            required
            className={inputClass}
          />
        </label>

        <label className="block">
          Adresse e-mail
          <input
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            required
            className={inputClass}
          />
        </label>

        <label className="block">
          Mot de passe — 12 caractères minimum
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={72}
            required
            className={inputClass}
          />
        </label>

        <label className="block">
          Type de compte
          <select
            value={role}
            onChange={(event) => setRole(event.target.value)}
            className={inputClass}
          >
            <option value="CLIENT">Client — particulier ou entreprise</option>
            <option value="CARRIER">Transporteur</option>
          </select>
        </label>

        {role === 'CARRIER' && (
          <>
            <label className="block">
              Nom de l’entreprise
              <input name="companyName" maxLength={160} required className={inputClass} />
            </label>

            <label className="block">
              Numéro de licence
              <input name="licenseNumber" maxLength={100} required className={inputClass} />
            </label>
          </>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded bg-teal-700 p-3 text-white disabled:opacity-50"
        >
          {loading ? 'Création en cours…' : 'Créer mon compte'}
        </button>

        <p role="status">{message}</p>
      </form>
    </main>
  );
}
