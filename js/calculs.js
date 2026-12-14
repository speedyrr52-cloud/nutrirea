/*
 * NutriRéa — fonctions de calcul pures (aucun accès à la page, aucun stockage).
 * Toutes les valeurs viennent de config/regles.js.
 * Testées par tests/calculs.test.js.
 */
(function (root) {
  var R = (typeof module !== 'undefined' && module.exports) ? require('../config/regles.js') : root.REGLES;

  function num(x) { return typeof x === 'number' && isFinite(x); }
  function arrondi(x, d) { var p = Math.pow(10, d || 0); return Math.round(x * p) / p; }

  // ---------------- Poids ----------------
  function imc(poids, tailleCm) {
    if (!num(poids) || !num(tailleCm) || tailleCm <= 0) return null;
    var m = tailleCm / 100;
    return poids / (m * m);
  }

  function poidsReference(poids, tailleCm) {
    var i = imc(poids, tailleCm);
    if (i === null) return null;
    var m = tailleCm / 100;
    if (i + 1e-9 < R.poids.seuilObesiteIMC) {
      return { imc: i, methode: 'reel', poidsRef: poids, poidsIdeal: null,
        explication: 'IMC < ' + R.poids.seuilObesiteIMC + ' : poids réel sec' };
    }
    var ideal = R.poids.imcPoidsIdeal * m * m;
    var ajuste = (poids - ideal) * R.poids.coefAjustement + ideal;
    return { imc: i, methode: 'ajuste', poidsRef: ajuste, poidsIdeal: ideal,
      explication: 'IMC ≥ ' + R.poids.seuilObesiteIMC + ' : poids ajusté = (poids réel − poids idéal) × ' +
        String(R.poids.coefAjustement).replace('.', ',') + ' + poids idéal (poids idéal = ' + R.poids.imcPoidsIdeal + ' × taille²)' };
  }

  // ---------------- Phase (figure 4) ----------------
  // Phase « par le jour », pour un patient stable.
  function phaseParJour(jour, extube, mobilise) {
    if (!num(jour)) return null;
    if (jour <= R.phase.precoceJourMax) return 'precoce';
    if (jour <= R.phase.tardiveJourMax) return 'tardive';
    return (extube && mobilise) ? 'rehab' : 'tardive';
  }

  // Noradrénaline : mg/h (seringue électrique) -> µg/kg/min avec le poids réel sec.
  function convertirNad(mgH, poids) {
    if (!num(mgH) || !num(poids) || poids <= 0) return null;
    return arrondi(mgH * 1000 / 60 / poids, R.phase.nadDecimales);
  }

  function proposerPhase(p) {
    p = p || {};
    if (p.nadAConvertir && !p.force) {
      return { phase: null, zoneEvaluation: false, motifs: [], manuel: false, nadNonRenseignee: false, source: 'Figure 4',
        mention: 'Renseignez le poids du patient pour convertir la noradrénaline (mg/h → µg/kg/min).' };
    }
    var nad = num(p.nad) ? p.nad : 0;
    var motifs = [];
    if (nad > R.phase.nadMaxNutrition) motifs.push('noradrénaline > ' + fr(R.phase.nadMaxNutrition) + ' µg/kg/min');
    if (p.catecholAugm) motifs.push('catécholamines en augmentation');
    if (p.lactatesAugm) motifs.push('lactates en augmentation / hyperlactatémie non contrôlée');
    if (p.hypoperfusion) motifs.push("signes d'hypoperfusion");
    if (p.gazoControlee === false) motifs.push('gazométrie non contrôlée');

    var res = { phase: null, zoneEvaluation: false, motifs: motifs, mention: null, manuel: false,
      nadNonRenseignee: !num(p.nad), source: 'Figure 4' };

    if (p.force) {
      res.phase = p.force; res.manuel = true; res.source = 'Phase choisie manuellement';
      return res;
    }
    if (motifs.length) {
      res.phase = 'instable';
      res.source = 'Figure 4 — instabilité majeure';
      return res;
    }
    res.phase = phaseParJour(p.jour, p.extube, p.mobilise);
    if (res.phase === null) { res.mention = 'Renseignez le jour (J0 = intervention) pour proposer une phase.'; return res; }
    if (nad >= R.phase.nadZoneEvaluation) {
      res.zoneEvaluation = true;
      res.mention = 'Noradrénaline entre ' + fr(R.phase.nadZoneEvaluation) + ' et ' + fr(R.phase.nadMaxNutrition) +
        ' µg/kg/min : zone d\'évaluation individuelle, décision médicale.';
    }
    if (p.jour > R.phase.tardiveJourMax && res.phase === 'tardive') {
      var m = 'Après J' + R.phase.tardiveJourMax + ' : critères de réhabilitation non remplis (patient extubé ET mobilisé / exercice débuté), on reste en phase aiguë tardive.';
      res.mention = res.mention ? res.mention + ' ' + m : m;
    }
    res.source = 'Figure 4 — ' + R.cibles[res.phase].court.toLowerCase();
    return res;
  }

  // ---------------- Cibles (figure 4) ----------------
  function ciblesPhase(phase, poidsRef, ira) {
    var c = R.cibles[phase];
    if (!c) return null;
    if (!c.kcal) return { phase: phase, nutrition: false, kcalKg: null, protKg: null, kcal: null, prot: null };
    var protKg = c.prot.slice();
    var protIRA = false;
    if (phase === 'rehab' && ira) { protKg = [R.cibles.protRehabIRA, R.cibles.protRehabIRA]; protIRA = true; }
    var out = { phase: phase, nutrition: true, kcalKg: c.kcal.slice(), protKg: protKg, protIRA: protIRA, kcal: null, prot: null };
    if (num(poidsRef)) {
      out.kcal = [c.kcal[0] * poidsRef, c.kcal[1] * poidsRef];
      out.prot = [protKg[0] * poidsRef, protKg[1] * poidsRef];
    }
    return out;
  }

  // ---------------- Calories non nutritionnelles ----------------
  function caloriesNonNutritionnelles(n) {
    n = n || {};
    var C = R.nonNutri, detail = [];
    if (num(n.propofol) && n.propofol > 0)
      detail.push({ cle: 'propofol', label: 'Propofol ' + fr(n.propofol) + ' mL/h × 24 h × ' + fr(C.propofolKcalParMl) + ' kcal/mL', kcal: n.propofol * 24 * C.propofolKcalParMl });
    if (n.citrate) {
      if (num(n.citrateDose) && n.citrateDose > 0)
        detail.push({ cle: 'citrate', label: 'Citrate ' + fr(n.citrateDose) + ' g/j × ' + C.citrateKcalParG + ' kcal/g', kcal: n.citrateDose * C.citrateKcalParG });
      else
        detail.push({ cle: 'citrate', label: 'Épuration au citrate (forfait)', kcal: C.citrateForfait });
    }
    if (num(n.g5) && n.g5 > 0)
      detail.push({ cle: 'g5', label: 'Glucosé 5 % ' + fr(n.g5) + ' mL/j', kcal: n.g5 * C.g5KcalParMl });
    if (num(n.autreVolume) && n.autreVolume > 0 && num(n.autreConc) && n.autreConc > 0)
      detail.push({ cle: 'autre', label: 'Glucosé ' + fr(n.autreConc) + ' % ' + fr(n.autreVolume) + ' mL/j', kcal: n.autreVolume * n.autreConc / 100 * C.glucoseKcalParG });
    var total = detail.reduce(function (s, d) { return s + d.kcal; }, 0);
    return { detail: detail, total: total };
  }

  // kcal = [min, max] cible ; renvoie ce qu'il reste à apporter par la nutrition (jamais négatif).
  function caloriesRestantes(kcal, nnc) {
    if (!kcal) return null;
    nnc = nnc || 0;
    var min = Math.max(0, kcal[0] - nnc), max = Math.max(0, kcal[1] - nnc);
    var alerte = null;
    if (nnc > 0 && nnc >= kcal[1] - 1e-9) alerte = 'rouge';
    else if (nnc > 0 && kcal[0] > 0 && nnc >= kcal[0] - 1e-9) alerte = 'orange';
    return { min: min, max: max, alerte: alerte };
  }

  // ---------------- Voie d'administration ----------------
  var CI_LABELS = {
    hemorragie: 'Hémorragie digestive haute non contrôlée',
    ischemie: 'Ischémie intestinale suspectée ou avérée',
    occlusion: 'Occlusion intestinale',
    compartiment: 'Syndrome du compartiment abdominal',
    fistule: "Fistule digestive à haut débit en l'absence d'accès distal",
    autre: 'Autre contre-indication'
  };
  function voieAdministration(ci, autreTexte) {
    ci = ci || {};
    var motifs = [];
    Object.keys(CI_LABELS).forEach(function (k) {
      if (ci[k]) motifs.push(k === 'autre' && autreTexte ? 'Autre : ' + autreTexte : CI_LABELS[k]);
    });
    return { voie: motifs.length ? 'parenterale' : 'enterale', motifs: motifs };
  }

  // ---------------- Dénutrition ----------------
  function lorentz(sexe, tailleCm) {
    var d = R.denutrition.gnri.lorentzDiviseur[sexe];
    if (!d || !num(tailleCm)) return null;
    return tailleCm - 100 - (tailleCm - 150) / d;
  }

  function gnri(albumine, poids, poidsIdeal) {
    var G = R.denutrition.gnri;
    if (!num(albumine) || !num(poids) || !num(poidsIdeal) || poidsIdeal <= 0) return null;
    var ratio = poids >= poidsIdeal ? 1 : poids / poidsIdeal;
    var v = G.coefAlbumine * albumine + G.coefPoids * ratio;
    var vr = arrondi(v, 1);
    var classe = vr > G.seuilAucun ? 'Pas de risque' : vr >= G.seuilFaible ? 'Risque faible' : vr >= G.seuilModere ? 'Risque modéré' : 'Risque majeur';
    return { valeur: v, ratio: ratio, plafonne: poids >= poidsIdeal, classe: classe, positif: vr < G.seuilDenutri };
  }

  function points(bareme, v) {
    for (var i = 0; i < bareme.length; i++) if (v >= bareme[i].min - 1e-9) return bareme[i].pts;
    return bareme[bareme.length - 1].pts;
  }
  function cholesterolGL(valeur, unite) {
    if (!num(valeur)) return null;
    return unite === 'mmol' ? valeur * R.denutrition.conut.mmolVersGL : valeur;
  }
  function conut(albumine, lymphocytes, cholGL) {
    var C = R.denutrition.conut;
    if (!num(albumine) || !num(lymphocytes) || !num(cholGL)) return null;
    var pA = points(C.albumine, albumine), pL = points(C.lymphocytes, lymphocytes), pC = points(C.cholesterol, arrondi(cholGL, 2));
    var score = pA + pL + pC, classe = C.classes[C.classes.length - 1].label;
    for (var i = 0; i < C.classes.length; i++) if (score <= C.classes[i].max) { classe = C.classes[i].label; break; }
    return { score: score, points: { albumine: pA, lymphocytes: pL, cholesterol: pC }, classe: classe, positif: score >= C.seuilDenutri };
  }

  function pertePoidsPct(habituel, actuel) {
    if (!num(habituel) || !num(actuel) || habituel <= 0) return null;
    return arrondi((habituel - actuel) / habituel * 100, 2);
  }

  var DELAI_LABEL = { unMois: 'en 1 mois', sixMois: 'en 6 mois', habituel: 'par rapport au poids habituel avant la maladie' };

  // Critères HAS (fiche novembre 2021). d = { age, imc, pertePct, delai, masseMusc, apportsReduits, absorption, agression, albumine }
  function criteresHAS(d) {
    var D = R.denutrition;
    if (!num(d.age)) return null;
    var age = d.age >= D.ageSeuilPersonneAgee;
    var ref = age ? 'HAS 2021 — 70 ans et plus' : 'HAS — adulte de 18 à 69 ans';
    var phen = [], etio = [], sev = [];
    var perte = num(d.pertePct) ? d.pertePct : null;
    var delai = d.delai || 'sixMois';
    if (perte !== null && perte >= D.perteDiag[delai]) phen.push('Perte de poids ' + fr(arrondi(perte, 1)) + ' % ' + DELAI_LABEL[delai]);
    var seuilImc = age ? D.imcDiag.age : D.imcDiag.adulte;
    if (num(d.imc) && d.imc < seuilImc) phen.push('IMC < ' + fr(seuilImc));
    if (d.masseMusc) phen.push(age ? 'Sarcopénie confirmée' : 'Réduction quantifiée de la masse / fonction musculaire');
    if (d.apportsReduits) etio.push('Réduction des apports');
    if (d.absorption) etio.push('Absorption réduite');
    if (d.agression) etio.push("Situation d'agression");
    // Critères de sévérité (utilisés une fois la dénutrition établie)
    if (num(d.imc)) {
      if (age ? d.imc < D.imcSevere.age : d.imc <= D.imcSevere.adulte) sev.push('IMC ' + (age ? '< ' : '≤ ') + fr(age ? D.imcSevere.age : D.imcSevere.adulte));
    }
    if (perte !== null && perte >= D.perteSevere[delai]) sev.push('Perte ≥ ' + D.perteSevere[delai] + ' % ' + DELAI_LABEL[delai]);
    if (num(d.albumine)) {
      if (age ? d.albumine < D.albumineSevere : d.albumine <= D.albumineSevere) sev.push('Albumine ' + (age ? '< ' : '≤ ') + D.albumineSevere + ' g/L');
    }
    return { referentiel: ref, personneAgee: age, phenotypiques: phen, etiologiques: etio,
      positif: phen.length > 0 && etio.length > 0, criteresSevere: sev };
  }

  function statutDenutrition(has, g, c, override) {
    var methodes = [];
    if (has && has.positif) methodes.push('Critères HAS');
    if (g && g.positif) methodes.push('GNRI < ' + R.denutrition.gnri.seuilDenutri);
    if (c && c.positif) methodes.push('CONUT ≥ ' + R.denutrition.conut.seuilDenutri);
    var auto = methodes.length > 0;
    var denutri = (override === true || override === false) ? override : auto;
    var severite = null;
    if (denutri) severite = (has && has.criteresSevere.length) ? 'sévère' : 'modérée';
    return { auto: auto, denutri: denutri, manuel: (override === true || override === false), methodes: methodes, severite: severite };
  }

  function delaiDemarrage(denutri, jour, nutritionDebutee) {
    var jourMax = denutri ? R.denutrition.delaiDenutri : R.denutrition.delaiNonDenutri;
    return { jourMax: jourMax, alerte: !nutritionDebutee && num(jour) && jour >= jourMax };
  }

  // ---------------- SRI (figure 9) ----------------
  var SRI_FACTEURS = {
    imc: 'IMC < 18,5 kg/m²',
    perte: 'Perte de poids récente (5–10 %)',
    ingesta: 'Diminution des ingesta (50–75 %) ou jeûne prolongé',
    ions: 'Hypokaliémie, hypophosphatémie ou hypomagnésémie',
    chronique: 'Maladie chronique (cancer, alcoolisme chronique, malabsorption, maladie neurodégénérative, anorexie)',
    polymed: 'Polymédication'
  };
  // facteurs.imc : null = automatique (selon l'IMC), true/false = choix du médecin.
  function risqueSRI(facteurs, imcVal) {
    facteurs = facteurs || {};
    var imcAuto = num(imcVal) && imcVal < R.sri.imcRisque;
    var coches = {};
    Object.keys(SRI_FACTEURS).forEach(function (k) {
      coches[k] = k === 'imc' ? (facteurs.imc === null || facteurs.imc === undefined ? imcAuto : !!facteurs.imc) : !!facteurs[k];
    });
    var nb = Object.keys(coches).filter(function (k) { return coches[k]; }).length;
    return { coches: coches, imcAuto: imcAuto, nb: nb, aRisque: nb >= R.sri.nbFacteursRisque };
  }

  // Palier SRI (kcal/j) au jour d de nutrition (d = 0 le premier jour).
  function palierSRI(poidsRef, d) {
    var k = Math.floor(Math.max(0, d) / R.sri.joursParPalier);
    return poidsRef * R.sri.kcalInitiation * Math.pow(R.sri.coefPalier, k);
  }

  // Plan de progression : un palier tous les joursParPalier jours, jusqu'au plafond.
  // plafond : nombre (kcal/j) ou fonction(jourDePlan) -> kcal/j (ou null si pas de nutrition).
  function planSRI(poidsRef, plafond) {
    if (!num(poidsRef)) return [];
    var capDe = function (d) { return typeof plafond === 'function' ? plafond(d) : plafond; };
    var capFinal = capDe(1000);
    var rows = [], step = R.sri.joursParPalier;
    for (var k = 0; k < 15; k++) {
      var d = k * step;
      var brut = palierSRI(poidsRef, d);
      var cap = capDe(d);
      var plaf = num(cap) && brut >= cap;
      rows.push({ jourPlan: d, kcalBrut: brut, kcal: plaf ? cap : brut, plafonne: plaf });
      if (plaf && (!num(capFinal) || cap >= capFinal - 1e-9)) break;
      if (!num(capFinal) && d >= R.sri.dureeMaxJours) break;
    }
    return rows;
  }

  // ref / jour : { ph, k, mg } en mmol/L
  function alerteSRI(ref, jour) {
    ref = ref || {}; jour = jour || {};
    var noms = { ph: 'Phosphore', k: 'Potassium', mg: 'Magnésium' }, details = [], alerte = false;
    Object.keys(noms).forEach(function (ion) {
      if (!num(ref[ion]) || !num(jour[ion]) || ref[ion] <= 0) return;
      var baisse = arrondi(ref[ion] - jour[ion], 3);
      var pct = arrondi(baisse / ref[ion] * 100, 2);
      var motif = [];
      if (pct >= R.sri.baisseAlertePct) motif.push('baisse de ' + fr(arrondi(pct, 0)) + ' %');
      if (ion === 'ph' && baisse > R.sri.baissePhosphoreMmol) motif.push('baisse de ' + fr(baisse) + ' mmol/L (> ' + fr(R.sri.baissePhosphoreMmol) + ')');
      if (motif.length) alerte = true;
      details.push({ ion: ion, nom: noms[ion], baisse: baisse, pct: pct, alerte: motif.length > 0, motif: motif.join(' et ') });
    });
    return { alerte: alerte, details: details };
  }

  // ---------------- Tout le calcul ----------------
  function calculer(e) {
    var p = e.patient || {}, out = { alertes: [] };
    var pr = poidsReference(p.poids, p.taille);
    out.poids = pr;
    var poidsRef = pr ? pr.poidsRef : null;

    // Populations non couvertes
    var nc = p.nonCouverts || {};
    out.nonCouverts = Object.keys(nc).filter(function (k) { return nc[k]; });

    // Phase
    var ph = Object.assign({}, e.phase || {}, { jour: p.jour });
    // Débit de noradrénaline : en mg/h (converti avec le poids réel sec) ou directement en µg/kg/min.
    out.nad = null;
    if (ph.nadUnite === 'mgh') {
      ph.nad = num(ph.nadDebit) ? convertirNad(ph.nadDebit, p.poids) : null;
      ph.nadAConvertir = num(ph.nadDebit) && ph.nad === null;
      if (ph.nad !== null) out.nad = { mgH: ph.nadDebit, poids: p.poids, ugKgMin: ph.nad };
    } else if (ph.nadUnite === 'ugkgmin') {
      ph.nad = num(ph.nadDebit) ? ph.nadDebit : null;
    }
    out.phase = proposerPhase(ph);
    out.phase.nadValeur = num(ph.nad) ? ph.nad : null;
    out.cibles = out.phase.phase ? ciblesPhase(out.phase.phase, poidsRef, p.ira) : null;

    // Dénutrition
    var dn = e.denut || {};
    var pctPerte = pertePoidsPct(dn.poidsHabituel, p.poids);
    var lor = lorentz(p.sexe, p.taille);
    out.denut = {
      pertePct: pctPerte, lorentz: lor,
      has: criteresHAS({ age: p.age, imc: pr ? pr.imc : null, pertePct: pctPerte, delai: dn.delai, masseMusc: dn.masseMusc,
        apportsReduits: dn.apportsReduits, absorption: dn.absorption, agression: dn.agression, albumine: dn.albumine }),
      gnri: gnri(dn.albumine, p.poids, lor),
      conut: conut(dn.albumine, dn.lymphocytes, cholesterolGL(dn.cholesterol, dn.cholUnite))
    };
    out.denut.statut = statutDenutrition(out.denut.has, out.denut.gnri, out.denut.conut, dn.override);
    out.delai = delaiDemarrage(out.denut.statut.denutri, p.jour, dn.nutritionDebutee);

    // SRI
    var s = e.sri || {};
    out.sri = risqueSRI(s.facteurs, pr ? pr.imc : null);
    out.sri.alerteIons = alerteSRI(s.ref, s.jour);
    out.sri.plan = [];
    out.sri.palierDuJour = null;
    var jourDebut = (dn.nutritionDebutee && num(dn.jourDebut)) ? dn.jourDebut : (num(p.jour) ? p.jour : 0);
    if (out.sri.aRisque && num(poidsRef) && out.cibles && out.cibles.nutrition) {
      var plafond = function (d) {
        var phaseJ = out.phase.manuel ? out.phase.phase
          : out.phase.phase === 'instable' ? null
          : phaseParJour(jourDebut + d, ph.extube, ph.mobilise);
        var c = phaseJ ? ciblesPhase(phaseJ, poidsRef, p.ira) : null;
        return c && c.kcal ? c.kcal[1] : null;
      };
      out.sri.plan = planSRI(poidsRef, plafond).map(function (r) { r.jour = jourDebut + r.jourPlan; return r; });
      var dPlan = num(p.jour) ? Math.max(0, p.jour - jourDebut) : 0;
      out.sri.palierDuJour = palierSRI(poidsRef, dPlan);
    }

    // Cible effective du jour = min(cible de phase, palier SRI)
    var kcal = out.cibles && out.cibles.kcal ? out.cibles.kcal.slice() : null;
    out.sriLimite = false;
    if (kcal && out.sri.palierDuJour !== null && out.sri.palierDuJour < kcal[1]) {
      kcal = [Math.min(kcal[0], out.sri.palierDuJour), out.sri.palierDuJour];
      out.sriLimite = true;
    }
    out.kcalCible = kcal;

    // Calories non nutritionnelles
    var nn = Object.assign({}, e.nonNutri || {}, { citrate: !!p.eerCitrate });
    out.nonNutri = caloriesNonNutritionnelles(nn);
    out.restant = caloriesRestantes(kcal, out.nonNutri.total);

    // Voie
    var v = e.voie || {};
    out.voie = voieAdministration(v.ci, v.autreTexte);

    // Alertes (rouge d'abord)
    var A = out.alertes;
    if (out.phase.phase === 'instable') A.push({ niveau: 'rouge', texte: 'Instabilité majeure : pas de nutrition (' + out.phase.motifs.join(', ') + ').' });
    if (out.restant && out.restant.alerte === 'rouge') A.push({ niveau: 'rouge', texte: 'Calories non nutritionnelles (' + Math.round(out.nonNutri.total) + ' kcal) ≥ cible du jour : rien à apporter par la nutrition.' });
    if (out.delai.alerte) A.push({ niveau: 'rouge', texte: 'Délai dépassé : la nutrition devait démarrer au plus tard à J' + out.delai.jourMax + (out.denut.statut.denutri ? ' (patient dénutri, coûte que coûte).' : '.') });
    if (out.sri.alerteIons.alerte) A.push({ niveau: 'rouge', texte: 'Alerte SRI : ' + out.sri.alerteIons.details.filter(function (d) { return d.alerte; }).map(function (d) { return d.nom + ' ' + d.motif; }).join(' ; ') + '. Diminuer les apports ou arrêt 24–48 h.' });
    if (out.restant && out.restant.alerte === 'orange') A.push({ niveau: 'orange', texte: 'Calories non nutritionnelles au-dessus de la borne basse de la cible.' });
    if (out.phase.zoneEvaluation && !out.phase.manuel) A.push({ niveau: 'orange', texte: out.phase.mention });
    if (out.nonCouverts.length) A.push({ niveau: 'orange', texte: 'Recommandations non applicables telles quelles à ce patient, adapter au cas par cas.' });
    return out;
  }

  // Nombre au format français (virgule).
  function fr(x, d) {
    if (!num(x)) return '—';
    var v = d === undefined ? x : arrondi(x, d);
    return String(v).replace('.', ',');
  }

  var API = {
    arrondi: arrondi, fr: fr, imc: imc, convertirNad: convertirNad, poidsReference: poidsReference, phaseParJour: phaseParJour, proposerPhase: proposerPhase,
    ciblesPhase: ciblesPhase, caloriesNonNutritionnelles: caloriesNonNutritionnelles, caloriesRestantes: caloriesRestantes,
    voieAdministration: voieAdministration, CI_LABELS: CI_LABELS, lorentz: lorentz, gnri: gnri, conut: conut,
    cholesterolGL: cholesterolGL, pertePoidsPct: pertePoidsPct, criteresHAS: criteresHAS, statutDenutrition: statutDenutrition,
    delaiDemarrage: delaiDemarrage, SRI_FACTEURS: SRI_FACTEURS, risqueSRI: risqueSRI, palierSRI: palierSRI, planSRI: planSRI,
    alerteSRI: alerteSRI, calculer: calculer
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.NutriCalc = API;
})(this);
