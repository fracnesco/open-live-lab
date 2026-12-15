/* ════════════════════════════════════════════════════════════════════════
   ORBITE — lo strumento

   Due viste nella stessa pagina, così la musica non si ferma mai quando
   si cambia menu: il CIELO (i pianeti che suonano) e la LIBRERIA
   (pianeti, sistemi, suoni, dadi). L'indirizzo dice dove si è: #cielo,
   #libreria/sistemi. Il manuale è una pagina a parte (manuale/).

   Tre cose da sapere prima di toccarlo:

   1. Il suono passa solo da OrbitsAudio (audio.js). Ciò che suona è una
      lista di «gruppi» { pattern, seconds, start }: i pianeti del cielo,
      più l'eventuale ANTEPRIMA di un menu (un pianeta della libreria, un
      sistema, i dadi). `start` è il secondo in cui il gruppo
      comincia il suo primo giro: così un'anteprima parte dall'inizio anche
      se il cielo gira già da un pezzo. sync() ricompone tutto.
   2. Il disegno non ha un orologio suo: chiede a OrbitsAudio.now() a che
      secondo siamo e disegna quello (meno `skyStart`).
   3. Valutare è eseguire codice: un pianeta cambiato si applica solo con
      un gesto («aggiorna» o Ctrl+Invio), mai mentre si scrive. Il codice
      dei menu viene dal catalogo del repository (catalogo.js).

   Gli aspetti del cielo (Planetario, Astrario, Taccuino) stanno in
   looks.js; i contenuti in catalogo.js.
   ════════════════════════════════════════════════════════════════════════ */

