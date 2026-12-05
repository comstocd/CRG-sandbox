/* Admit Builder UI. Reads the embedded data, keeps selections in memory and in the URL hash only. */
(function () {
  'use strict';

  var DATA = JSON.parse(document.getElementById('admit-data').textContent);
  var E = window.AdmitEngine;
  var PALETTE = [
    { bg: '#E8EEFC', fg: '#1D4ED8' }, { bg: '#F1EBFD', fg: '#5B21B6' }, { bg: '#FDEEE6', fg: '#9A3412' },
    { bg: '#E6F4EA', fg: '#166534' }, { bg: '#FCE7F3', fg: '#9D174D' }, { bg: '#E0F2FE', fg: '#075985' }
  ];
  var cardById = {};
  DATA.cards.forEach(function (c) { cardById[c.id] = c; });
  var modById = {};
  DATA.modifiers.forEach(function (m) { modById[m.id] = m; });

  var sel = E.parseHash(location.hash);
  sel.cards = sel.cards.filter(function (id) { return cardById[id]; });
  sel.mods = sel.mods.filter(function (id) { return modById[id]; });
  var yesno = {};
  var query = '';

  /* ---------- DOM helpers ---------- */
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) { return; }
        if (k === 'class') { n.className = v; }
        else if (k === 'style') { n.setAttribute('style', v); }
        else if (k.slice(0, 2) === 'on') { n.addEventListener(k.slice(2), v); }
        else { n.setAttribute(k, v === true ? '' : v); }
      });
    }
    (Array.isArray(kids) ? kids : (kids === undefined || kids === null ? [] : [kids])).forEach(function (c) {
      if (c === null || c === undefined || c === false) { return; }
      n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return n;
  }
  function rich(text) {
    var frag = document.createDocumentFragment();
    String(text).split(/(\*\*[^*]+\*\*)/).forEach(function (part) {
      if (/^\*\*[^*]+\*\*$/.test(part)) { frag.appendChild(el('strong', null, [part.slice(2, -2)])); }
      else if (part) { frag.appendChild(document.createTextNode(part)); }
    });
    return frag;
  }
  function tagFor(cardId) {
    var i = sel.cards.indexOf(cardId);
    var p = PALETTE[(i < 0 ? 0 : i) % PALETTE.length];
    var c = cardById[cardId];
    return el('span', { class: 'tag', style: 'background:' + p.bg + ';color:' + p.fg }, [c.short]);
  }
  function sourcesLine(rule) {
    return el('div', { class: 'src' }, ['Source: ' + rule.sources.map(function (s) {
      return s.name + ' (' + s.file + ', ' + s.locator + ')';
    }).join('; ')]);
  }

  /* ---------- selection ---------- */
  function toggle(list, id) {
    var i = list.indexOf(id);
    if (i >= 0) { list.splice(i, 1); } else { list.push(id); }
    sync();
  }
  function sync() {
    var h = E.toHash(sel);
    if (h !== location.hash) { history.replaceState(null, '', h || location.pathname + location.search); }
    renderPicker();
    renderOutput();
  }

  /* ---------- left pane ---------- */
  function matchesQuery(card) {
    if (!query) { return true; }
    var q = query.toLowerCase();
    return (card.title + ' ' + card.system + ' ' + card.short).toLowerCase().indexOf(q) >= 0;
  }
  function renderPicker() {
    var common = document.getElementById('common');
    common.textContent = '';
    DATA.cards.filter(function (c) { return c.common && matchesQuery(c); }).forEach(function (c) {
      var on = sel.cards.indexOf(c.id) >= 0;
      common.appendChild(el('button', {
        type: 'button', class: 'chip' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false',
        onclick: function () { toggle(sel.cards, c.id); }
      }, [c.title]));
    });

    var all = document.getElementById('all');
    all.textContent = '';
    var systems = [];
    DATA.cards.forEach(function (c) { if (systems.indexOf(c.system) < 0) { systems.push(c.system); } });
    systems.forEach(function (sys) {
      var cards = DATA.cards.filter(function (c) { return c.system === sys && !c.common && matchesQuery(c); });
      if (!cards.length) { return; }
      var picked = cards.filter(function (c) { return sel.cards.indexOf(c.id) >= 0; }).length;
      var det = el('details', { open: query || picked ? true : null }, [
        el('summary', null, [sys + (picked ? ' (' + picked + ')' : '')])
      ]);
      cards.forEach(function (c) {
        var id = 'cb-' + c.id;
        det.appendChild(el('label', { class: 'row', for: id }, [
          el('input', { type: 'checkbox', id: id, checked: sel.cards.indexOf(c.id) >= 0, onchange: function () { toggle(sel.cards, c.id); } }),
          c.title
        ]));
      });
      all.appendChild(det);
    });

    var mods = document.getElementById('mods');
    mods.textContent = '';
    DATA.modifiers.forEach(function (m) {
      var id = 'md-' + m.id;
      mods.appendChild(el('label', { class: 'row', for: id }, [
        el('input', { type: 'checkbox', id: id, checked: sel.mods.indexOf(m.id) >= 0, onchange: function () { toggle(sel.mods, m.id); } }),
        m.label
      ]));
    });
  }

  /* ---------- right pane ---------- */
  function ruleBox(rule, cls) {
    return el('div', { class: 'rule ' + cls }, [
      el('div', { class: 'rule-title' }, [rule.title]),
      el('p', null, [rule.text]),
      sourcesLine(rule)
    ]);
  }

  function yesNoControl(key, action) {
    var wrap = el('div', { class: 'yn' });
    var state = yesno[key];
    ['Yes', 'No'].forEach(function (label) {
      var v = label.toLowerCase();
      wrap.appendChild(el('button', {
        type: 'button', class: 'yn-b' + (state === v ? ' on' : ''), 'aria-pressed': state === v ? 'true' : 'false',
        onclick: function (ev) {
          yesno[key] = yesno[key] === v ? undefined : v;
          var btns = ev.currentTarget.parentNode.querySelectorAll('button');
          btns.forEach(function (b) {
            var bv = b.textContent.toLowerCase();
            var on = yesno[key] === bv;
            b.className = 'yn-b' + (on ? ' on' : '');
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
        }
      }, [label]));
    });
    return el('div', { class: 'yn-cell' }, [wrap, action ? el('div', { class: 'yn-act' }, [rich(action)]) : null]);
  }

  function hlFor(cardId, text) {
    return (result.highlights[cardId] || []).filter(function (h) { return E.matches(text, h.match); });
  }
  function hlNote(hs) {
    return el('div', { class: 'hl-note' }, [hs.map(function (h) { return 'Rule applied: ' + h.title; }).join(' · ')]);
  }

  function renderBlock(card, si, bi, b) {
    if (b.type === 'label') { return el('p', { class: 'label' }, [rich(b.text)]); }
    if (b.type === 'para') {
      var hsP = hlFor(card.id, b.text);
      return el('div', { class: hsP.length ? 'hl' : null }, [el('p', { class: b.source ? 'src' : null }, [rich(b.text)]), hsP.length ? hlNote(hsP) : null]);
    }
    if (b.type === 'list') {
      return el('ul', null, b.items.map(function (t) {
        var hs = hlFor(card.id, t);
        return el('li', { class: hs.length ? 'hl' : null }, [rich(t), hs.length ? hlNote(hs) : null]);
      }));
    }
    if (b.type === 'table') {
      var thead = el('thead', null, [el('tr', null, b.header.map(function (h) { return el('th', null, [rich(h)]); }))]);
      var tbody = el('tbody');
      b.rows.forEach(function (row, ri) {
        var rowText = row.join(' ');
        var hs = hlFor(card.id, rowText);
        tbody.appendChild(el('tr', { class: hs.length ? 'hl' : null }, row.map(function (cell, ci) {
          var m = /^Yes \/ No(?:[.:]\s*(.*))?$/i.exec(cell.trim());
          if (m) { return el('td', null, [yesNoControl(card.id + '|' + si + '|' + bi + '|' + ri + '|' + ci, m[1] || '')]); }
          return el('td', null, [rich(cell)]);
        })));
        if (hs.length) {
          tbody.appendChild(el('tr', { class: 'hl' }, [el('td', { colspan: String(row.length) }, [hlNote(hs)])]));
        }
      });
      return el('div', { class: 'tw' }, [el('table', null, [thead, tbody])]);
    }
    return null;
  }

  var result = null;
  function renderOutput() {
    var out = document.getElementById('out');
    out.textContent = '';
    result = E.build(DATA, sel);
    if (!result.cards.length) {
      out.appendChild(el('div', { class: 'empty' }, [
        el('h1', null, ['Admit Builder']),
        el('p', null, ['Pick one or more admission diagnoses, then tick any modifiers. The checklist merges the cards and applies the interaction rules.']),
        el('p', null, ['Try COPD exacerbation + Influenza with the HFrEF modifier.'])
      ]));
      return;
    }

    var titles = result.cards.map(function (c) { return c.title; }).join(' + ');
    var sub = (result.mods.length ? 'Modifiers: ' + result.mods.map(function (m) { return m.label; }).join(', ') + ' · ' : '') +
      result.cards.length + (result.cards.length === 1 ? ' card' : ' cards') + ' · ' + result.fired.length + (result.fired.length === 1 ? ' rule applied' : ' rules applied');
    out.appendChild(el('header', { class: 'out-h' }, [el('h1', null, [titles]), el('div', { class: 'sub' }, [sub])]));

    /* level of care */
    var loc = el('section', { class: 'panel' }, [el('h2', null, ['Level of care'])]);
    result.levels.forEach(function (lv) {
      var body = el('div', { class: 'loc-body' });
      if (!lv.section) { body.appendChild(el('p', { class: 'muted' }, ['Not on this card'])); }
      else { lv.section.blocks.forEach(function (b, bi) { body.appendChild(renderBlock(cardById[lv.card], -1, bi, b)); }); }
      loc.appendChild(el('div', { class: 'loc' }, [tagFor(lv.card), body]));
    });
    out.appendChild(loc);

    if (result.conflicts.length) {
      out.appendChild(el('section', null, [el('h2', null, ['Resolved conflicts'])].concat(result.conflicts.map(function (r) { return ruleBox(r, 'conflict'); }))));
    }
    if (result.notes.length) {
      out.appendChild(el('section', null, [el('h2', null, ['Interaction rules applied'])].concat([el('div', { class: 'grid' }, result.notes.map(function (r) { return ruleBox(r, 'info'); }))])));
    }
    if (result.reviews.length) {
      out.appendChild(el('section', null, [el('h2', null, ['Needs your decision'])].concat(result.reviews.map(function (r) { return ruleBox(r, 'review'); }))));
    }
    if (result.modsWithoutRules.length) {
      out.appendChild(el('p', { class: 'muted' }, ['No interaction rules written yet for these cards with: ' + result.modsWithoutRules.map(function (id) { return modById[id].label; }).join(', ') + '.']));
    }

    /* combined workup */
    if (result.workup.length) {
      var wl = el('ul', { class: 'workup' });
      result.workup.forEach(function (w) {
        wl.appendChild(el('li', { class: w.note ? 'note' : null }, [
          el('span', { class: 'wt' }, [w.group ? el('span', { class: 'grp' }, [w.group.replace(/\*\*/g, '') + ': ']) : null, rich(w.text)]),
          el('span', { class: 'tags' }, w.cards.map(tagFor))
        ]));
      });
      out.appendChild(el('section', { class: 'panel' }, [el('h2', null, ['Combined workup']), wl]));
    }

    /* cards */
    result.cards.forEach(function (card) {
      var sec = el('section', { class: 'card' }, [
        el('div', { class: 'card-h' }, [tagFor(card.id), el('h2', null, [card.title]), el('span', { class: 'muted' }, [card.system])])
      ]);
      if (card.scope) { sec.appendChild(el('p', { class: 'scope' }, [rich(card.scope)])); }
      card.intro.forEach(function (p) { sec.appendChild(el('p', { class: 'intro' }, [rich(p)])); });
      card.sections.forEach(function (s, si) {
        if (E.isLevel(s)) { return; }
        if (E.isWorkup(s)) {
          sec.appendChild(el('h3', null, [s.heading]));
          sec.appendChild(el('p', { class: 'muted' }, ['In the combined workup above.']));
          return;
        }
        sec.appendChild(el('h3', null, [s.heading]));
        s.blocks.forEach(function (b, bi) { var n = renderBlock(card, si, bi, b); if (n) { sec.appendChild(n); } });
      });
      if (card.source) { sec.appendChild(el('p', { class: 'src' }, [card.source])); }
      out.appendChild(sec);
    });

    out.appendChild(el('footer', { class: 'out-f' }, [
      el('span', null, ['Every item shows the card it came from. Rules verified ' + DATA.meta.rules_verified + '. Test build: not for clinical use.']),
      el('button', { type: 'button', class: 'btn', onclick: function () { window.print(); } }, ['Print / PDF'])
    ]));
  }

  /* ---------- wire up ---------- */
  document.getElementById('q').addEventListener('input', function (e) { query = e.target.value.trim(); renderPicker(); });
  document.getElementById('clear').addEventListener('click', function () {
    sel.cards = []; sel.mods = []; yesno = {}; query = ''; document.getElementById('q').value = ''; sync();
  });
  window.addEventListener('hashchange', function () {
    var s = E.parseHash(location.hash);
    sel.cards = s.cards.filter(function (id) { return cardById[id]; });
    sel.mods = s.mods.filter(function (id) { return modById[id]; });
    renderPicker(); renderOutput();
  });
  renderPicker();
  renderOutput();

  /* Offline cache and "Update available". A new build installs in the background and waits.
     The button tells it to take over, then the page reloads; the selection survives because it
     lives in the address. Yes/No ticks do not, so the first tap warns if any are set. */
  var upd = document.getElementById('upd');
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    var reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (reloading) { location.reload(); }
    });
    navigator.serviceWorker.register('./sw.js').then(function (reg) {
      function offer(worker) {
        if (!worker || !navigator.serviceWorker.controller) { return; } /* first install: nothing to update */
        upd.hidden = false;
        upd.disabled = false;
        upd.textContent = 'Update available';
        delete upd.dataset.armed;
        upd.onclick = function () {
          var ticks = Object.keys(yesno).some(function (k) { return yesno[k] !== undefined; });
          if (ticks && !upd.dataset.armed) {
            upd.dataset.armed = '1';
            upd.textContent = 'Yes/No ticks will clear. Tap again to update';
            return;
          }
          upd.disabled = true;
          upd.textContent = 'Updating';
          if (worker.state === 'activated') { location.reload(); return; } /* another tab already updated */
          reloading = true;
          worker.postMessage({ type: 'SKIP_WAITING' });
        };
      }
      if (reg.waiting) { offer(reg.waiting); }
      reg.addEventListener('updatefound', function () {
        var w = reg.installing;
        if (!w) { return; }
        w.addEventListener('statechange', function () { if (w.state === 'installed') { offer(w); } });
      });
      function check() { reg.update().catch(function () { /* offline: try again later */ }); }
      document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') { check(); } });
      setInterval(check, 60 * 60 * 1000);
    }).catch(function () { /* offline cache unavailable; app still works */ });
  }
})();
