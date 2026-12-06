# TransportGo

Application privée de petits transports en fourgon, orientée Djibouti-ville et Balbala. Le prix final reste celui convenu et accepté ; les repères affichés sont 15 000 FDJ dans la capitale et 30 000 FDJ hors capitale.

## Fonctions disponibles

- Client : demande avec photo facultative et créneau, aide au volume, offres, modification/annulation avant attribution, filtres, adresses privées, reprise de trajet, suivi volontaire et avis après livraison.
- Transporteur : véhicules, offres, missions du jour et transports à poursuivre, progression confirmée, coordonnées du client uniquement sur mission attribuée.
- Entreprises : ajout par nom et lien privé, demandes réservées au transporteur, acceptation au prix convenu, carnet mensuel et suivi des règlements. Le client voit uniquement son propre relevé.
- Administration : vérification des transporteurs et consultation paginée des transports.
- Notifications internes : offres et étapes des missions. Pas de notifications SMS/push en arrière-plan à ce stade.

## Installation et lancement

Node.js 22 (22.12 minimum, branche 22), npm 12.2.1 et PostgreSQL 16 sont utilisés. Sur ce PC, Node portable est présent dans `.tools/`. Docker Desktop fournit PostgreSQL ; il doit fonctionner pour accéder aux données.

```powershell
. .\scripts\use-local-node.ps1
npm.cmd install
npm.cmd run prisma:generate
npm.cmd run prisma:deploy
npm.cmd run build
node scripts/serve-local.cjs
```

Le lanceur Windows `Demarrer-Transport-Go.cmd` est également disponible. La version locale construite est servie sur `http://127.0.0.1:5173/`. Le serveur API classique écoute sur `127.0.0.1:4000` par défaut ; `API_HOST` permet un choix explicite d'interface. Aucun accès public n'est activé par ces commandes.

Les fichiers `.env`, `backend/.env` et `backend/.env.test` sont privés. Ne pas les publier. Utiliser les fichiers `.example` pour préparer une autre installation. Ne jamais lancer `db:reset`, supprimer les volumes Docker ou réinitialiser les comptes pour un dépannage ordinaire.

## Contrôles

Sur les PC de 4 Go, lancer les étapes successivement et fermer normalement Docker pendant les seuls contrôles sans base si nécessaire.

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd run test --workspace=backend -- --testTimeout=60000
npm.cmd run test --workspace=frontend -- --maxWorkers=1 --testTimeout=60000
npm.cmd run db:test:migrate
npm.cmd run test:integration --workspace=backend -- --testTimeout=60000
```

Les tests d'intégration exigent **exactement** `transportgo_test` et normalisent `localhost` en IPv4 pour le port PostgreSQL local. Ils utilisent des comptes et demandes de test, sans vider la base principale. Les scripts supplémentaires `backend/tests/check-*.cjs` exigent le backend compilé et nettoient leurs propres données de test.

## Session, confidentialité et accès

- La session est conservée dans `sessionStorage`, puis son rôle est revérifié auprès de `/api/auth/me` lors d'une actualisation. Une indisponibilité temporaire ne supprime pas le jeton ; une session refusée est effacée.
- Les API vérifient le rôle et la propriété des données. Un client n'a pas accès au carnet global ni aux paiements d'un autre compte ; une offre perdante ne donne pas accès au contact attribué.
- Le partage GPS est volontaire, limité au transport en cours et peut être interrompu par le navigateur en arrière-plan. Il ne constitue pas un suivi permanent du téléphone.
- Les tentatives de connexion sont limitées à 30 par IP en 15 minutes ; les inscriptions à 30 par IP en une heure. La protection est en mémoire pour ce serveur unique ; elle se réinitialise au redémarrage. Un proxy peut regrouper les utilisateurs sous une même IP : configurer explicitement le proxy de confiance avant un déploiement adapté, sans faire confiance aux en-têtes envoyés par un client.
- Les journaux HTTP masquent les paramètres d'URL et les identifiants UUID. Les mots de passe et jetons ne doivent jamais être journalisés.
- Les réponses incluent des protections contre l'intégration dans un cadre, les objets embarqués et la détection automatique de type. La politique de contenu reste minimale et ne remplace pas un audit de déploiement.

## Sauvegardes et exploitation

Les sauvegardes de préparation sont dans `.backups/` sur ce PC. Les dumps PostgreSQL contiennent des données privées. Vérifier le catalogue d'une sauvegarde ne prouve pas encore une restauration complète : prévoir un essai de restauration isolé et une copie chiffrée hors du PC.

Le fonctionnement actuel dépend du PC allumé, du serveur et de Docker. L'accès sur téléphone doit être contrôlé séparément avec le dispositif privé retenu. Ne pas désactiver une protection réseau pour contourner une panne.

## État du projet et suite

Les notes `REPRISE.md` donnent les derniers résultats de validation. Le rapport d'audit et le plan du 1 novembre 2026 distinguent les défauts corrigés des travaux restants. En particulier : récupération/révocation des sessions, pagination de l'historique complet, gestion des disponibilités, litiges et annulations après attribution, paiements partiels, tests sur téléphone et hébergement privé fiable restent à planifier. Les comptes de démonstration ne constituent pas une préparation de production.

Le script `scripts/use-local-node.ps1` active aussi le npm portable corrigé de `.tools/` sur ce PC. Il ne modifie pas les outils globaux. Les scripts d’installation autorisés sont limités aux versions approuvées de Prisma et esbuild ; ne pas activer indistinctement les scripts de toutes les dépendances.
