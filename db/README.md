# Base de données KTT International

PostgreSQL, à héberger sur Vercel via **Storage → Neon (Postgres)**.

## Tables

| Table | Rôle | Page / espace |
|---|---|---|
| `users` | Clients et équipes KTT, avec un rôle : `admin`, `transit`, `china_cargo`, `payments`, `client` | Espace client, administration |
| `sessions` | Connexions ouvertes à l'espace client | Espace client |
| `shipments` | Dossier d'expédition avec sa référence KTT principale (`KTT-24871`) | Suivi, espace client |
| `shipment_refs` | Références rattachées : cargo Chine, conteneur, BL, LTA, transporteur | Suivi (recherche par n'importe quelle référence) |
| `shipment_events` | Chronologie des statuts, chacun marqué confirmé ou estimé | Suivi |
| `cargo_parcels` | Colis reçus à l'entrepôt partenaire en Chine | Espace China Cargo |
| `consolidations` | Regroupements et chargements de conteneurs en Chine | Espace China Cargo |
| `quotes` | Demandes de devis, numéro d'accusé de réception `DV-2026-XXXX`, suivi commercial | Devis, administration |
| `documents` | Fichiers (BL, factures, déclarations…) (3 Mo maximum), contenu dans `document_files` | Dossiers, devis, paiements |
| `settings` | WhatsApp, téléphone, e-mail et horaires affichés | Toutes les pages |
| `contact_messages` | Messages du site et historique des échanges | Contact, espace client |
| `launch_waitlist` | Inscriptions « Me prévenir » pour Payment Services | Paiements |
| `partners` | Partenaires, publiés seulement une fois le contrat validé | Partenaires |
| `payment_requests` | Paiements de factures via un prestataire agréé BCEAO (phase 2) | Espace Payment Services |
| `notifications` | E-mails, SMS et WhatsApp envoyés à chaque changement de statut | Tous |
| `audit_log` | Journal des opérations sensibles | Administration |

La vue `tracking_lookup` retrouve un dossier à partir de la référence KTT ou de n'importe quelle référence secondaire.

## Création sur Vercel

1. Dans le tableau de bord Vercel : **Storage → Create Database → Neon**, région **Frankfurt (fra1)** (la plus proche de Dakar), puis la relier au projet du site.
2. Ouvrir la base (**Open in Neon → SQL Editor**).
3. Coller et exécuter `schema_une_commande.sql` (tout le fichier).
4. Facultatif : exécuter `seed_demo_une_commande.sql` pour charger les deux dossiers de démonstration (`KTT-24871`, `KTT-24790`).

`schema.sql` peut être ré-exécuté sans risque : il ne crée que ce qui manque.

Les versions `*_une_commande.sql` ont le même contenu que `schema.sql` et `seed_demo.sql`, pour les éditeurs
qui refusent plusieurs commandes (« cannot insert multiple commands into a prepared statement »).

## Espace client

`api/session.js` gère la connexion, les données du client et la déconnexion. Il lit l'adresse de la base dans
`DATABASE_URL` (ou `POSTGRES_URL`), ajoutée par Vercel quand la base est reliée au projet.
Seuls les comptes `users` actifs avec un `password_hash` peuvent se connecter. Le rôle `client` ouvre l'espace client, les autres ouvrent `/admin`.
