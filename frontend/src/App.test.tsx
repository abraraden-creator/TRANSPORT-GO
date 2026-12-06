import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('Accès au compte', () => {
  it('affiche la connexion et permet d’ouvrir l’inscription', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Connexion à Transport Go' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Inscription' }));
    expect(screen.getByRole('heading', { name: 'Créer un compte' })).toBeInTheDocument();
  });
});
