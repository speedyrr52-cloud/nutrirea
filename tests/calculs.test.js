/*
 * Tests obligatoires du cahier des charges (§10).
 * Lancer : node tests/calculs.test.js   (depuis le dossier nutrirea)
 */
var assert = require('assert');
var C = require('../js/calculs.js');

var ok = 0, ko = 0;
function test(nom, fn) {
  try { fn(); ok++; console.log('  OK   ' + nom); }
  catch (e) { ko++; console.log('  ÉCHEC ' + nom + '\n       ' + e.message); }
}
function r(x, d) { return C.arrondi(x, d || 0); }

console.log('NutriRéa — tests des calculs\n');

test('1. Poids — H 175 cm 80 kg : IMC 26,1, poids de référence 80 kg', function () {
  var p = C.poidsReference(80, 175);
  assert.strictEqual(r(p.imc, 1), 26.1);
  assert.strictEqual(p.methode, 'reel');
  assert.strictEqual(p.poidsRef, 80);
});
test('1. Phase tardive : 800–1600 kcal/j, ≤ 72 g/j', function () {
  var c = C.ciblesPhase('tardive', 80, false);
  assert.deepStrictEqual(c.kcal.map(function (x) { return r(x); }), [800, 1600]);
  assert.strictEqual(r(c.prot[1], 1), 72);
});
test('1. Réhabilitation : 1600–2000 kcal/j, 96–120 g/j', function () {
  var c = C.ciblesPhase('rehab', 80, false);
  assert.deepStrictEqual(c.kcal.map(function (x) { return r(x); }), [1600, 2000]);
  assert.deepStrictEqual(c.prot.map(function (x) { return r(x, 1); }), [96, 120]);
});
test('1. Réhabilitation + IRA sans EER : 72 g/j', function () {
  var c = C.ciblesPhase('rehab', 80, true);
  assert.deepStrictEqual(c.prot.map(function (x) { return r(x, 1); }), [72, 72]);
});

test('2. Obèse — F 165 cm 120 kg : IMC 44,1, idéal 68,1, ajusté 81,0', function () {
  var p = C.poidsReference(120, 165);
  assert.strictEqual(r(p.imc, 1), 44.1);
  assert.strictEqual(p.methode, 'ajuste');
  assert.strictEqual(r(p.poidsIdeal, 1), 68.1);
  assert.strictEqual(r(p.poidsRef, 1), 81.0);
});
test('2. Phase précoce : ≤ 810 kcal/j, ≤ 32,4 g/j', function () {
  var p = C.poidsReference(120, 165);
  var c = C.ciblesPhase('precoce', p.poidsRef, false);
  assert.strictEqual(r(c.kcal[1]), 810);
  assert.strictEqual(r(c.prot[1], 1), 32.4);
});

test('3. IMC = 30 exactement → poids ajusté', function () {
  var p = C.poidsReference(120, 200); // 120 / 2² = 30
  assert.strictEqual(p.imc, 30);
  assert.strictEqual(p.methode, 'ajuste');
});

test('4. Calories non nutritionnelles = 664 kcal ; reste 146 kcal (cas 2, précoce)', function () {
  var n = C.caloriesNonNutritionnelles({ propofol: 10, g5: 1000, citrate: true });
  var parCle = {}; n.detail.forEach(function (d) { parCle[d.cle] = r(d.kcal); });
  assert.strictEqual(parCle.propofol, 264);
  assert.strictEqual(parCle.g5, 200);
  assert.strictEqual(parCle.citrate, 200);
  assert.strictEqual(r(n.total), 664);
  var p = C.poidsReference(120, 165);
  var c = C.ciblesPhase('precoce', p.poidsRef, false);
  var reste = C.caloriesRestantes(c.kcal, n.total);
  assert.strictEqual(r(reste.max), 146);
  assert.strictEqual(reste.alerte, null);
});
test('4b. Citrate en g/j remplace le forfait (50 g → 150 kcal)', function () {
  var n = C.caloriesNonNutritionnelles({ citrate: true, citrateDose: 50 });
  assert.strictEqual(r(n.total), 150);
});

