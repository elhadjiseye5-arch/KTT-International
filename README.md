# KTT International — site web

Site vitrine bilingue (français / anglais) de KTT International – Key of Transit and Transport, transitaire basé à Dakar.

Les données (suivi, devis, clients, partenaires, coordonnées) viennent d'une base PostgreSQL et se gèrent sur `/admin`.

## Pages

- `/` : site public et espace client (`index.html`, `app.js`, `styles.css`)
- `/admin` : administration KTT (`admin.html`, `admin.js`, `admin.css`)

## API (fonctions Vercel)

- `api/session.js` : connexion, données du client, mot de passe, déconnexion
- `api/admin.js` : lecture et saisie par l'équipe, selon le rôle (`api/_lib/roles.js`)
- `api/site.js` : suivi public, partenaires, coordonnées, formulaires
- `api/document.js` : téléchargement protégé des documents

## Mise en service

1. Relier la base Neon au projet Vercel (`DATABASE_URL` ou `POSTGRES_URL`).
2. Exécuter `db/schema_une_commande.sql`, puis créer un premier compte `admin` dans `users`.
3. Se connecter sur `/admin` et remplir la section Coordonnées.

## Pas encore fait

- Envoi automatique d'e-mails ou de SMS (l'équipe prévient le client par WhatsApp depuis le dossier).
- Paiements en ligne et liaison avec le système du partenaire China Cargo.
- Gestion des consolidations de conteneurs.
