/* Admit Builder engine: merges admission cards and applies interaction rules.
   Pure functions, no DOM. Runs in the browser (window.AdmitEngine) and in Node (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.AdmitEngine = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function norm(s) {
    return String(s || '').toLowerCase().replace(/\*\*/g, '').replace(/[^a-z0-9%<>=+./ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function ruleFires(rule, keys) {
    var w = rule.when || {};
    var all = w.all || [], any = w.any || [], none = w.none || [];
    for (var i = 0; i < all.length; i++) { if (!keys.has(all[i])) { return false; } }
    if (any.length) {
      var hit = false;
      for (var j = 0; j < any.length; j++) { if (keys.has(any[j])) { hit = true; break; } }
      if (!hit) { return false; }
    }
    for (var k = 0; k < none.length; k++) { if (keys.has(none[k])) { return false; } }
    return all.length > 0 || any.length > 0;
  }

  function isWorkup(section) { return /workup/i.test(section.heading); }
  function isLevel(section) { return /^level of care$/i.test(section.heading.trim()); }

  /* Combined workup: list items from every selected card's Workup section,
     identical lines merged, each tagged with the cards it came from. */
  function mergeWorkup(cards) {
    var out = [], index = {};
    cards.forEach(function (card) {
      card.sections.forEach(function (sec) {
        if (!isWorkup(sec)) { return; }
        sec.blocks.forEach(function (b) {
          var items = [];
          if (b.type === 'list') { items = b.items.map(function (t) { return { text: t, group: b.group || '' }; }); }
          else if (b.type === 'para') { items = [{ text: b.text, group: '', note: true }]; }
          items.forEach(function (it) {
            var key = norm(it.group) + '|' + norm(it.text);
            if (index[key] !== undefined) {
              var ex = out[index[key]];
              if (ex.cards.indexOf(card.id) < 0) { ex.cards.push(card.id); }
            } else {
              index[key] = out.length;
              out.push({ text: it.text, group: it.group, note: !!it.note, cards: [card.id] });
            }
          });
        });
      });
    });
    return out;
  }

  function levelsOfCare(cards) {
    return cards.map(function (card) {
      var sec = null;
      card.sections.forEach(function (s) { if (isLevel(s)) { sec = s; } });
      return { card: card.id, title: card.title, section: sec };
    });
  }

  /* selection: { cards: [ids], mods: [ids] } */
  function build(data, selection) {
    var cardById = {}, modById = {};
    data.cards.forEach(function (c) { cardById[c.id] = c; });
    data.modifiers.forEach(function (m) { modById[m.id] = m; });

    var cards = (selection.cards || []).filter(function (id) { return cardById[id]; }).map(function (id) { return cardById[id]; });
    var mods = (selection.mods || []).filter(function (id) { return modById[id]; }).map(function (id) { return modById[id]; });

    var keys = new Set();
    cards.forEach(function (c) { keys.add('card:' + c.id); });
    mods.forEach(function (m) { keys.add('mod:' + m.id); });

    var fired = data.rules.rules.filter(function (r) { return ruleFires(r, keys); });

    var highlights = {};
    fired.forEach(function (r) {
      (r.highlights || []).forEach(function (h) {
        if (!keys.has('card:' + h.card)) { return; }
        (highlights[h.card] = highlights[h.card] || []).push({ match: h.match, rule: r.id, type: r.type, title: r.title });
      });
    });

    /* A selected modifier counts as covered only if a rule that names it fired for this
       selection; a modifier with rules for other cards must not go silent here. */
    var modsWithRules = new Set();
    fired.forEach(function (r) {
      var w = r.when || {};
      [].concat(w.all || [], w.any || []).forEach(function (t) { if (t.indexOf('mod:') === 0) { modsWithRules.add(t.slice(4)); } });
    });

    return {
      cards: cards,
      mods: mods,
      conflicts: fired.filter(function (r) { return r.type === 'conflict'; }),
      notes: fired.filter(function (r) { return r.type === 'info'; }),
      reviews: fired.filter(function (r) { return r.type === 'review'; }),
      fired: fired.map(function (r) { return r.id; }),
      highlights: highlights,
      workup: mergeWorkup(cards),
      levels: levelsOfCare(cards),
      modsWithoutRules: mods.filter(function (m) { return !modsWithRules.has(m.id); }).map(function (m) { return m.id; })
    };
  }

  /* Does a highlight's match text occur in this text? */
  function matches(text, match) { return norm(text).indexOf(norm(match)) >= 0; }

  function parseHash(hash) {
    var sel = { cards: [], mods: [] };
    String(hash || '').replace(/^#/, '').split('&').forEach(function (part) {
      var kv = part.split('=');
      if (kv.length !== 2 || !kv[1]) { return; }
      var vals = decodeURIComponent(kv[1]).split(',').filter(Boolean);
      if (kv[0] === 'c') { sel.cards = vals; }
      if (kv[0] === 'm') { sel.mods = vals; }
    });
    return sel;
  }

  function toHash(sel) {
    var parts = [];
    if (sel.cards.length) { parts.push('c=' + sel.cards.join(',')); }
    if (sel.mods.length) { parts.push('m=' + sel.mods.join(',')); }
    return parts.length ? '#' + parts.join('&') : '';
  }

  return { build: build, ruleFires: ruleFires, matches: matches, norm: norm, parseHash: parseHash, toHash: toHash, isWorkup: isWorkup, isLevel: isLevel };
});
