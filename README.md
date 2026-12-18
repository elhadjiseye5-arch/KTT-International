# KTT International — site web

Site vitrine bilingue (français / anglais) de KTT International – Key of Transit and Transport, transitaire basé à Dakar.

## Contenu

- **Accueil** : suivi rapide, trajet Chine → Dakar animé au défilement, les trois pôles (KTT Logistics, KTT China Cargo, KTT Payment Services).
- **Transit**, **China Cargo**, **Paiements** : présentation des services.
- **Suivi** : recherche par référence KTT, référence cargo ou numéro de conteneur (données de démonstration : `KTT-24871`, `KTT-24790`).
- **Devis** : formulaire en 3 étapes avec accusé de réception et envoi possible sur WhatsApp.
- **Partenaires**, **Contact**, **Espace client** (maquette).

## Lancer en local

Aucune dépendance ni étape de build. Ouvrez `index.html`, ou servez le dossier :

```bash
python3 -m http.server 8765
```

## Fichiers

- `index.html` : toutes les pages (navigation par ancres `#transit`, `#suivi`, `#devis`…)
- `styles.css` : styles (palette du cahier des charges : #10294F, #E9A4C6, #B6C2D1, rouge du logo #B3123E)
- `app.js` : langue, navigation, trajet animé, suivi, formulaires
- `assets/logo.jpg` : logo

## À compléter avant mise en ligne

- Numéro WhatsApp : `CONFIG.whatsapp` en haut de `app.js` (actuellement provisoire).
- Téléphone, e-mail et horaires dans la page Contact (marqués « à confirmer »).
- Brancher le suivi sur les systèmes du partenaire China Cargo et de KTT ; les formulaires et l'espace client n'envoient encore rien à un serveur.
- Valider les délais indicatifs, la liste des marchandises refusées et les logos partenaires.
