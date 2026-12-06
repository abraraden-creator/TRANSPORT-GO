import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Login } from './Login';

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

function submit() {
  fireEvent.change(screen.getByLabelText('Adresse e-mail'), {
    target: { value: 'carrier1@transportgo.test' },
  });
  fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: 'demo-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Se connecter' }));
}

it('propose de renouveler l’accès lorsque Cloudflare renvoie un refus non JSON', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Unauthorized', { status: 401 })));
  render(<Login />);
  submit();
  expect(await screen.findByRole('link', { name: 'Rouvrir l’accès protégé' })).toHaveAttribute(
    'href',
    '/?connexion=1',
  );
  expect(screen.queryByText(/Le serveur est inaccessible/)).not.toBeInTheDocument();
});

it('conserve le message d’identifiants refusés renvoyé par TransportGo', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ error: { message: 'Identifiants incorrects.' } }), {
          status: 401,
        }),
      ),
  );
  render(<Login />);
  submit();
  expect(await screen.findByText('Identifiants incorrects.')).toBeInTheDocument();
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
});

it('connecte le transporteur lorsque le serveur accepte les identifiants', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ token: 'demo-token', user: { role: 'CARRIER', firstName: 'Hassan' } }),
          { status: 200 },
        ),
      ),
  );
  const onSuccess = vi.fn();
  render(<Login onSuccess={onSuccess} />);
  submit();
  await screen.findByText('Bienvenue Hassan !');
  expect(onSuccess).toHaveBeenCalledWith('CARRIER');
  expect(sessionStorage.getItem('transportgo-token')).toBe('demo-token');
});