(() => {

  const STORE = 'livelab.orbits.v2';
  const STORE_V1 = 'livelab.orbits.v1';
  const MAX_LOOPS = 8;
  const MIN_S = 3, MAX_S = 60;
  const MAX_EVENTS = 96;

  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<em>$1</em>').replace(/`(.+?)`/g, '<code>$1</code>');
  const clampS = s => Math.min(MAX_S, Math.max(MIN_S, Math.round(Number(s) || 10)));
  const gcd = (a, b) => b ? gcd(b, a % b) : a;
  const lcm = (a, b) => a / gcd(a, b) * b;
  const human = s => {
    s = Math.max(0, Math.round(s));
    const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    if (d) return d + ' g ' + h + ' h';
    if (h) return h + ' h ' + m + ' min';
    if (m) return m + ' min ' + x + ' s';
    return x + ' s';
  };
  let toastTimer = null;
  function toast(text) {
    const t = $('toast'); t.textContent = text; t.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2600);
  }

  /* ══ stato ═══════════════════════════════════════════════════════════ */
  let loops = [];
  let fx = { space: 0.7, light: 0.75, comet: 0.2 };
  let look = 'planetario';
  let kepler = false, kepMix = 0;
  let running = false, skyStart = 0;
  let preview = null;            // { id, label, solo, start, loops: [{ name, seconds, pattern, color, events }] }
  let selected = -1, openRow = -1;
  let saved = [];                // i nostri sistemi
  let nextId = 1;

  function makeLoop(src) {
    return {
      id: nextId++, name: String(src.name || 'pianeta').slice(0, 28), code: String(src.code || ''),
      seconds: clampS(src.seconds), muted: !!src.muted, cat: src.cat || src.id || null,
      pattern: null, error: null, hunt: 0, prevT: null,
    };
  }
  const plain = l => ({ name: l.name, code: l.code, seconds: l.seconds, muted: l.muted, cat: l.cat });

  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({ loops: loops.map(plain), fx, look, kepler, saved }));
    } catch (_) {}
  }
  function load() {
    let data = null;
    try { data = JSON.parse(localStorage.getItem(STORE)); } catch (_) {}
    if (!data) {                          // dalla prima versione: i loop e il riverbero
      try {
        const v1 = JSON.parse(localStorage.getItem(STORE_V1));
        if (v1 && Array.isArray(v1.loops) && v1.loops.length) data = { loops: v1.loops, fx: { ...fx, space: Number(v1.room) || fx.space } };
      } catch (_) {}
    }
    data = data || {};
    loops = (Array.isArray(data.loops) && data.loops.length ? data.loops : PARTENZA).slice(0, MAX_LOOPS).map(makeLoop);
    if (data.fx) for (const k of ['space', 'light', 'comet']) if (isFinite(data.fx[k])) fx[k] = Math.min(1, Math.max(0, Number(data.fx[k])));
    if (Looks[data.look]) look = data.look;
    kepler = !!data.kepler; kepMix = kepler ? 1 : 0;
    saved = Array.isArray(data.saved) ? data.saved : [];
  }

  /* ══ codice → pattern, e i suoni di un giro ═════════════════════════ */
  const compiled = new Map();               // codice → Promise<pattern>
  function compile(code) {
    if (!compiled.has(code)) {
      const p = OrbitsAudio.pattern(code);
      p.catch(() => compiled.delete(code));
      compiled.set(code, p);
    }
    return compiled.get(code);
  }

  function describe(v) {
    if (v == null || typeof v !== 'object') return { label: String(v), kind: 'note' };
    if (v.s != null && !Instruments.NAMES.includes(v.s) && !['triangle', 'sine', 'sawtooth', 'square'].includes(v.s))
      return { label: v.s + (v.n != null ? ':' + v.n : ''), kind: 'sample' };
    if (v.note != null) return { label: String(v.note), kind: 'note' };
    if (v.freq != null) return { label: Math.round(v.freq) + ' Hz', kind: 'note' };
    if (v.n != null) return { label: String(v.n), kind: 'note' };
    if (v.s != null) return { label: String(v.s), kind: 'note' };
    return { label: '·', kind: 'note' };
  }
  const denOf = f => {
    if (f && f.d != null) return Number(f.d);
    const x = Number(f); for (let k = 1; k <= 32; k++) if (Math.abs(x * k - Math.round(x * k)) < 1e-6) return k;
    return 32;
  };
  const evCache = new WeakMap();            // pattern → Map(ciclo → eventi)
  function eventsOf(pattern, cycle) {
    if (!pattern) return [];
    let m = evCache.get(pattern);
    if (!m) { m = new Map(); evCache.set(pattern, m); }
    if (m.has(cycle)) return m.get(cycle);
    let events = [];
    try {
      events = pattern.queryArc(cycle, cycle + 1)
        .filter(h => h.whole && h.hasOnset())
        .slice(0, MAX_EVENTS)
        .map(h => ({ at: Number(h.whole.begin) - cycle, len: Number(h.whole.end) - Number(h.whole.begin), grid: denOf(h.whole.begin), ...describe(h.value) }))
        .sort((a, b) => a.at - b.at);
    } catch (e) { console.warn('[orbite] pattern non interrogabile:', e); }
    if (m.size > 6) m.delete(m.keys().next().value);
    m.set(cycle, events);
    return events;
  }

  /* ══ il suono ════════════════════════════════════════════════════════ */
  let syncing = Promise.resolve();
  function sync() {
    syncing = syncing.then(async () => {
      const groups = [];
      if (running && !(preview && preview.solo)) {
        for (const l of loops) if (l.pattern && !l.muted) groups.push({ pattern: l.pattern, seconds: l.seconds, start: skyStart });
      }
      if (preview) for (const p of preview.loops) if (p.pattern) groups.push({ pattern: p.pattern, seconds: p.seconds, start: preview.start });
      if (!groups.length) { OrbitsAudio.stop(); return; }
      await OrbitsAudio.play(groups, fx);
    }).catch(e => console.warn('[orbite]', e));
    return syncing;
  }
  const nowOr0 = () => { const n = OrbitsAudio.now(); return n == null ? 0 : n + 0.08; };

  async function start() {
    if (running) return;
    skyStart = nowOr0();
    running = true;
    for (const l of loops) l.prevT = null;
    document.body.classList.add('running');
    paintTransport();
    await sync();
    if (OrbitsAudio.error) setStatus('Il suono non è partito: ricarica la pagina.');
  }
  function stop() {
    running = false;
    document.body.classList.remove('running');
    paintTransport();
    sync();
  }
  const skyTime = () => {
    if (!running) return null;
    const n = OrbitsAudio.now();
    return n == null ? null : Math.max(0, n - skyStart);
  };
  /** Ricomincia il cielo dalla partenza, se sta suonando. */
  function restartSky() {
    if (!running) return;
    skyStart = nowOr0();
    for (const l of loops) l.prevT = null;
  }

  /* ── anteprime: un menu che suona ── */
  async function startPreview(id, label, src, solo) {
    if (preview && preview.id === id) { stopPreview(); return; }
    let pats;
    try { pats = await Promise.all(src.map(l => compile(l.code))); }
    catch (e) { toast('Questo esempio non funziona: ' + (e.message || e)); return; }
    preview = {
      id, label, solo: solo || !running, start: nowOr0(),
      loops: src.map((l, i) => ({ name: l.name, seconds: clampS(l.seconds), pattern: pats[i] })),
    };
    paintPreview();
    await sync();
  }
  function stopPreview() {
    if (!preview) return;
    preview = null;
    paintPreview();
    sync();
  }
  const previewTime = id => {
    if (!preview || preview.id !== id) return null;
    const n = OrbitsAudio.now();
    return n == null ? null : Math.max(0, n - preview.start);
  };
  function paintPreview() {
    const bar = $('now');
    bar.hidden = !preview;
    if (preview) $('now-label').textContent = preview.label + (preview.solo && running ? ' · il cielo tace' : '');
    document.querySelectorAll('[data-prev]').forEach(b => {
      const on = !!preview && preview.id === b.dataset.prev;
      b.classList.toggle('on', on);
      b.textContent = on ? '■ Ferma' : (b.dataset.label || '▶ Ascolta');
    });
  }

  /* ══ il cielo: i pianeti ═════════════════════════════════════════════ */
  async function apply(loop, code = loop.code) {
    try {
      loop.pattern = await compile(code);
      loop.code = code; loop.error = null;
    } catch (e) {
      loop.error = (e && e.message) ? e.message : String(e);
    }
    save(); renderList(); sync();
  }

  /** Sostituisce il cielo con `src` (una lista di loop). */
  async function setSky(src, opts = {}) {
    if (opts.backup !== false && loops.length) {
      saved = saved.filter(s => s.id !== 'prima');
      saved.unshift({ id: 'prima', name: 'Il cielo di prima', auto: true, date: Date.now(), loops: loops.map(plain), fx: { ...fx } });
    }
    loops = src.slice(0, MAX_LOOPS).map(makeLoop);
    selected = -1; openRow = -1;
    if (opts.fx) { fx = { ...fx, ...opts.fx }; paintKnobs(); }
    if (opts.kepler != null) setKepler(opts.kepler);
    if (look === 'taccuino' && Looks.taccuino.clear) Looks.taccuino.clear();
    restartSky();
    renderList();
    await Promise.all(loops.map(l => compile(l.code).then(p => { l.pattern = p; }, e => { l.error = e.message || String(e); })));
    save(); renderList(); sync();
  }

  async function addToSky(src) {
    if (loops.length >= MAX_LOOPS) { toast('Il cielo è pieno: al massimo ' + MAX_LOOPS + ' pianeti.'); return false; }
    const l = makeLoop(src);
    loops.push(l);
    if (running) l.prevT = null;
    renderList();
    await apply(l);
    toast('«' + l.name + '» è nel cielo.');
    return true;
  }

  /* ── mescola: un cambio dei campanari ── */
  /** Le parole di primo livello della prima stringa di mini-notazione. */
  function splitTop(str) {
    const out = []; let cur = '', depth = 0;
    for (const ch of str) {
      if ('[<{('.includes(ch)) depth++;
      if (']>})'.includes(ch)) depth--;
      if (/\s/.test(ch) && depth === 0) { if (cur) out.push(cur); cur = ''; } else cur += ch;
    }
    if (cur) out.push(cur);
    return out;
  }
  /** Scambia le note vicine a due a due, una volta dalla prima, una volta
      dalla seconda: è la «caccia semplice» delle campane inglesi. Le pause
      restano dove sono. */
  function shuffleCode(code, parity) {
    const m = /"([^"]*)"/.exec(code);
    if (!m) return null;
    const toks = splitTop(m[1]);
    const idx = toks.map((t, i) => t === '~' ? -1 : i).filter(i => i >= 0);
    if (idx.length < 2) return null;
    const vals = idx.map(i => toks[i]);
    for (let k = parity % 2; k + 1 < vals.length; k += 2) [vals[k], vals[k + 1]] = [vals[k + 1], vals[k]];
    idx.forEach((i, k) => { toks[i] = vals[k]; });
    return code.slice(0, m.index) + '"' + toks.join(' ') + '"' + code.slice(m.index + m[0].length);
  }

  /* ── i dadi: «stessa scala» porta le note nella pentatonica di la ── */
  const PC = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
  const PENTA = [0, 2, 4, 7, 9];                            // do re mi sol la
  const NAMES = { 0: 'c', 2: 'd', 4: 'e', 7: 'g', 9: 'a' };
  function quantizeCode(code) {
    return code.replace(/note\("([^"]*)"\)/g, (all, inner) => 'note("' + inner.replace(/\b([a-g])(#|b)?(\d)\b/g, (m, l, acc, oct) => {
      let pc = PC[l] + (acc === '#' ? 1 : acc === 'b' ? -1 : 0), o = Number(oct);
      if (pc < 0) { pc += 12; o--; } if (pc > 11) { pc -= 12; o++; }
      if (PENTA.includes(pc)) return NAMES[pc] + o;
      const down = PENTA.filter(p => p < pc).pop();
      return NAMES[down == null ? 0 : down] + o;
    }) + '")');
  }

  /* ══ la vista del cielo ══════════════════════════════════════════════ */
  const canvas = $('sky'), ctx = canvas.getContext('2d');
  let W = 0, H = 0;
  const colorOf = i => Looks[look].colors[i % Looks[look].colors.length];
  function setStatus(t) { $('status').textContent = t || ''; }

  function renderList() {
    const box = $('list');
    $('count').textContent = 'Il tuo sistema · ' + loops.length + (loops.length === 1 ? ' pianeta' : ' pianeti');
    box.textContent = '';
    loops.forEach((l, i) => {
      const row = document.createElement('div');
      row.className = 'planet' + (i === openRow ? ' open' : '') + (l.muted ? ' muted' : '') + (i === selected ? ' sel' : '');
      row.style.setProperty('--c', colorOf(i));
      const glyph = look === 'astrario' ? `<span class="glyph">${Looks.astrario.glyphs[i % 8]}</span>` : '';
      row.innerHTML = `
        <div class="head">
          <div class="orb">${glyph}</div>
          <div class="who"><div class="nm">${esc(l.name)}</div><div class="sec">${l.seconds} secondi${l.error ? ' · <span class="err-dot">errore</span>' : ''}</div></div>
          <svg class="ring" viewBox="0 0 34 34"><circle cx="17" cy="17" r="14" class="track"/>
            <circle class="p" cx="17" cy="17" r="14" stroke-dasharray="88" stroke-dashoffset="88" transform="rotate(-90 17 17)"/></svg>
          <button class="icon mute" title="${l.muted ? 'Riaccendi' : 'Spegni'} questo pianeta" aria-pressed="${l.muted}">${l.muted ? '○' : '●'}</button>
        </div>
        <div class="body">
          <input class="rename" value="${esc(l.name)}" maxlength="28" aria-label="Nome del pianeta">
          <textarea class="code" spellcheck="false" rows="3" aria-label="Codice del pianeta">${esc(l.code)}</textarea>
          <div class="apply"><button class="mini go">aggiorna</button><span>oppure Ctrl+Invio</span></div>
          ${l.error ? `<p class="error">Questo codice non funziona: ${esc(l.error)}. Intanto il pianeta suona com'era.</p>` : ''}
          <label class="dur">durata <input type="range" min="${MIN_S}" max="${MAX_S}" value="${l.seconds}"> <span>${l.seconds} s</span></label>
          <div class="tools"><button class="mini dice1">⚄ un altro così</button><button class="mini hunt">⇄ mescola</button><button class="mini del">× togli</button></div>
        </div>`;
      const code = row.querySelector('.code'), applyBar = row.querySelector('.apply');
      applyBar.hidden = true;
      row.querySelector('.head').onclick = e => {
        if (e.target.closest('.mute')) return;
        openRow = openRow === i ? -1 : i; selected = openRow; renderList();
      };
      row.querySelector('.mute').onclick = () => { l.muted = !l.muted; save(); renderList(); sync(); };
      row.querySelector('.rename').oninput = e => { l.name = e.target.value.trim() || 'pianeta'; row.querySelector('.nm').textContent = l.name; save(); };
      code.oninput = () => { applyBar.hidden = code.value === l.code; };
      code.onkeydown = e => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); apply(l, code.value); }
        if (e.key === 'Escape') { code.value = l.code; applyBar.hidden = true; }
      };
      row.querySelector('.go').onclick = () => apply(l, code.value);
      const range = row.querySelector('.dur input');
      range.oninput = () => { l.seconds = Number(range.value); row.querySelector('.dur span').textContent = l.seconds + ' s'; row.querySelector('.sec').textContent = l.seconds + ' secondi'; save(); syncSoon(); };
      row.querySelector('.dice1').onclick = () => {
        const cp = PIANETI.find(p => p.id === l.cat);
        let same = LIB_P.filter(p => p.id !== l.cat && (!cp || p.axis === cp.axis));
        if (!same.length) same = LIB_P.filter(p => p.id !== l.cat);
        const p = same[Math.floor(Math.random() * same.length)];
        Object.assign(l, { name: p.name, seconds: p.seconds, cat: p.id });
        toast('Al posto di prima: «' + p.name + '».');
        apply(l, p.code);
      };
      row.querySelector('.hunt').onclick = () => {
        const c = shuffleCode(l.code, l.hunt++);
        if (!c) { toast('Qui non c\'è niente da mescolare.'); return; }
        apply(l, c);
      };
      row.querySelector('.del').onclick = () => {
        loops = loops.filter(x => x !== l); openRow = -1; selected = -1;
        save(); renderList(); sync();
      };
      box.append(row);
    });
    $('add-lib').disabled = loops.length >= MAX_LOOPS;
  }
  let syncTimer = null;
  const syncSoon = () => { clearTimeout(syncTimer); syncTimer = setTimeout(sync, 80); };

  /* ── l'atmosfera: tre manopole ── */
  const KNOBS = [['space', 'Spazio', 'eco della sala'], ['light', 'Luce', 'scuro · chiaro'], ['comet', 'Cometa', 'echi in scia']];
  function buildKnobs() {
    $('knobs').innerHTML = KNOBS.map(([k, name, hint]) => `<div class="kn"><div class="knob" data-k="${k}" tabindex="0" role="slider" aria-label="${name}" aria-valuemin="0" aria-valuemax="100">
      <svg viewBox="0 0 62 62"><circle cx="31" cy="31" r="25" class="kt" stroke-dasharray="117.8 200" transform="rotate(135 31 31)"/>
      <circle class="kv" cx="31" cy="31" r="25" stroke-dasharray="0 200" transform="rotate(135 31 31)"/></svg><b></b></div>
      <span>${name}</span><small>${hint}</small></div>`).join('');
    document.querySelectorAll('.knob').forEach(k => {
      const key = k.dataset.k;
      let y0 = null, v0 = 0;
      const set = v => { fx[key] = Math.max(0, Math.min(1, v)); paintKnobs(); save(); syncSoon(); };
      k.addEventListener('pointerdown', e => { y0 = e.clientY; v0 = fx[key]; k.setPointerCapture(e.pointerId); });
      k.addEventListener('pointermove', e => { if (y0 != null) set(v0 + (y0 - e.clientY) / 160); });
      k.addEventListener('pointerup', () => { y0 = null; });
      k.addEventListener('wheel', e => { e.preventDefault(); set(fx[key] - Math.sign(e.deltaY) * .04); }, { passive: false });
      k.addEventListener('keydown', e => {
        if (['ArrowUp', 'ArrowRight'].includes(e.key)) { e.preventDefault(); set(fx[key] + .05); }
        if (['ArrowDown', 'ArrowLeft'].includes(e.key)) { e.preventDefault(); set(fx[key] - .05); }
      });
    });
    paintKnobs();
  }
  function paintKnobs() {
    document.querySelectorAll('.knob').forEach(k => {
      const v = fx[k.dataset.k];
      k.querySelector('.kv').setAttribute('stroke-dasharray', (v * 117.8) + ' 200');
      k.querySelector('b').textContent = Math.round(v * 100);
      k.setAttribute('aria-valuenow', Math.round(v * 100));
    });
  }

  /* ── comandi in alto ── */
  function paintTransport() {
    const b = $('play');
    b.textContent = running ? '■ Stop' : '▶ Ascolta';
    b.classList.toggle('on', running);
    $('kep').classList.toggle('on', kepler);
  }
  function setKepler(on) { kepler = !!on; paintTransport(); save(); }
  function setLook(name) {
    if (!Looks[name]) return;
    look = name;
    document.body.dataset.look = name;
    document.querySelectorAll('#look-menu a').forEach(a => a.classList.toggle('on', a.dataset.look === name));
    save(); renderList();
  }

  /* ── il disegno ── */
  function resize() {
    const r = canvas.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
    W = r.width; H = r.height;
    canvas.width = Math.max(2, Math.round(W * d)); canvas.height = Math.max(2, Math.round(H * d));
    ctx.setTransform(d, 0, 0, d, 0, 0);
  }
  function sides() {
    if (document.body.classList.contains('proj') || W < 900) return null;
    const l = $('left').getBoundingClientRect(), r = $('right').getBoundingClientRect();
    return { left: l.right, right: W - r.left };
  }
  function geometry() {
    const L = Looks[look], g = L.geometry(W, H, sides());
    const n = loops.length, gap = n > 1 ? (g.R - g.minR) / (n - 1) : 0;
    const Tmax = Math.max(1, ...loops.map(l => l.seconds));
    g.tilt = L.tilt;
    g.radius = i => {
      const fixed = n > 1 ? g.R - i * gap : g.R * .7;
      const kep = Math.max(g.R * .12, g.R * Math.pow(loops[i].seconds / Tmax, 2 / 3));
      return fixed + (kep - fixed) * kepMix;
    };
    return g;
  }
  let lastKey = '';
  function frame() {
    requestAnimationFrame(frame);
    kepMix += ((kepler ? 1 : 0) - kepMix) * .08;
    if (document.body.dataset.view !== 'cielo' || !W) { collect(); return; }
    const g = geometry(), F = collect(g);
    Looks[look].draw(ctx, W, H, F, g);
  }
  /** Raccoglie ciò che serve al disegno, e intanto aggiorna «Ora suonano». */
  function collect(g) {
    const t = skyTime(), fired = [], sounding = [];
    let energy = 0;
    const F = { running: t != null, fx, fired, energy: 0, loops: [] };
    loops.forEach((l, i) => {
      const on = !!l.pattern && !l.muted && !(preview && preview.solo);
      const tt = t == null ? 0 : t, turn = tt / l.seconds, cycle = Math.floor(turn), frac = turn - cycle;
      const events = eventsOf(l.pattern, cycle);
      const hits = [];
      if (t != null && on) {
        events.forEach((e, ei) => {
          let age = (frac - e.at) * l.seconds; if (age < 0) age += l.seconds;
          if (age < 6) hits.push({ ei, age });
          if (age < Math.max(.6, e.len * l.seconds)) sounding.push({ i, e, l });
          energy += Math.exp(-age * 1.4);
        });
        // le note appena scattate (fra il fotogramma di prima e questo)
        if (l.prevT != null && tt > l.prevT) {
          for (let c = Math.floor(l.prevT / l.seconds); c <= cycle; c++) {
            for (const e of eventsOf(l.pattern, c)) {
              const at = (c + e.at) * l.seconds;
              if (at > l.prevT && at <= tt) fired.push({ li: i, e });
            }
          }
        }
        l.prevT = tt;
      } else l.prevT = null;
      if (g) F.loops.push({ name: l.name, seconds: l.seconds, color: colorOf(i), on, sel: i === selected, r: g.radius(i), frac, events, hits });
    });
    F.energy = energy;
    // a destra: allineamento e note
    const on = loops.filter(l => l.pattern && !l.muted);
    const every = on.length ? on.map(l => l.seconds).reduce(lcm) : 0;
    $('align').textContent = every ? human(t == null ? every : every - (t % every)) : '—';
    $('align-label').textContent = t == null ? 'Tutti allineati ogni' : 'Di nuovo allineati tra';
    const key = sounding.map(s => s.l.id + '/' + s.e.at).join(' ');
    if (key !== lastKey) {
      lastKey = key;
      const box = $('notes');
      box.textContent = '';
      if (!sounding.length) box.innerHTML = `<span class="none">${t == null ? 'premi ▶ Ascolta' : 'silenzio'}</span>`;
      for (const s of sounding.slice(0, 14)) {
        const ch = document.createElement('span');
        ch.className = 'chip'; ch.style.setProperty('--c', colorOf(s.i));
        ch.textContent = s.e.label; ch.title = s.l.name;
        box.append(ch);
      }
    }
    // gli anelli dell'elenco
    document.querySelectorAll('#list .planet').forEach((row, i) => {
      const l = loops[i]; if (!l) return;
      const p = row.querySelector('.p');
      p.setAttribute('stroke-dashoffset', t == null ? 88 : 88 * (1 - (t / l.seconds) % 1));
    });
    return F;
  }
  canvas.addEventListener('click', e => {
    const b = canvas.getBoundingClientRect(), g = geometry();
    const x = e.clientX - b.left - g.cx, y = (e.clientY - b.top - g.cy) / g.tilt;
    const d = Math.hypot(x, y);
    let best = -1, gap = 16;
    loops.forEach((_, i) => { const k = Math.abs(d - g.radius(i)); if (k < gap) { gap = k; best = i; } });
    if (best < 0) { selected = -1; openRow = -1; renderList(); return; }
    selected = openRow = best; renderList();
  });

  /* ══ cieli in miniatura (libreria e dadi) ═════════════════════════ */
  const scenes = new Map();          // chiave → [{ name, seconds, code, color, events, pattern }]
  function sceneData(key, src) {
    if (!scenes.has(key)) {
      const arr = src.map((l, i) => ({ name: l.name, seconds: clampS(l.seconds), code: l.code, color: Looks.planetario.colors[i % 8], events: [] }));
      scenes.set(key, arr);
      arr.forEach(x => compile(x.code).then(p => { x.pattern = p; x.events = eventsOf(p, 0); }, () => {}));
    }
    return scenes.get(key);
  }
  function miniSky(canvas, key, src, opts = {}) {
    const data = sceneData(key, src);
    MiniSky.attach(canvas, () => ({ loops: data, time: previewTime(key), labels: !!opts.labels, kepler: !!opts.kepler, nuovi: opts.nuovi, tilt: opts.tilt }));
  }

  /* ══ la libreria ═════════════════════════════════════════════════════ */
  const SUONI = [
    ['tabla', 'La tabla indiana: colpi gravi che risuonano a lungo.', ['mondo', 'percussioni', 'lungo'], 3],
    ['east', 'Percussioni giapponesi: un blocco di legno e il tamburo ohkawa.', ['mondo', 'percussioni'], 4],
    ['sax', 'Note di sassofono, una per file, lunghe quattro secondi.', ['intonato', 'lungo'], 22],
    ['jazz', 'Una batteria jazz: cassa, campanaccio, un effetto, charleston.', ['batteria'], 4],
    ['hh', 'Piatti: il charleston chiuso, un crash e due colpi che risuonano.', ['batteria', 'piatti', 'lungo'], 4],
    ['arpy', 'Una nota pizzicata, in quattro altezze diverse.', ['intonato'], 4],
    ['perc', 'Piccole percussioni per arricchire il ritmo.', ['percussioni'], 4],
    ['space', 'Suoni spaziali, elettronici.', ['elettronico', 'effetti'], 4],
    ['crow', 'Il verso di un corvo.', ['effetti', 'animali'], 4],
    ['cp', 'Il battito di mani.', ['batteria', 'mani'], 1],
    ['bd', 'La cassa: il colpo grave, il battito del ritmo.', ['batteria', 'cassa'], 1],
    ['bell', 'Una campana: un suono chiaro con armonici un po\' stonati.', ['strumento', 'intonato'], 0],
    ['epiano', 'Un piano elettrico morbido.', ['strumento', 'intonato'], 0],
    ['organ', 'Un organo a registri: le note restano finché durano.', ['strumento', 'intonato'], 0],
    ['guitar', 'Una corda pizzicata.', ['strumento', 'intonato'], 0],
    ['triangle', 'Un sintetizzatore dal suono dolce e rotondo.', ['sintetizzatore'], 0],
  ];
  const soundCode = ([name, , , files], forSky) => files
    ? (forSky ? `s("${name}:0 ~ ~ ~")` : `s("${Array.from({ length: Math.min(4, files) }, (_, k) => name + ':' + (files > 4 ? Math.round(k * (files - 1) / 3) : k)).join(' ')}")`)
    : (forSky ? `note("c4 ~ g4 ~ ~").s("${name}").gain(.5)` : `note("c4 e4 g4 c5").s("${name}").gain(.5)`);

  const LIB_P = PIANETI.filter(p => VETRINA.pianeti.includes(p.id));
  const LIB_S = SISTEMI.filter(s => VETRINA.sistemi.includes(s.id));
  const lib = { tab: 'pianeti', axes: new Set(), trads: new Set(), oll: false, q: '' };
  const TABS = [['pianeti', 'Pianeti'], ['sistemi', 'Sistemi'], ['suoni', 'Suoni'], ['nostri', 'I nostri sistemi']];
  function renderLibreria(tab) {
    if (tab && TABS.some(t => t[0] === tab)) lib.tab = tab;
    const v = $('v-libreria');
    MiniSky.detachAll(v);
    if (!v.dataset.built) {
      v.dataset.built = '1';
      v.innerHTML = `<div class="pagehead"><div><h1>Libreria</h1>
        <p class="lead">Pianeti e sistemi pronti, divisi per ciò che fanno sentire e per la tradizione da cui vengono. ▶ li fa sentire senza toccare il cielo; ＋ li mette nel cielo. Quelli con <span class="oll">da Open Live Lab</span> nascono da tutorial ed esempi dell'app completa.</p></div></div>
        <div class="libbar"><div class="tabs" id="lib-tabs"></div>
          <input class="search" id="lib-q" placeholder="Cerca: tabla, Keplero, canone, gamelan…" aria-label="Cerca nella libreria">
          <button class="pill gold" id="lib-dice">⚄ Tira i dadi</button></div>
        <div class="liblayout"><aside class="filters panel" id="lib-filters"></aside><section id="lib-list"></section></div>`;
      $('lib-q').oninput = e => { lib.q = e.target.value.toLowerCase().trim(); paintLib(); };
      $('lib-dice').onclick = openDice;
    }
    paintLib();
  }
  const libMatch = x => (!lib.axes.size || lib.axes.has(x.axis)) && (!lib.trads.size || lib.trads.has(x.trad)) && (!lib.oll || x.oll)
    && (!lib.q || (x.name + ' ' + x.desc + ' ' + (TRADS[x.trad] || '') + ' ' + (x.code || '') + ' ' + (x.loops || []).map(l => l.name).join(' ')).toLowerCase().includes(lib.q));
  function paintLib() {
    const counts = { pianeti: LIB_P.length, sistemi: LIB_S.length, suoni: SUONI.length, nostri: saved.length };
    $('lib-tabs').innerHTML = TABS.map(([k, t]) => `<button data-t="${k}" class="${lib.tab === k ? 'on' : ''}">${t}<small>${counts[k]}</small></button>`).join('');
    $('lib-tabs').querySelectorAll('button').forEach(b => b.onclick = () => { location.hash = '#libreria/' + b.dataset.t; });
    const count = f => LIB_P.filter(f).length;
    $('lib-filters').innerHTML = `
      <p class="label">Cosa fa sentire</p>
      ${Object.entries(AXES).map(([k, a]) => `<button class="chip ${lib.axes.has(k) ? 'on' : ''}" data-a="${k}" style="--c:${a.color}" title="${esc(a.desc)}"><i></i>${a.name}<span>${count(p => p.axis === k)}</span></button>`).join('')}
      <p class="hint">${lib.axes.size === 1 ? esc(AXES[[...lib.axes][0]].desc) : 'Passa sopra un filtro per sapere cosa vuol dire.'}</p>
      <p class="label">Da dove viene</p>
      ${Object.entries(TRADS).filter(([k]) => count(p => p.trad === k)).map(([k, t]) => `<button class="chip ${lib.trads.has(k) ? 'on' : ''}" data-tr="${k}"><i></i>${t}<span>${count(p => p.trad === k)}</span></button>`).join('')}
      <p class="label">&nbsp;</p>
      <button class="chip ${lib.oll ? 'on' : ''}" id="f-oll" style="--c:#F1C96B"><i></i>Solo da Open Live Lab<span>${count(p => p.oll)}</span></button>
      ${lib.axes.size || lib.trads.size || lib.oll ? '<button class="chip clear" id="f-clear">× togli i filtri</button>' : ''}`;
    const F = $('lib-filters');
    F.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { const k = b.dataset.a; lib.axes.has(k) ? lib.axes.delete(k) : lib.axes.add(k); paintLib(); });
    F.querySelectorAll('[data-tr]').forEach(b => b.onclick = () => { const k = b.dataset.tr; lib.trads.has(k) ? lib.trads.delete(k) : lib.trads.add(k); paintLib(); });
    $('f-oll').onclick = () => { lib.oll = !lib.oll; paintLib(); };
    if ($('f-clear')) $('f-clear').onclick = () => { lib.axes.clear(); lib.trads.clear(); lib.oll = false; paintLib(); };

    const list = $('lib-list');
    MiniSky.detachAll(list);
    const AX = k => AXES[k] ? AXES[k].color : '#AEB8CC';
    if (lib.tab === 'pianeti') {
      const ps = LIB_P.filter(libMatch);
      list.innerHTML = ps.length ? `<div class="grid">${ps.map(p => `<article class="card panel" style="--c:${AX(p.axis)}">
        <div class="chead"><canvas class="one" data-id="${p.id}"></canvas><div>
          <span class="axis" style="--c:${AX(p.axis)}">${AXES[p.axis].name}</span><h3>${esc(p.name)}</h3><span class="sec">un giro ogni ${p.seconds} s</span></div></div>
        <p>${esc(p.desc)}</p>
        <div class="meta"><span class="tag">${TRADS[p.trad]}</span>${p.oll ? `<span class="oll" title="${esc(p.oll)}">da Open Live Lab</span>` : ''}</div>
        <pre class="code" hidden>${esc(p.code)}</pre>
        <div class="act"><button class="mini" data-prev="p:${p.id}" data-label="▶ Ascolta">▶ Ascolta</button><button class="mini cd">{ } Codice</button><button class="mini add" data-add="${p.id}">＋ Nel cielo</button></div></article>`).join('')}</div>`
        : '<p class="empty">Nessun pianeta con questi filtri.</p>';
      list.querySelectorAll('canvas.one').forEach(c => { const p = P(c.dataset.id); miniSky(c, 'p:' + p.id, [{ ...p }], { tilt: 1 }); sceneData('p:' + p.id, [p])[0].color = AX(p.axis); });
      list.querySelectorAll('[data-prev^="p:"]').forEach(b => b.onclick = () => { const p = P(b.dataset.prev.slice(2)); startPreview(b.dataset.prev, p.name, [p], false); });
      list.querySelectorAll('[data-add]').forEach(b => b.onclick = () => { const p = P(b.dataset.add); addToSky({ ...p, cat: p.id }); });
      list.querySelectorAll('.cd').forEach(b => b.onclick = () => { const pre = b.closest('.card').querySelector('pre'); pre.hidden = !pre.hidden; });
    } else if (lib.tab === 'sistemi' || lib.tab === 'nostri') {
      const nostri = lib.tab === 'nostri';
      const ss = (nostri ? saved : LIB_S).filter(s => nostri ? (!lib.q || s.name.toLowerCase().includes(lib.q)) : libMatch(s));
      list.innerHTML = (nostri ? `<div class="savebar panel"><div><b>Salvate il cielo di adesso</b><p>Resta su questo computer, anche dopo aver chiuso la pagina. «Il cielo di prima» si aggiorna da solo ogni volta che si carica un sistema.</p></div><button class="pill gold" id="save-here">＋ Salva il cielo di adesso</button></div>` : '')
        + (ss.length ? `<div class="grid sys">${ss.map(s => `<article class="card panel" style="--c:${AX(s.axis)}">
          <div class="chead"><canvas class="sys-sky" data-id="${esc(s.id)}"></canvas><div>
            ${s.axis ? `<span class="axis" style="--c:${AX(s.axis)}">${AXES[s.axis].name}</span>` : `<span class="axis" style="--c:#F1C96B">${s.auto ? 'salvato da solo' : 'salvato'} · ${new Date(s.date).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>`}
            <h3>${esc(s.name)}</h3>${s.desc ? `<p>${esc(s.desc)}</p>` : ''}</div></div>
          <ul class="ll">${s.loops.map((l, k) => `<li style="--c:${Looks.planetario.colors[k % 8]}">${esc(l.name)} · ${clampS(l.seconds)} s</li>`).join('')}</ul>
          <div class="meta">${s.trad ? `<span class="tag">${TRADS[s.trad]}</span>` : ''}${s.oll ? `<span class="oll" title="${esc(s.oll)}">da Open Live Lab</span>` : ''}</div>
          <div class="act"><button class="mini" data-prev="s:${esc(s.id)}" data-label="▶ Ascolta">▶ Ascolta</button>${nostri && !s.auto ? `<button class="mini del" data-del="${esc(s.id)}">× elimina</button>` : ''}<button class="mini add" data-load="${esc(s.id)}">⤓ Carica nel cielo</button></div></article>`).join('')}</div>`
        : `<p class="empty">${nostri ? 'Ancora nessun sistema salvato.' : 'Nessun sistema con questi filtri.'}</p>`);
      const find = id => (nostri ? saved : LIB_S).find(s => s.id === id);
      list.querySelectorAll('canvas.sys-sky').forEach(c => { const s = find(c.dataset.id); miniSky(c, 's:' + s.id + (nostri ? ':' + s.date : ''), s.loops, {}); });
      list.querySelectorAll('[data-prev^="s:"]').forEach(b => b.onclick = () => { const s = find(b.dataset.prev.slice(2)); startPreview(b.dataset.prev, s.name, s.loops, true); });
      list.querySelectorAll('[data-load]').forEach(b => b.onclick = async () => {
        const s = find(b.dataset.load);
        if (preview) { preview = null; paintPreview(); }
        await setSky(s.loops, { fx: s.fx, backup: s.id !== 'prima' });
        if (!running) await start();
        toast('«' + s.name + '» è nel cielo.');
        location.hash = '#cielo';
      });
      list.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
        const s = find(b.dataset.del);
        if (!confirm('Eliminare «' + s.name + '»?')) return;
        saved = saved.filter(x => x !== s); save(); paintLib();
      });
      if ($('save-here')) $('save-here').onclick = saveSky;
    } else {
      const ss = SUONI.filter(s => !lib.q || (s[0] + ' ' + s[1] + ' ' + s[2].join(' ')).toLowerCase().includes(lib.q));
      list.innerHTML = `<div class="grid snd">${ss.map((s, i) => `<article class="card panel" style="--c:${Looks.planetario.colors[i % 8]}">
        <h3 class="mono">${s[0]}</h3><p>${esc(s[1])}</p>
        <div class="meta">${s[2].map(t => `<span class="tag">${t}</span>`).join('')}<span class="tag">${s[3] ? s[3] + (s[3] > 1 ? ' file' : ' file') : 'generato al momento'}</span></div>
        <pre class="code">${esc(soundCode(s, true))}</pre>
        <div class="act"><button class="mini" data-prev="snd:${s[0]}" data-label="▶ Ascolta">▶ Ascolta</button><button class="mini add" data-snd="${s[0]}">＋ Pianeta con questo suono</button></div></article>`).join('')}</div>
        <p class="empty">Gli stessi suoni del pannello SUONI di Open Live Lab.</p>`;
      list.querySelectorAll('[data-prev^="snd:"]').forEach(b => b.onclick = () => { const s = SUONI.find(x => x[0] === b.dataset.prev.slice(4)); startPreview(b.dataset.prev, 'Il suono ' + s[0], [{ name: s[0], seconds: 4, code: soundCode(s, false) }], false); });
      list.querySelectorAll('[data-snd]').forEach(b => b.onclick = () => { const s = SUONI.find(x => x[0] === b.dataset.snd); addToSky({ name: s[0], seconds: 11, code: soundCode(s, true) }); });
    }
    paintPreview();
  }
  function saveSky() {
    const name = prompt('Che nome diamo a questo sistema?', 'Il sistema del gruppo');
    if (!name) return;
    saved.unshift({ id: 'n' + Date.now(), name: name.slice(0, 60), date: Date.now(), loops: loops.map(plain), fx: { ...fx } });
    save(); toast('Salvato in Libreria, fra «I nostri sistemi».');
    if (document.body.dataset.view === 'libreria') paintLib();
  }

  /* ── i dadi ── */
  const dice = { from: 'tutto', n: 4, roll: null };
  const FROM = [['tutto', 'Da tutto'], ...Object.entries(AXES).map(([k, a]) => [k, a.name])];
  function seg(id, opts, key) {
    $(id).innerHTML = opts.map(([v, t]) => `<button data-v="${v}" class="${String(dice[key]) === String(v) ? 'on' : ''}">${t}</button>`).join('');
    $(id).querySelectorAll('button').forEach(b => b.onclick = () => { dice[key] = /^\d+$/.test(b.dataset.v) ? Number(b.dataset.v) : b.dataset.v; seg(id, opts, key); roll(); });
  }
  function roll() {
    const scale = $('d-scale').checked, primes = $('d-prime').checked, drone = $('d-drone').checked;
    let pool = LIB_P.filter(p => dice.from === 'tutto' || p.axis === dice.from || p.trad === dice.from);
    if (scale) pool = pool.filter(p => !/freq\(/.test(p.code));            // lo slendro e il monocordo hanno le loro scale
    if (pool.length < dice.n) pool = LIB_P.filter(p => !scale || !/freq\(/.test(p.code));
    const pr = [7, 11, 13, 17, 19, 23, 29, 31].sort(() => Math.random() - .5);
    let pick = [...pool].sort(() => Math.random() - .5).slice(0, dice.n);
    if (drone) pick = [P(Math.random() < .5 ? 'bordone' : 'gong', { seconds: 41 }), ...pick.filter(p => p.id !== 'bordone' && p.id !== 'gong').slice(0, dice.n - 1)];
    const out = pick.map((p, i) => ({
      name: p.name, cat: p.id, trad: p.trad,
      seconds: primes && !(drone && i === 0) ? pr[i] : p.seconds,
      code: scale ? quantizeCode(p.code) : p.code,
    }));
    dice.roll = out;
    const key = 'dice:' + Date.now();
    dice.key = key;
    if (preview && preview.id.startsWith('dice:')) { preview = null; paintPreview(); sync(); }
    MiniSky.detachAll($('dice'));
    miniSky($('dice-sky'), key, out, { labels: true });
    const every = out.map(l => clampS(l.seconds)).reduce(lcm);
    $('dice-list').innerHTML = out.map((l, k) => `<li style="--c:${Looks.planetario.colors[k % 8]}"><i></i>${esc(l.name)} <small>${TRADS[l.trad] || ''}</small><span>${l.seconds} s</span></li>`).join('')
      + `<li class="tot">di nuovo tutti insieme fra ${human(every)}</li>`;
    $('d-hear').dataset.prev = key; paintPreview();
  }
  function openDice() { $('dice').hidden = false; roll(); }
  function closeDice() { $('dice').hidden = true; if (preview && preview.id.startsWith('dice:')) stopPreview(); }

  /* ══ le viste e l'indirizzo ══════════════════════════════════════════ */
  function route() {
    const [view, a] = (location.hash.replace(/^#/, '') || 'cielo').split('/');
    const v = ['cielo', 'libreria'].includes(view) ? view : 'cielo';
    document.body.dataset.view = v;
    document.querySelectorAll('.nav a[data-v]').forEach(x => x.classList.toggle('on', x.dataset.v === v));
    if (v === 'libreria') renderLibreria(a);
    if (v === 'cielo') { resize(); renderList(); }
    const page = $('v-' + v); if (page && v !== 'cielo') page.scrollTop = 0;
  }

  /* ══ comandi ═════════════════════════════════════════════════════════ */
  $('play').onclick = () => running ? stop() : start();
  $('kep').onclick = () => setKepler(!kepler);
  $('proj').onclick = () => {
    if (document.body.dataset.view !== 'cielo') location.hash = '#cielo';
    document.body.classList.toggle('proj'); $('proj').classList.toggle('on');
    setTimeout(resize, 30);
  };
  $('now-stop').onclick = stopPreview;
  $('save').onclick = saveSky;
  $('add-lib').onclick = () => { location.hash = '#libreria/pianeti'; };
  $('add-empty').onclick = () => addToSky({ name: 'nuovo', seconds: 11, code: 'note("c4 ~ g4 ~ ~")\n  .s("epiano").gain(.6)' }).then(ok => { if (ok) { openRow = selected = loops.length - 1; renderList(); } });
  $('look-btn').onclick = e => { e.stopPropagation(); $('look-menu').hidden = !$('look-menu').hidden; };
  document.addEventListener('click', e => { if (!$('look-menu').contains(e.target) && e.target !== $('look-btn')) $('look-menu').hidden = true; });
  document.querySelectorAll('#look-menu a').forEach(a => a.onclick = e => { e.preventDefault(); setLook(a.dataset.look); $('look-menu').hidden = true; });
  $('d-again').onclick = roll;
  $('d-close').onclick = closeDice;
  $('dice').addEventListener('click', e => { if (e.target.id === 'dice') closeDice(); });
  $('d-hear').onclick = () => startPreview(dice.key, 'I dadi', dice.roll, true);
  $('d-load').onclick = async () => {
    const r = dice.roll; closeDice();
    await setSky(r);
    if (!running) await start();
    toast('Il sistema dei dadi è nel cielo.');
    location.hash = '#cielo';
  };
  ['d-scale', 'd-prime', 'd-drone'].forEach(id => $(id).onchange = roll);
  seg('d-from', FROM, 'from'); seg('d-n', [[3, '3'], [4, '4'], [5, '5']], 'n');
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (!$('dice').hidden) closeDice(); else if (document.body.classList.contains('proj')) $('proj').click(); }
    if (e.code !== 'Space' || /^(INPUT|TEXTAREA|BUTTON|A|SELECT)$/.test(e.target.tagName) || e.target.closest('.knob')) return;
    e.preventDefault();
    running ? stop() : start();
  });
  addEventListener('hashchange', route);

  /* ══ avvio ═══════════════════════════════════════════════════════════ */
  (async () => {
    load();
    document.body.dataset.look = look;
    document.querySelectorAll('#look-menu a').forEach(a => a.classList.toggle('on', a.dataset.look === look));
    buildKnobs(); paintTransport(); paintPreview();
    route();
    new ResizeObserver(resize).observe(canvas);
    requestAnimationFrame(frame);
    setStatus('Preparo i suoni…');
    if (!(await OrbitsAudio.ready)) { setStatus('Il suono non è partito: ricarica la pagina.'); return; }
    await Promise.all(loops.map(l => compile(l.code).then(p => { l.pattern = p; }, e => { l.error = e.message || String(e); })));
    renderList();
    setStatus(OrbitsAudio.samplesLoaded ? '' : 'I suoni registrati non si sono caricati: ricarica la pagina. Le note suonano comunque.');
    // per i controlli automatici dal browser senza schermo
    window.__orbite = { compile, get loops() { return loops; }, get preview() { return preview; }, get running() { return running; }, sync };
  })();
})();
