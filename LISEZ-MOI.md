# NutriRéa

Aide au calcul des apports caloriques et protéiques du patient adulte en réanimation (dont le post-opératoire),
d'après les recommandations HAS/SFAR 2026 (figures 4 et 9) et les règles de service.
**Ne remplace pas le jugement clinique.**

## Utiliser l'appli

Ouvrir `index.html` dans un navigateur (ou la version en ligne si elle a été publiée).
Rien à installer. Aucune donnée n'est enregistrée ni envoyée : tout est calculé sur l'appareil
et effacé à la fermeture de la page. Le bouton **Nouveau patient** remet tout à zéro.

Étapes : Patient → Phase (et voie d'administration) → Calories non nutritionnelles → Dénutrition → SRI → Synthèse.
On peut aller directement à la synthèse à tout moment (onglet « Synthèse » ou clic sur la barre résumé).

## Modifier une règle (seuil, cible, coefficient)

Toutes les valeurs sont dans **un seul fichier** : `config/regles.js`, avec la source de chacune.
Les valeurs marquées `[A VALIDER]` sont les valeurs par défaut à confirmer par le médecin :
nombre de facteurs de risque de SRI (1), palier SRI (× 1,25 tous les 2 jours), seuils GNRI < 92 et CONUT ≥ 5.

À chaque modification, mettre à jour `APP_VERSION` et `APP_DATE` en haut de `config/regles.js`
(affichés en bas de la page). Puis relancer les tests :

```
node tests/calculs.test.js
```

## Fichiers

- `index.html` — la page
- `config/regles.js` — toutes les règles
- `js/calculs.js` — les calculs (fonctions pures)
- `js/app.js` — l'affichage
- `css/style.css` — le style (thème sombre bleu nuit / sarcelle)
- `tests/calculs.test.js` — les 12 tests obligatoires du cahier des charges, plus quelques autres

## Points vérifiés et choix faits

- Critères HAS de dénutrition vérifiés sur la fiche officielle HAS de novembre 2021 (adulte 18–69 ans et 70 ans et plus).
  Ajout par rapport au cahier des charges : critère de sévérité « perte ≥ 15 % par rapport au poids habituel avant la maladie ».
- Sévérité de la dénutrition : évaluée avec les seuils HAS (IMC, perte de poids, albumine) dès que le patient est dénutri, quelle que soit la méthode positive.
- Plan SRI : chaque palier est plafonné à la cible maximale de la phase prévue ce jour-là (selon le jour J et l'état actuel du patient).
- Champs Oui/Non de la phase : valeurs par défaut « non » (et « oui » pour gazométrie contrôlée) ; à vérifier à chaque patient.
- Noradrénaline non renseignée : comptée à 0 (signalé à l'écran).
- Noradrénaline saisie en mg/h, convertie en µg/kg/min avec le poids réel sec (mg/h × 1000 ÷ 60 ÷ poids).
- Seuils de noradrénaline choisis par le service (v1.3) : zone d'évaluation 0,3–0,4 µg/kg/min, pas de nutrition au-dessus de 0,4
  (la figure 4 HAS/SFAR donne 0,2–0,3 et arrêt au-dessus de 0,3 ; le test n° 9 du cahier des charges a été adapté).