test('5. Non nutritionnelles ≥ cible → alerte rouge, reste 0', function () {
  var reste = C.caloriesRestantes([0, 600], 664);
  assert.strictEqual(reste.alerte, 'rouge');
  assert.strictEqual(reste.min, 0);
  assert.strictEqual(reste.max, 0);
  var egal = C.caloriesRestantes([0, 664], 664);
  assert.strictEqual(egal.alerte, 'rouge');
});

test('6. GNRI — H 170 cm 60 kg albumine 30 : Lorentz 65, GNRI 83,2, modéré, dénutri', function () {
  var lor = C.lorentz('H', 170);
  assert.strictEqual(lor, 65);
  var g = C.gnri(30, 60, lor);
  assert.strictEqual(r(g.valeur, 1), 83.2);
  assert.strictEqual(g.classe, 'Risque modéré');
  assert.strictEqual(g.positif, true);
});
test('6b. Lorentz femme 165 cm = 59 kg', function () {
  assert.strictEqual(C.lorentz('F', 165), 59);
});

test('7. GNRI plafonné : poids > poids idéal → rapport = 1', function () {
  var g = C.gnri(40, 90, 65);
  assert.strictEqual(g.ratio, 1);
  assert.strictEqual(g.plafonne, true);
  assert.strictEqual(r(g.valeur, 2), r(1.489 * 40 + 41.7, 2));
});

test('8. CONUT — albumine 28 + lymphocytes 1000 + cholestérol 1,50 = 7, modéré, dénutri', function () {
  var c = C.conut(28, 1000, 1.5);
  assert.deepStrictEqual(c.points, { albumine: 4, lymphocytes: 2, cholesterol: 1 });
  assert.strictEqual(c.score, 7);
  assert.strictEqual(c.classe, 'Modéré');
  assert.strictEqual(c.positif, true);
});
test('8b. CONUT cholestérol en mmol/L (3,88 mmol/L ≈ 1,50 g/L → 1 point)', function () {
  var gl = C.cholesterolGL(3.88, 'mmol');
  assert.strictEqual(r(gl, 2), 1.5);
  assert.strictEqual(C.conut(28, 1000, gl).score, 7);
});

// Seuils du service (v1.3) : zone d'évaluation 0,3–0,4 µg/kg/min, pas de nutrition > 0,4.
// (Le cahier des charges initial testait 0,35 -> pas de nutrition et 0,25 -> zone : seuils de la figure 4, remplacés.)
test('9. Noradrénaline 0,45 → pas de nutrition', function () {
  assert.strictEqual(C.proposerPhase({ nad: 0.45, jour: 1 }).phase, 'instable');
});
test('9. Noradrénaline 0,35 → zone d\'évaluation individuelle', function () {
  var p = C.proposerPhase({ nad: 0.35, jour: 1 });
  assert.strictEqual(p.zoneEvaluation, true);
  assert.strictEqual(p.phase, 'precoce');
});
test('9. Noradrénaline 0,25 stable → phase précoce, hors zone d\'évaluation', function () {
  var p = C.proposerPhase({ nad: 0.25, jour: 1 });
  assert.strictEqual(p.phase, 'precoce');
  assert.strictEqual(p.zoneEvaluation, false);
});
test('9. Noradrénaline 0,1 stable à J1 → phase précoce', function () {
  var p = C.proposerPhase({ nad: 0.1, jour: 1, gazoControlee: true });
  assert.strictEqual(p.phase, 'precoce');
  assert.strictEqual(p.zoneEvaluation, false);
});
test('9b. Bornes : 0,3 et 0,4 = zone d\'évaluation ; 0,401 = pas de nutrition ; J3 tardive ; J8 sans critères tardive ; J8 extubé+mobilisé réhab', function () {
  assert.strictEqual(C.proposerPhase({ nad: 0.3, jour: 1 }).zoneEvaluation, true);
  assert.strictEqual(C.proposerPhase({ nad: 0.4, jour: 1 }).zoneEvaluation, true);
  assert.strictEqual(C.proposerPhase({ nad: 0.4, jour: 1 }).phase, 'precoce');
  assert.strictEqual(C.proposerPhase({ nad: 0.401, jour: 1 }).phase, 'instable');
  assert.strictEqual(C.proposerPhase({ nad: 0.299, jour: 1 }).zoneEvaluation, false);
  assert.strictEqual(C.proposerPhase({ nad: 0, jour: 3 }).phase, 'tardive');
  var j8 = C.proposerPhase({ nad: 0, jour: 8 });
  assert.strictEqual(j8.phase, 'tardive');
  assert.ok(j8.mention);
  assert.strictEqual(C.proposerPhase({ nad: 0, jour: 8, extube: true, mobilise: true }).phase, 'rehab');
  assert.strictEqual(C.proposerPhase({ nad: 0, jour: 1, gazoControlee: false }).phase, 'instable');
  var f = C.proposerPhase({ nad: 0.5, jour: 1, force: 'tardive' });
  assert.strictEqual(f.phase, 'tardive');
  assert.strictEqual(f.manuel, true);
});

