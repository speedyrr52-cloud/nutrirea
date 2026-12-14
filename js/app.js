/* NutriRéa — interface. Aucune donnée n'est stockée (pas de localStorage, pas de réseau). */
(function () {
  'use strict';
  var R = window.REGLES, C = window.NutriCalc;
  var form = document.getElementById('form');
  var S;                     // état des saisies (en mémoire seulement)
  var res;                   // dernier résultat de calcul
  var STEPS = ['patient', 'phase', 'calories', 'denutrition', 'sri', 'synthese'];
  var current = 'patient';

  // ---------- utilitaires ----------
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, kids) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    (Array.isArray(kids) ? kids : kids === undefined ? [] : [kids]).forEach(function (k) {
      if (k === null || k === undefined || k === false) return;
      n.appendChild(typeof k === 'string' || typeof k === 'number' ? document.createTextNode(String(k)) : k);
    });
    return n;
  }
  function put(id, kids) { var n = $(id); n.textContent = ''; (Array.isArray(kids) ? kids : [kids]).forEach(function (k) { if (k) n.appendChild(k); }); }
  function getK(path) { return path.split('.').reduce(function (o, k) { return o == null ? undefined : o[k]; }, S); }
  function setK(path, v) {
    var ks = path.split('.'), o = S;
    for (var i = 0; i < ks.length - 1; i++) { if (o[ks[i]] == null || typeof o[ks[i]] !== 'object') o[ks[i]] = {}; o = o[ks[i]]; }
    o[ks[ks.length - 1]] = v;
  }
  function n(x, d) {
    if (typeof x !== 'number' || !isFinite(x)) return '—';
    d = d || 0;
    return x.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function nkg(x) { return x.toLocaleString('fr-FR', { maximumFractionDigits: 2 }); } // valeurs par kg : 0,4 / 10 / 1,2
  var NN_COURT = { propofol: 'propofol', citrate: 'citrate', g5: 'G5 %', autre: 'autre glucosé' };
  function range(a, d, u) {
    if (!a) return '—';
    if (Math.abs(a[0] - a[1]) < 1e-9) return n(a[1], d) + ' ' + u;
    if (a[0] <= 0) return '≤ ' + n(a[1], d) + ' ' + u;
    return n(a[0], d) + '–' + n(a[1], d) + ' ' + u;
  }
  function rangeKg(a, u) {
    if (!a) return '—';
    if (Math.abs(a[0] - a[1]) < 1e-9) return nkg(a[1]) + ' ' + u;
    if (a[0] <= 0) return '≤ ' + nkg(a[1]) + ' ' + u;
    return nkg(a[0]) + '–' + nkg(a[1]) + ' ' + u;
  }
  var PHASE_COUL = { instable: 'violet', precoce: 'rouge', tardive: 'jaune', rehab: 'vert' };
  function chip(phase, zone) {
    if (!phase) return el('span', 'chip gris', 'Phase non déterminée');
    return el('span', 'chip ' + (zone ? 'orange' : PHASE_COUL[phase]), R.cibles[phase].court + (zone ? ' — à évaluer' : ''));
  }
  function alertBox(niveau, texte) { return el('div', 'alert ' + niveau, [el('span', 'ico', niveau === 'rouge' ? '!' : niveau === 'orange' ? '!' : 'i'), el('span', '', texte)]); }
  function kv(label, value, source) {
    return el('div', 'kv', [el('span', 'k', label), el('span', 'v', value), source ? el('span', 's', source) : null]);
  }

  // ---------- état initial ----------
  function etatInitial() {
    S = { patient: { nonCouverts: {} }, phase: {}, nonNutri: {}, voie: { ci: {} }, denut: { cholUnite: 'gL', delai: 'sixMois', override: null },
      sri: { facteurs: { imc: null }, ref: {}, jour: {} } };
    form.querySelectorAll('.seg[data-k]').forEach(function (seg) {
      var def = seg.getAttribute('data-def');
      setK(seg.getAttribute('data-k'), seg.getAttribute('data-type') === 'bool' ? (def === null ? null : def === 'true') : null);
    });
    form.querySelectorAll('select[data-k]').forEach(function (s) { setK(s.getAttribute('data-k'), s.value || null); });
  }

  // ---------- saisie ----------
  function lireNombre(input) {
    var raw = input.value.trim().replace(/\s/g, '').replace(',', '.');
    var errEl = input.closest('.field') ? input.closest('.field').querySelector('.err') : null;
    var msg = '';
    var v = null;
    if (raw !== '') {
      v = Number(raw);
      var lim = R.limites[input.getAttribute('data-lim')];
      if (!isFinite(v)) { msg = 'Nombre attendu'; v = null; }
      else if (lim && (v < lim.min || v > lim.max)) {
        msg = 'Valeur attendue entre ' + n(lim.min, lim.min % 1 ? 2 : 0) + ' et ' + n(lim.max) + ' ' + lim.unite;
        v = null;
      } else if (input.getAttribute('data-lim') === 'jour' && v % 1) { msg = 'Nombre entier attendu'; v = null; }
    }
    input.classList.toggle('bad', !!msg);
    if (errEl) errEl.textContent = msg;
    else input.title = msg;
    return v;
  }

  form.addEventListener('input', function (e) {
    var t = e.target, k = t.getAttribute('data-k');
    if (!k) return;
    if (t.type === 'checkbox') return;
    if (t.tagName === 'SELECT') return;
    if (t.getAttribute('data-type') === 'text') setK(k, t.value.trim() || null);
    else setK(k, lireNombre(t));
    update();
  });
  form.addEventListener('change', function (e) {
    var t = e.target, k = t.getAttribute('data-k');
    if (t.id === 'chk-denutri') { S.denut.override = t.checked; update(); return; }
    if (t.id === 'chk-sri-imc') { S.sri.facteurs.imc = t.checked; update(); return; }
    if (!k) return;
    if (t.type === 'checkbox') {
      setK(k, t.checked);
      form.querySelectorAll('input[type=checkbox][data-k="' + k + '"]').forEach(function (o) { o.checked = t.checked; });
    } else if (t.tagName === 'SELECT') {
      setK(k, t.value || null);
      if (k === 'phase.nadUnite') {   // changer d'unité efface le débit, pour ne pas lire des µg/kg/min comme des mg/h
        var inp = form.querySelector('input[data-k="phase.nadDebit"]');
        inp.setAttribute('data-lim', t.value === 'mgh' ? 'nadMgH' : 'nad');
        inp.value = '';
        S.phase.nadDebit = lireNombre(inp);
        inp.focus();
      }
    }
    update();
  });
  form.addEventListener('click', function (e) {
    var b = e.target.closest('.seg[data-k] button');
    if (!b) return;
    var seg = b.parentNode, k = seg.getAttribute('data-k'), v = b.getAttribute('data-v');
    if (seg.getAttribute('data-type') === 'bool') v = v === 'true';
    setK(k, v);
    update();
  });
  $('denutri-auto').addEventListener('click', function () { S.denut.override = null; update(); });

  // ---------- navigation ----------
  function goTo(step, scroll) {
    current = step;
    document.querySelectorAll('section.step').forEach(function (s) { s.hidden = s.getAttribute('data-step') !== step; });
    document.querySelectorAll('#steps button').forEach(function (b) {
      var on = b.getAttribute('data-step') === step;
      b.classList.toggle('on', on);
      if (on) { b.setAttribute('aria-current', 'step'); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } else b.removeAttribute('aria-current');
    });
    var i = STEPS.indexOf(step);
    $('prev').hidden = i === 0;
    $('next').hidden = i === STEPS.length - 1;
    $('next').textContent = i === STEPS.length - 2 ? 'Voir la synthèse →' : 'Suivant →';
    if (scroll !== false) {
      var top = document.querySelector('.sticky').offsetTop;
      if (window.scrollY > top) window.scrollTo(0, top);
    }
  }
  $('steps').addEventListener('click', function (e) { var b = e.target.closest('button[data-step]'); if (b) goTo(b.getAttribute('data-step')); });
  $('prev').addEventListener('click', function () { goTo(STEPS[Math.max(0, STEPS.indexOf(current) - 1)]); });
  $('next').addEventListener('click', function () { goTo(STEPS[Math.min(STEPS.length - 1, STEPS.indexOf(current) + 1)]); });
  $('strip').addEventListener('click', function () { goTo('synthese'); });

  $('reset').addEventListener('click', function () {
    if (!window.confirm('Effacer toutes les saisies pour un nouveau patient ?')) return;
    form.reset();
    form.querySelector('input[data-k="phase.nadDebit"]').setAttribute('data-lim', 'nadMgH');
    form.querySelectorAll('.bad').forEach(function (i) { i.classList.remove('bad'); });
    form.querySelectorAll('.err').forEach(function (i) { i.textContent = ''; });
    $('copy-msg').textContent = '';
    etatInitial();
    update();
    goTo('patient');
    window.scrollTo(0, 0);
  });

  // ---------- rendu ----------
  function syncControls() {
    form.querySelectorAll('.seg[data-k]').forEach(function (seg) {
      var v = getK(seg.getAttribute('data-k'));
      seg.querySelectorAll('button').forEach(function (b) {
        var bv = b.getAttribute('data-v');
        var on = seg.getAttribute('data-type') === 'bool' ? (v === (bv === 'true')) : v === bv;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    });
    $('f-jourdebut').hidden = !S.denut.nutritionDebutee;
    var conv = '';
    if (res.nad) conv = '= ' + n(res.nad.ugKgMin, 3) + ' µg/kg/min (' + n(res.nad.mgH, 2) + ' mg/h × 1000 ÷ 60 ÷ ' + n(res.nad.poids, 1) + ' kg)';
    else if (S.phase.nadUnite === 'mgh' && typeof S.phase.nadDebit === 'number') conv = 'Renseignez le poids (page Patient) pour convertir en µg/kg/min.';
    $('nad-conv').textContent = conv;
    $('nad-conv').classList.toggle('warn', !res.nad && !!conv);
    $('f-ci-autre').hidden = !S.voie.ci.autre;
    // cases automatiques modifiables
    $('chk-denutri').checked = res.denut.statut.denutri;
    $('denutri-auto').hidden = !res.denut.statut.manuel;
    $('chk-sri-imc').checked = res.sri.coches.imc;
    $('sri-imc-note').textContent = S.sri.facteurs.imc === null ? (res.sri.imcAuto ? '(coché automatiquement)' : '') : '(choix manuel)';
    $('lbl-muscle').textContent = res.denut.has && res.denut.has.personneAgee
      ? 'Sarcopénie confirmée (réduction quantifiée de la force et de la masse musculaire)'
      : 'Réduction quantifiée de la masse et/ou de la fonction musculaire';
  }

  function renderPoids() {
    var p = res.poids;
    if (!p) { put('out-poids', el('p', 'empty', 'Renseignez la taille et le poids pour calculer le poids de référence.')); return; }
    put('out-poids', [
      el('div', 'big-figures', [
        el('div', 'fig', [el('span', 'fig-l', 'IMC'), el('span', 'fig-v', n(p.imc, 1)), el('span', 'fig-u', 'kg/m²')]),
        el('div', 'fig main', [el('span', 'fig-l', 'Poids de référence'), el('span', 'fig-v', n(p.poidsRef, 1)), el('span', 'fig-u', 'kg')])
      ]),
      p.methode === 'reel'
        ? el('p', 'why', [el('b', '', 'Poids réel sec utilisé'), ' (IMC < ' + R.poids.seuilObesiteIMC + ').'])
        : el('p', 'why', [el('b', '', 'Poids ajusté utilisé'), ' (IMC ≥ ' + R.poids.seuilObesiteIMC + ') : poids idéal = ' + R.poids.imcPoidsIdeal +
            ' × taille² = ' + n(p.poidsIdeal, 1) + ' kg ; poids ajusté = (poids réel − poids idéal) × ' + n(R.poids.coefAjustement, 2) + ' + poids idéal.'])
    ]);
  }

  function renderNonCouverts() {
    put('out-noncouverts', res.nonCouverts.length ? alertBox('orange', 'Recommandations non applicables telles quelles à ce patient, adapter au cas par cas.') : null);
  }

  var RAPPELS = {
    instable: ['Pas de nutrition tant que l\'instabilité persiste. Réévaluer.'],
    precoce: ['Initiation possible d\'un support nutritionnel dans les 48 h ; cibles basses.', 'Les calories non nutritionnelles sont incluses dans la cible.'],
    tardive: ['Ascension progressive des apports, surveillance et titration.',
      'Surveillance digestive : vomissements, régurgitations, diarrhée, distension, pression intra-abdominale.',
      'Surveillance métabolique : phosphate, magnésium, potassium, glycémie / insuline, triglycérides, bilan hépatique, urée.'],
    rehab: ['Stratégie multimodale : évaluation de la dénutrition et de la fonction musculaire, mobilisation, exercice physique, atteinte des cibles protidiques.',
      'Dépistage et prise en charge de la dysphagie post-extubation.', 'Suivi des apports post-réanimation par l\'équipe diététique.']
  };

  function renderPhase() {
    var ph = res.phase, kids = [];
    kids.push(el('div', 'phase-line', [chip(ph.phase, ph.zoneEvaluation), el('span', 'src', ph.manuel ? 'Phase choisie manuellement' : ph.phase ? 'Proposée — ' + ph.source : '')]));
    if (ph.phase && !ph.manuel) kids.push(el('p', 'why', R.cibles[ph.phase].nom));
    if (ph.motifs.length && ph.phase === 'instable' && !ph.manuel) kids.push(el('p', 'why', 'Motif : ' + ph.motifs.join(', ') + '.'));
    if (ph.mention && !ph.manuel) kids.push(alertBox(ph.zoneEvaluation ? 'orange' : 'info', ph.mention));
    if (ph.nadNonRenseignee && !ph.manuel) kids.push(el('p', 'note', 'Noradrénaline non renseignée : considérée à 0.'));
    put('out-phase', kids);
  }

  function renderCibles() {
    var c = res.cibles, kids = [];
    if (!c) { put('out-cibles', el('p', 'empty', 'Phase non déterminée.')); return; }
    if (!c.nutrition) { put('out-cibles', [alertBox('violet', 'Pas de nutrition.'), rappels(c.phase)]); return; }
    if (!res.poids) kids.push(el('p', 'empty', 'Renseignez la taille et le poids pour avoir les valeurs par jour.'));
    kids.push(el('div', 'targets', [
      el('div', 'target', [el('span', 'fig-l', 'Calories'), el('span', 'fig-v', c.kcal ? range(res.kcalCible, 0, 'kcal/j') : '—'),
        el('span', 'fig-u', rangeKg(c.kcalKg, 'kcal/kg/j') + (res.sriLimite ? ' — limité par le plan SRI' : ''))]),
      el('div', 'target', [el('span', 'fig-l', 'Protéines'), el('span', 'fig-v', c.prot ? range(c.prot, 1, 'g/j') : '—'),
        el('span', 'fig-u', rangeKg(c.protKg, 'g/kg/j') + (c.protIRA ? ' — IRA sans épuration' : ''))])
    ]));
    kids.push(el('p', 'src', res.phase.manuel ? 'Phase choisie manuellement — cibles figure 4' : res.phase.source));
    if (res.sriLimite) kids.push(alertBox('info', 'Patient à risque de SRI : la cible du jour est le palier du plan de progression (' + n(res.sri.palierDuJour) + ' kcal/j).'));
    kids.push(rappels(c.phase));
    put('out-cibles', kids);
  }
  function rappels(phase) {
    return el('ul', 'list', RAPPELS[phase].map(function (t) { return el('li', '', t); }));
  }

  function renderVoie() {
    var v = res.voie;
    put('out-voie', v.voie === 'enterale'
      ? el('div', 'phase-line', [el('span', 'chip vert', 'Voie entérale'), el('span', 'src', 'Figure 4 — en priorité')])
      : [el('div', 'phase-line', [el('span', 'chip rouge', 'Voie parentérale'), el('span', 'src', 'Figure 4 — contre-indication à l\'entérale')]),
         el('p', 'why', v.motifs.join(' ; ') + '. Les cibles restent identiques.')]);
  }

  function renderNonNutri() {
    var nn = res.nonNutri, kids = [];
    if (nn.detail.length) {
      kids.push(el('table', 'tbl', [el('tbody', '', nn.detail.map(function (d) {
        return el('tr', '', [el('td', '', d.label), el('td', 'num', n(d.kcal) + ' kcal')]);
      }).concat([el('tr', 'total', [el('td', '', 'Total'), el('td', 'num', n(nn.total) + ' kcal/j')])]))]));
    } else kids.push(el('p', 'empty', 'Aucune calorie non nutritionnelle saisie.'));
    if (res.kcalCible) {
      kids.push(el('div', 'targets', [
        el('div', 'target', [el('span', 'fig-l', 'Cible du jour'), el('span', 'fig-v', range(res.kcalCible, 0, 'kcal/j'))]),
        el('div', 'target main', [el('span', 'fig-l', 'À apporter par la nutrition'), el('span', 'fig-v', range([res.restant.min, res.restant.max], 0, 'kcal/j'))])
      ]));
      if (res.restant.alerte === 'rouge') kids.push(alertBox('rouge', 'Les calories non nutritionnelles atteignent ou dépassent la cible : rien à apporter par la nutrition.'));
      else if (res.restant.alerte === 'orange') kids.push(alertBox('orange', 'Les calories non nutritionnelles dépassent la borne basse de la cible.'));
    } else if (res.cibles && !res.cibles.nutrition) kids.push(alertBox('violet', 'Pas de nutrition (instabilité majeure).'));
    else kids.push(el('p', 'empty', 'Renseignez le patient et la phase pour calculer ce qu\'il reste à apporter.'));
    put('out-nonnutri', kids);
  }

  function renderDenut() {
    var d = res.denut, h = d.has;
    $('has-ref').textContent = h ? h.referentiel + ' : 1 critère phénotypique + 1 critère étiologique.' : '1 critère phénotypique + 1 critère étiologique (référentiel selon l\'âge).';
    var kids = [];
    if (typeof d.pertePct === 'number') kids.push(el('p', 'why', 'Perte de poids : ' + n(d.pertePct, 1) + ' %'));
    if (!h) kids.push(el('p', 'empty', 'Renseignez l\'âge (page Patient) pour appliquer les critères HAS.'));
    else {
      kids.push(el('div', 'phase-line', [el('span', 'chip ' + (h.positif ? 'rouge' : 'gris'), h.positif ? 'Critères HAS positifs' : 'Critères HAS non remplis')]));
      kids.push(el('p', 'why', 'Phénotypique : ' + (h.phenotypiques.join(', ') || 'aucun') + '. Étiologique : ' + (h.etiologiques.join(', ') || 'aucun') + '.'));
    }
    put('out-has', kids);

    var g = d.gnri;
    put('out-gnri', g ? [
      el('div', 'big-figures', [el('div', 'fig main', [el('span', 'fig-l', 'GNRI'), el('span', 'fig-v', n(g.valeur, 1)), el('span', 'fig-u', g.classe)])]),
      el('p', 'why', 'Poids idéal de Lorentz : ' + n(d.lorentz, 1) + ' kg' + (g.plafonne ? ' ; poids ≥ poids idéal, rapport fixé à 1.' : '.')),
      el('p', 'src', g.positif ? 'Positif (GNRI < ' + R.denutrition.gnri.seuilDenutri + ')' : 'Négatif')
    ] : el('p', 'empty', 'Renseignez sexe, taille, poids et albumine.'));

    var c = d.conut;
    put('out-conut', c ? [
      el('div', 'big-figures', [el('div', 'fig main', [el('span', 'fig-l', 'CONUT'), el('span', 'fig-v', String(c.score)), el('span', 'fig-u', c.classe + ' (sur 12)')])]),
      el('p', 'why', 'Albumine ' + c.points.albumine + ' + lymphocytes ' + c.points.lymphocytes + ' + cholestérol ' + c.points.cholesterol + ' points.'),
      el('p', 'src', c.positif ? 'Positif (CONUT ≥ ' + R.denutrition.conut.seuilDenutri + ')' : 'Négatif')
    ] : el('p', 'empty', 'Renseignez albumine, lymphocytes et cholestérol.'));

    var s = d.statut, sk = [];
    var nonEvalue = !s.manuel && !h && !g && !c;
    sk.push(el('div', 'phase-line', [el('span', 'chip ' + (nonEvalue ? 'gris' : s.denutri ? 'rouge' : 'vert'),
      nonEvalue ? 'Non évaluée' : s.denutri ? 'Dénutri' + (s.severite ? ' — ' + s.severite : '') : 'Non dénutri'),
      el('span', 'src', s.manuel ? 'Choix du médecin (calcul automatique : ' + (s.auto ? 'dénutri' : 'non dénutri') + ')' : 'Calcul automatique')]));
    sk.push(el('p', 'why', 'Méthodes positives : ' + (s.methodes.join(', ') || 'aucune') + '.'));
    if (s.denutri && h) sk.push(el('p', 'why', 'Critères de sévérité : ' + (h.criteresSevere.join(', ') || 'aucun → dénutrition modérée') + '.'));
    put('out-statut', sk);

    var dl = res.delai;
    put('out-delai', [
      el('p', 'why', [el('b', '', 'Délai maximal de démarrage : J' + dl.jourMax), ' (' + (s.denutri ? 'patient dénutri, coûte que coûte' : 'patient non dénutri') + ').' +
        (S.denut.nutritionDebutee ? ' Nutrition débutée.' : '')]),
      dl.alerte ? alertBox('rouge', 'Le délai est atteint et la nutrition n\'a pas démarré.') : null
    ]);
  }

  function renderSRI() {
    var s = res.sri, kids = [];
    kids.push(el('div', 'phase-line', [el('span', 'chip ' + (s.aRisque ? 'rouge' : 'vert'), s.aRisque ? 'À risque de SRI' : 'Pas de risque identifié'),
      el('span', 'src', s.nb + ' facteur' + (s.nb > 1 ? 's' : '') + ' (seuil : ' + R.sri.nbFacteursRisque + ') — figure 9')]));
    if (s.aRisque) {
      var init = res.poids ? ' soit ' + n(res.poids.poidsRef * R.sri.kcalInitiation) + ' kcal/j' : '';
      kids.push(el('h3', '', 'Prévention'));
      kids.push(el('ul', 'list', [
        el('li', '', 'Corriger les troubles ioniques avant l\'initiation de la nutrition.'),
        el('li', '', 'Initiation à ≈ ' + R.sri.kcalInitiation + ' kcal/kg/j' + init + '.'),
        el('li', '', 'Augmentation progressive sur 7 à 10 jours, par paliers de +25 % selon la tolérance.'),
        el('li', '', 'Thiamine ' + R.sri.thiamine + '.'),
        el('li', '', 'Micronutriments (dose journalière).'),
        el('li', '', 'Surveillance quotidienne : ionogramme et ECG.')
      ]));
    }
    put('out-sri', kids);

    $('card-plan').hidden = !s.aRisque;
    if (s.aRisque) {
      if (!s.plan.length) put('out-plan', el('p', 'empty', res.cibles && !res.cibles.nutrition ? 'Pas de nutrition pour le moment.' : 'Renseignez taille, poids et jour pour calculer le plan.'));
      else {
        var jour = S.patient.jour;
        put('out-plan', [
          el('p', 'note', 'Un palier tous les ' + R.sri.joursParPalier + ' jours (× ' + n(R.sri.coefPalier, 2) + '), plafonné à la cible de la phase. ' +
            (S.denut.nutritionDebutee && typeof S.denut.jourDebut === 'number' ? 'Départ : J' + S.denut.jourDebut + ' (début de la nutrition).' : 'Départ : aujourd\'hui.')),
          el('div', 'table-scroll', el('table', 'tbl', [
            el('thead', '', el('tr', '', [el('th', '', 'Jour'), el('th', 'num', 'Palier'), el('th', '', '')])),
            el('tbody', '', s.plan.map(function (r) {
              var auj = typeof jour === 'number' && jour >= r.jour && jour < r.jour + R.sri.joursParPalier;
              return el('tr', auj ? 'today' : '', [el('td', '', 'J' + r.jour + (R.sri.joursParPalier > 1 ? '–J' + (r.jour + R.sri.joursParPalier - 1) : '')),
                el('td', 'num', n(r.kcal) + ' kcal/j'), el('td', 'muted', (r.plafonne ? 'cible de phase atteinte' : '') + (auj ? (r.plafonne ? ' · ' : '') + 'aujourd\'hui' : ''))]);
            }))
          ]))
        ]);
      }
    }

    var a = s.alerteIons, ik = [];
    a.details.forEach(function (d) {
      ik.push(el('p', 'why', d.nom + ' : ' + (d.baisse > 0 ? 'baisse de ' + n(d.baisse, 2) + ' mmol/L (' + n(d.pct, 0) + ' %)' : 'pas de baisse') + (d.alerte ? ' — alerte' : '')));
    });
    if (a.alerte) {
      ik.push(alertBox('rouge', 'Alerte SRI (baisse de 10–20 % ou phosphore −' + n(R.sri.baissePhosphoreMmol, 2) + ' mmol/L).'));
      ik.push(el('ul', 'list', [
        el('li', '', 'Diminuer les apports ou arrêt 24–48 h.'),
        el('li', '', 'Supplémentation IV et surveillance quotidienne.'),
        el('li', '', 'Puis reprise lentement progressive.')
      ]));
    }
    put('out-ions', ik);
  }

  function renderStrip() {
    var k = [];
    k.push(chip(res.phase.phase, res.phase.zoneEvaluation));
    if (res.poids) k.push(el('span', 'st', [el('small', '', 'Poids réf. '), n(res.poids.poidsRef, 1) + ' kg']));
    if (res.kcalCible) k.push(el('span', 'st', [el('small', '', 'À apporter '), range([res.restant.min, res.restant.max], 0, 'kcal/j')]));
    if (res.cibles && res.cibles.prot) k.push(el('span', 'st', [el('small', '', 'Protéines '), range(res.cibles.prot, 1, 'g/j')]));
    var nbR = res.alertes.filter(function (a) { return a.niveau === 'rouge'; }).length;
    if (nbR) k.push(el('span', 'st alert-pill', nbR + ' alerte' + (nbR > 1 ? 's' : '')));
    put('strip', k);
    var cnt = $('alert-count');
    cnt.hidden = !nbR; cnt.textContent = nbR;
  }

  // ---------- synthèse ----------
  function lignesSynthese() {
    var L = [], p = res.poids, c = res.cibles, s = res.denut.statut;
    L.push(['Poids de référence', p ? n(p.poidsRef, 1) + ' kg — ' + (p.methode === 'reel' ? 'poids réel sec' : 'poids ajusté') + ' (IMC ' + n(p.imc, 1) + ')' : 'non calculé', null]);
    if (typeof res.phase.nadValeur === 'number')
      L.push(['Noradrénaline', n(res.phase.nadValeur, 3) + ' µg/kg/min' + (res.nad ? ' (' + n(res.nad.mgH, 2) + ' mg/h, poids ' + n(res.nad.poids, 1) + ' kg)' : ''), null]);
    L.push(['Phase', res.phase.phase ? R.cibles[res.phase.phase].nom + (res.phase.manuel ? ' — choisie manuellement' : res.phase.zoneEvaluation ? ' — zone d\'évaluation individuelle' : ' — proposée') : 'non déterminée',
      res.phase.manuel ? 'Choix médical' : res.phase.source]);
    if (c && c.nutrition) {
      L.push(['Cible calorique', (res.kcalCible ? range(res.kcalCible, 0, 'kcal/j') + ' — ' : '') + rangeKg(c.kcalKg, 'kcal/kg/j') + (res.sriLimite ? ' (limité par le plan SRI)' : ''), 'Figure 4']);
      L.push(['Cible protéique', (c.prot ? range(c.prot, 1, 'g/j') + ' — ' : '') + rangeKg(c.protKg, 'g/kg/j') + (c.protIRA ? ' (IRA sans épuration)' : ''), 'Figure 4']);
    } else if (c) L.push(['Cibles', 'Pas de nutrition', 'Figure 4']);
    L.push(['Calories non nutritionnelles', n(res.nonNutri.total) + ' kcal/j' + (res.nonNutri.detail.length ? ' (' + res.nonNutri.detail.map(function (d) { return NN_COURT[d.cle] + ' ' + n(d.kcal); }).join(', ') + ')' : ''), null]);
    if (res.restant) L.push(['À apporter par la nutrition', range([res.restant.min, res.restant.max], 0, 'kcal/j'), 'Cible − calories non nutritionnelles']);
    L.push(['Voie', res.voie.voie === 'enterale' ? 'Entérale' : 'Parentérale (' + res.voie.motifs.join(' ; ') + ')', 'Figure 4']);
    var nonEvalue = !s.manuel && !res.denut.has && !res.denut.gnri && !res.denut.conut;
    var dn = (nonEvalue ? 'Non évaluée (données manquantes)' : s.denutri ? 'Dénutri' + (s.severite ? ' (' + s.severite + ')' : '') : 'Non dénutri') + (s.manuel ? ' — choix médical' : '') +
      (s.methodes.length ? ' — ' + s.methodes.join(', ') : '');
    L.push(['Dénutrition', dn, res.denut.has ? res.denut.has.referentiel : 'HAS']);
    L.push(['GNRI', res.denut.gnri ? n(res.denut.gnri.valeur, 1) + ' — ' + res.denut.gnri.classe.toLowerCase() : 'non calculé', null]);
    L.push(['CONUT', res.denut.conut ? res.denut.conut.score + ' — ' + res.denut.conut.classe.toLowerCase() : 'non calculé', null]);
    L.push(['Délai maximal de démarrage', 'J' + res.delai.jourMax + (S.denut.nutritionDebutee ? ' — nutrition débutée' + (typeof S.denut.jourDebut === 'number' ? ' à J' + S.denut.jourDebut : '') : ' — nutrition non débutée'), 'Règle de service']);
    var sri = res.sri.aRisque ? 'À risque (' + res.sri.nb + ' facteur' + (res.sri.nb > 1 ? 's' : '') + ')' : 'Pas de risque identifié';
    if (res.sri.plan.length) sri += ' — paliers : ' + res.sri.plan.map(function (r) { return 'J' + r.jour + ' ' + n(r.kcal); }).join(' → ') + ' kcal/j ; thiamine ' + R.sri.thiamine;
    L.push(['SRI', sri, 'Figure 9']);
    return L;
  }

  function renderSynthese() {
    var kids = [];
    if (res.alertes.length) kids.push(el('div', 'alerts', res.alertes.map(function (a) { return alertBox(a.niveau, a.texte); })));
    else kids.push(el('p', 'note', 'Aucune alerte.'));
    kids.push(el('div', 'synth-phase', [chip(res.phase.phase, res.phase.zoneEvaluation)]));
    kids.push(el('div', 'kvs', lignesSynthese().map(function (l) { return kv(l[0], l[1], l[2]); })));
    put('out-synth', kids);
  }

  function texteSynthese() {
    var t = ['NutriRéa — synthèse' + (typeof S.patient.jour === 'number' ? ' (J' + S.patient.jour + ')' : '')];
    t.push('Aide au calcul fondée sur les recommandations HAS/SFAR 2026. Ne remplace pas le jugement clinique.');
    if (res.alertes.length) { t.push(''); t.push('ALERTES :'); res.alertes.forEach(function (a) { t.push('- ' + a.texte); }); }
    t.push('');
    lignesSynthese().forEach(function (l) { t.push(l[0] + ' : ' + l[1] + (l[2] ? ' [' + l[2] + ']' : '')); });
    return t.join('\n');
  }

  $('copy').addEventListener('click', function () {
    var txt = texteSynthese(), msg = $('copy-msg');
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = txt; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      msg.textContent = ok ? 'Synthèse copiée.' : 'Copie impossible sur cet appareil.';
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(txt).then(function () { msg.textContent = 'Synthèse copiée.'; }, fallback);
    else fallback();
  });

  function update() {
    res = C.calculer(S);
    syncControls();
    renderPoids(); renderNonCouverts(); renderPhase(); renderCibles(); renderVoie(); renderNonNutri();
    renderDenut(); renderSRI(); renderStrip(); renderSynthese();
  }

  $('app-version').textContent = 'Version ' + R.APP_VERSION + ' — ' + R.APP_DATE;
  etatInitial();
  update();
  goTo('patient', false);
})();
