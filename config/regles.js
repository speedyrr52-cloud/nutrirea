/*
 * NutriRéa — TOUTES les règles de calcul sont ici, et seulement ici.
 * Pour changer un seuil, une cible ou un coefficient : modifier la valeur
 * dans ce fichier, puis relancer les tests (node tests/calculs.test.js).
 *
 * Sources :
 *  [F4]   HAS/SFAR 2026, « Nutrition clinique de l'adulte en phase périopératoire
 *         et en soins critiques », figure 4 (phases, cibles, voie d'administration).
 *  [F9]   Même recommandation, figure 9 (syndrome de renutrition inappropriée).
 *  [HAS]  Fiche HAS « Diagnostic de la dénutrition chez l'enfant, l'adulte et la
 *         personne de 70 ans et plus », novembre 2021 (vérifiée sur la fiche officielle).
 *  [GNRI] Bouillanne et al., Am J Clin Nutr 2005.
 *  [CONUT] Ignacio de Ulíbarri et al., Nutr Hosp 2005.
 *  [SERV] Règle de service donnée par le médecin réanimateur.
 *  [A VALIDER] Valeur par défaut, à confirmer par le médecin (cahier des charges §11).
 */
(function (root) {
  // Version de l'appli, affichée en bas de la page : à mettre à jour à chaque modification.
  var APP_VERSION = '1.4';
  var APP_DATE = '14/12/2026';

  var REGLES = {
    APP_VERSION: APP_VERSION,
    APP_DATE: APP_DATE,

    // ---------- Poids de référence [SERV] ----------
    poids: {
      seuilObesiteIMC: 30,          // IMC >= 30 -> poids ajusté
      imcPoidsIdeal: 25,            // poids idéal (obèse) = 25 x taille(m)²
      coefAjustement: 0.25          // ajusté = (réel - idéal) x 0,25 + idéal
    },

    // ---------- Valeurs aberrantes (saisie refusée en dehors) ----------
    limites: {
      age:       { min: 18,  max: 120, unite: 'ans' },
      taille:    { min: 120, max: 230, unite: 'cm' },
      poids:     { min: 25,  max: 300, unite: 'kg' },
      jour:      { min: 0,   max: 365, unite: 'jour' },
      nad:       { min: 0,   max: 10,  unite: 'µg/kg/min' },
      nadMgH:    { min: 0,   max: 30,  unite: 'mg/h' },
      propofol:  { min: 0,   max: 100, unite: 'mL/h' },
      volume:    { min: 0,   max: 10000, unite: 'mL/j' },
      concentration: { min: 0, max: 70, unite: '%' },
      citrate:   { min: 0,   max: 500, unite: 'g/j' },
      albumine:  { min: 5,   max: 70,  unite: 'g/L' },
      lymphocytes: { min: 0, max: 50000, unite: '/mm³' },
      cholesterol: { min: 0.1, max: 15, unite: 'g/L ou mmol/L' },
      ion:       { min: 0.05, max: 10, unite: 'mmol/L' }
    },

    // ---------- Phase clinique [F4] ----------
    phase: {
      // Noradrénaline saisie en mg/h (vitesse de la seringue) puis convertie :
      // µg/kg/min = mg/h × 1000 / 60 / poids réel sec (kg), arrondi à 3 décimales.
      nadDecimales: 3,
      // [SERV] Seuils choisis par le service (la figure 4 donne 0,2–0,3 et arrêt > 0,3) :
      nadMaxNutrition: 0.4,         // > 0,4 µg/kg/min -> pas de nutrition
      nadZoneEvaluation: 0.3,       // 0,3 à 0,4 -> zone d'évaluation individuelle
      precoceJourMax: 2,            // J0 à J2 (48 premières heures) -> phase aiguë précoce
      tardiveJourMax: 7             // J3 à J7 -> aiguë tardive ; > J7 -> réhabilitation si critères
    },

    // ---------- Cibles par phase, par kg de poids de référence et par jour [F4] ----------
    // kcal et prot : [min, max] ; min = 0 quand la figure donne seulement « ≤ ».
    cibles: {
      instable:  { nom: 'Instabilité majeure — pas de nutrition', court: 'Pas de nutrition', couleur: 'violet', kcal: null, prot: null },
      precoce:   { nom: 'Phase aiguë précoce (≤ 48 h)', court: 'Aiguë précoce', couleur: 'rouge', kcal: [0, 10], prot: [0, 0.4] },
      tardive:   { nom: 'Phase aiguë tardive — stabilisation (J3–J7)', court: 'Aiguë tardive', couleur: 'jaune', kcal: [10, 20], prot: [0, 0.9] },
      rehab:     { nom: 'Réhabilitation (> J7)', court: 'Réhabilitation', couleur: 'vert', kcal: [20, 25], prot: [1.2, 1.5] },
      protRehabIRA: 0.9             // g/kg/j en réhabilitation si IRA sans épuration extra-rénale
    },

    // ---------- Calories non nutritionnelles [SERV] ----------
    nonNutri: {
      propofolKcalParMl: 1.1,       // propofol 1 % : 1,1 kcal/mL
      citrateForfait: 200,          // kcal / 24 h si EER au citrate
      citrateKcalParG: 3,           // option avancée : kcal par g de citrate
      g5KcalParMl: 0.2,             // glucosé 5 % : 100 kcal pour 500 mL
      glucoseKcalParG: 4            // autre soluté glucosé : 4 kcal par g de glucose
    },

    // ---------- Dénutrition ----------
    denutrition: {
      ageSeuilPersonneAgee: 70,     // [HAS] fiche adulte < 70 ans / fiche >= 70 ans
      // [HAS] critère phénotypique « perte de poids »
      perteDiag: { unMois: 5, sixMois: 10, habituel: 10 },      // >= x %
      perteSevere: { unMois: 10, sixMois: 15, habituel: 15 },   // >= x %
      // [HAS] IMC
      imcDiag: { adulte: 18.5, age: 22 },                       // < x -> critère phénotypique
      imcSevere: { adulte: 17, age: 20 },                       // adulte : <= 17 ; >= 70 ans : < 20
      // [HAS] albumine (sévérité seulement, jamais diagnostic)
      albumineSevere: 30,                                       // adulte : <= 30 g/L ; >= 70 ans : < 30 g/L
      // [GNRI]
      gnri: {
        coefAlbumine: 1.489, coefPoids: 41.7,
        // Poids idéal de Lorentz (taille en cm) : homme t-100-(t-150)/4 ; femme t-100-(t-150)/2,5
        lorentzDiviseur: { H: 4, F: 2.5 },
        // > 98 pas de risque ; 92 à 98 risque faible ; 82 à < 92 modéré ; < 82 majeur
        seuilAucun: 98, seuilFaible: 92, seuilModere: 82,
        seuilDenutri: 92            // [A VALIDER] GNRI < 92 -> dénutri
      },
      // [CONUT] barème (seuils : la valeur doit être >= seuil pour avoir ce nombre de points)
      conut: {
        albumine:    [ { min: 35, pts: 0 }, { min: 30, pts: 2 }, { min: 25, pts: 4 }, { min: -Infinity, pts: 6 } ],   // g/L
        lymphocytes: [ { min: 1600, pts: 0 }, { min: 1200, pts: 1 }, { min: 800, pts: 2 }, { min: -Infinity, pts: 3 } ], // /mm³
        cholesterol: [ { min: 1.80, pts: 0 }, { min: 1.40, pts: 1 }, { min: 1.00, pts: 2 }, { min: -Infinity, pts: 3 } ], // g/L
        mmolVersGL: 0.3867,
        classes: [ { max: 1, label: 'Normal' }, { max: 4, label: 'Léger' }, { max: 8, label: 'Modéré' }, { max: 12, label: 'Sévère' } ],
        seuilDenutri: 5                                         // [A VALIDER] CONUT >= 5 -> dénutri
      },
      // [SERV] délai maximal de démarrage de la nutrition (J0 = intervention)
      delaiDenutri: 4,
      delaiNonDenutri: 5
    },

    // ---------- Syndrome de renutrition inappropriée [F9] ----------
    sri: {
      nbFacteursRisque: 1,          // [A VALIDER] à risque si >= 1 facteur
      imcRisque: 18.5,              // IMC < 18,5 -> facteur coché automatiquement
      kcalInitiation: 10,           // kcal/kg/j au démarrage
      coefPalier: 1.25,             // [A VALIDER] palier suivant = palier précédent x 1,25
      joursParPalier: 2,            // [A VALIDER] un palier tous les 2 jours
      dureeMaxJours: 10,            // progression sur 7 à 10 jours
      baisseAlertePct: 10,          // baisse >= 10 % de Ph, K ou Mg -> alerte (figure : 10–20 %)
      baissePhosphoreMmol: 0.16,    // ou baisse du phosphore > 0,16 mmol/L
      thiamine: '200–300 mg/j'
    }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = REGLES;
  else root.REGLES = REGLES;
})(this);