test('9c. Conversion noradrénaline mg/h → µg/kg/min (poids réel sec)', function () {
  assert.strictEqual(C.convertirNad(1.2, 80), 0.25);     // 1,2 × 1000 / 60 / 80
  assert.strictEqual(C.convertirNad(1, 80), 0.208);
  assert.strictEqual(C.convertirNad(1.44, 80), 0.3);     // pile 0,3 : début de la zone d'évaluation
  assert.strictEqual(C.convertirNad(1.92, 80), 0.4);     // pile 0,4 : encore zone d'évaluation, pas d'arrêt
  assert.strictEqual(C.convertirNad(1, null), null);
});
test('9d. Phase à partir du débit en mg/h', function () {
  function phase(debit, poids, unite) {
    return C.calculer({ patient: { taille: 175, poids: poids, jour: 1 }, phase: { nadDebit: debit, nadUnite: unite || 'mgh', gazoControlee: true } });
  }
  assert.strictEqual(phase(2, 80).phase.phase, 'instable');            // 0,417 µg/kg/min
  assert.strictEqual(phase(1.92, 80).phase.zoneEvaluation, true);      // 0,4
  assert.strictEqual(phase(1.5, 80).phase.zoneEvaluation, true);       // 0,313
  assert.strictEqual(phase(1.44, 80).phase.zoneEvaluation, true);      // 0,3
  assert.strictEqual(phase(1.2, 80).phase.zoneEvaluation, false);      // 0,25
  var ok = phase(0.5, 80);                                              // 0,104
  assert.strictEqual(ok.phase.phase, 'precoce');
  assert.strictEqual(ok.nad.ugKgMin, 0.104);
  var sansPoids = phase(1, null);
  assert.strictEqual(sansPoids.phase.phase, null);                     // pas de proposition sans poids
  assert.ok(/poids/.test(sansPoids.phase.mention));
  assert.strictEqual(phase(0.35, 80, 'ugkgmin').phase.zoneEvaluation, true);
});

test('10. Délai — dénutri J4 sans nutrition → alerte ; non dénutri J4 → non ; J5 → alerte', function () {
  assert.strictEqual(C.delaiDemarrage(true, 4, false).alerte, true);
  assert.strictEqual(C.delaiDemarrage(false, 4, false).alerte, false);
  assert.strictEqual(C.delaiDemarrage(false, 5, false).alerte, true);
  assert.strictEqual(C.delaiDemarrage(true, 6, true).alerte, false);
});

