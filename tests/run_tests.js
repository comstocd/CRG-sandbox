#!/usr/bin/env node
/* Regression tests: run each vignette through the engine against the built data.
   Run after the build:  python3 tools/build.py && node tests/run_tests.js */
'use strict';
const fs = require('fs');
const path = require('path');
const E = require('../src/engine.js');

const root = path.resolve(__dirname, '..');
const data = JSON.parse(fs.readFileSync(path.join(root, 'build', 'data.json'), 'utf8'));
const vignettes = JSON.parse(fs.readFileSync(path.join(__dirname, 'vignettes.json'), 'utf8'));

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; } else { fail++; console.log('FAIL  ' + name + (detail ? '  -> ' + detail : '')); }
}

vignettes.forEach((v) => {
  const r = E.build(data, { cards: v.select.cards.slice(), mods: v.select.mods.slice() });
  const x = v.expect;
  const KNOWN = ['fired_include', 'fired_exclude', 'fired_count', 'conflicts', 'reviews', 'cards_count', 'mods_without_rules', 'highlight', 'workup_item', 'level_section'];
  Object.keys(x).forEach((k) => check(v.name + ': expectation key "' + k + '" is supported', KNOWN.includes(k)));
  if (x.reviews !== undefined) { check(v.name + ': reviews ' + x.reviews, r.reviews.length === x.reviews, 'got ' + r.reviews.length); }
  (x.fired_include || []).forEach((id) => check(v.name + ': fires ' + id, r.fired.includes(id), 'fired = ' + r.fired.join(', ')));
  (x.fired_exclude || []).forEach((id) => check(v.name + ': does not fire ' + id, !r.fired.includes(id), 'fired = ' + r.fired.join(', ')));
  if (x.fired_count !== undefined) { check(v.name + ': fired count ' + x.fired_count, r.fired.length === x.fired_count, 'got ' + r.fired.length); }
  if (x.conflicts !== undefined) { check(v.name + ': conflicts ' + x.conflicts, r.conflicts.length === x.conflicts, 'got ' + r.conflicts.length); }
  if (x.cards_count !== undefined) { check(v.name + ': cards ' + x.cards_count, r.cards.length === x.cards_count, 'got ' + r.cards.length); }
  if (x.mods_without_rules) {
    check(v.name + ': modifiers without rules', JSON.stringify(r.modsWithoutRules) === JSON.stringify(x.mods_without_rules), 'got ' + JSON.stringify(r.modsWithoutRules));
  }
  if (x.highlight) {
    const hs = r.highlights[x.highlight.card] || [];
    check(v.name + ': highlight on ' + x.highlight.card, hs.some((h) => h.match === x.highlight.match), JSON.stringify(hs));
  }
  if (x.workup_item) {
    const w = r.workup.find((i) => E.norm(i.text) === E.norm(x.workup_item.text));
    check(v.name + ': merged workup item "' + x.workup_item.text + '"', !!w && JSON.stringify(w.cards) === JSON.stringify(x.workup_item.cards), JSON.stringify(w));
  }
  if (x.level_section) {
    const lv = r.levels.find((l) => l.card === x.level_section);
    check(v.name + ': level of care section present', !!(lv && lv.section), JSON.stringify(lv));
  }
});

/* Hash round trip */
const sel = { cards: ['copd-exacerbation', 'influenza'], mods: ['hfref'] };
check('hash round trip', JSON.stringify(E.parseHash(E.toHash(sel))) === JSON.stringify(sel), E.toHash(sel));

/* Every card renders: every table row has as many cells as its header (the build checks this too) */
data.cards.forEach((c) => c.sections.forEach((s) => s.blocks.forEach((b) => {
  if (b.type === 'table') { b.rows.forEach((row) => check('table shape ' + c.id, row.length === b.header.length, row[0])); }
})));

console.log((fail ? 'TESTS FAILED' : 'TESTS PASS') + ': ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