test('11. SRI — 70 kg : 700 → 875 → 1094 → 1367 → 1709, plafonné à la cible', function () {
  var plan = C.planSRI(70, 1750);
  assert.deepStrictEqual(plan.map(function (x) { return r(x.kcal); }), [700, 875, 1094, 1367, 1709, 1750]);
  assert.strictEqual(plan[5].plafonne, true);
  assert.deepStrictEqual(plan.map(function (x) { return x.jourPlan; }), [0, 2, 4, 6, 8, 10]);
  var plan2 = C.planSRI(70, 1400);
  assert.deepStrictEqual(plan2.map(function (x) { return r(x.kcal); }), [700, 875, 1094, 1367, 1400]);
});

test('12. Alerte SRI — phosphore 1,00 → 0,82 : alerte (−0,18 mmol/L, −18 %)', function () {
  var a = C.alerteSRI({ ph: 1.0 }, { ph: 0.82 });
  assert.strictEqual(a.alerte, true);
  assert.strictEqual(a.details[0].baisse, 0.18);
  assert.strictEqual(r(a.details[0].pct), 18);
});
test('12b. Baisse de 10 % exactement → alerte ; baisse de 5 % → pas d\'alerte', function () {
  assert.strictEqual(C.alerteSRI({ k: 4.0 }, { k: 3.6 }).alerte, true);
  assert.strictEqual(C.alerteSRI({ mg: 1.0 }, { mg: 0.9 }).alerte, true);
  assert.strictEqual(C.alerteSRI({ k: 4.0 }, { k: 3.8 }).alerte, false);
});

test('HAS — adulte : perte 12 % en 6 mois + agression → dénutri ; sévère si albumine ≤ 30', function () {
  var h = C.criteresHAS({ age: 50, imc: 22, pertePct: 12, delai: 'sixMois', agression: true, albumine: 30 });
  assert.strictEqual(h.positif, true);
  assert.deepStrictEqual(h.criteresSevere, ['Albumine ≤ 30 g/L']);
  var s = C.statutDenutrition(h, null, null, null);
  assert.strictEqual(s.denutri, true);
  assert.strictEqual(s.severite, 'sévère');
});
test('HAS — ≥ 70 ans : IMC 21 = critère ; albumine 30 = pas sévère ; IMC 19,5 = sévère', function () {
  var h = C.criteresHAS({ age: 75, imc: 21, agression: true, albumine: 30 });
  assert.strictEqual(h.positif, true);
  assert.strictEqual(h.criteresSevere.length, 0);
  assert.strictEqual(C.criteresHAS({ age: 75, imc: 19.5, agression: true }).criteresSevere.length, 1);
});
test('HAS — phénotypique sans étiologique → pas dénutri ; choix manuel du médecin prioritaire', function () {
  var h = C.criteresHAS({ age: 50, imc: 17.5 });
  assert.strictEqual(h.positif, false);
  assert.strictEqual(C.statutDenutrition(h, null, null, null).denutri, false);
  assert.strictEqual(C.statutDenutrition(h, null, null, true).denutri, true);
});

test('Synthèse — SRI limite la cible du jour (70 kg, J4 tardive, nutrition débutée J3)', function () {
  var res = C.calculer({
    patient: { sexe: 'H', age: 60, taille: 175, poids: 70, jour: 4 },
    phase: { nad: 0, gazoControlee: true },
    denut: { nutritionDebutee: true, jourDebut: 3 },
    sri: { facteurs: { polymed: true } }
  });
  assert.strictEqual(res.phase.phase, 'tardive');
  assert.strictEqual(res.sri.aRisque, true);
  assert.strictEqual(r(res.sri.palierDuJour), 700);   // J4 = 2e jour de nutrition -> encore le 1er palier
  assert.deepStrictEqual(res.kcalCible.map(function (x) { return r(x); }), [700, 700]);
  assert.strictEqual(res.sriLimite, true);
});

console.log('\n' + ok + ' réussi(s), ' + ko + ' échec(s).');
process.exitCode = ko ? 1 : 0;
