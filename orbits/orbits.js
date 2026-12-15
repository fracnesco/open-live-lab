/* ════════════════════════════════════════════════════════════════════════
   ORBITE — la vista

   Un loop è un pezzetto di codice Strudel più una durata in secondi. Ogni
   loop ha la sua orbita: un cerchio su cui i suoi suoni stanno fermi, come
   segni su un quadrante, e un pianeta che lo percorre in quel numero di
   secondi e li fa suonare quando li incontra. Loop di durate diverse si
   sfasano di continuo: è lì che nasce il paesaggio.

   Tre cose da sapere prima di toccarla:

   1. Il suono passa solo da OrbitsAudio (audio.js). Qui non si chiama mai
      Strudel direttamente.
   2. Il disegno non ha un orologio suo: a ogni fotogramma chiede a
      OrbitsAudio.now() a che secondo siamo e disegna quello. Quindi non va
      mai alla deriva rispetto a ciò che si sente.
   3. Valutare è eseguire codice: un loop cambiato si applica solo su un
      gesto (il bottone «aggiorna» o Ctrl+Invio), mai mentre si scrive.
   ════════════════════════════════════════════════════════════════════════ */

(() => {

  const STORE = 'livelab.orbits.v1';
  const MAX_LOOPS = 8;
  const MIN_S = 3, MAX_S = 60;
  const MAX_EVENTS = 96;          // oltre, un'orbita non si legge più
  const LABELS_UP_TO = 14;        // oltre, i nomi dei suoni si accavallano

  /* L'esempio di partenza: poche note, molto silenzio, durate che non hanno
     divisori in comune — così i quattro loop non si ritrovano quasi mai
     nello stesso punto. */
  const EXAMPLE = {
    room: 0.8,
    loops: [
      { name: 'piano',   seconds: 17, code: 'note("f4 ~ ~ ab4 ~ ~ c5 ~")\n  .s("epiano").gain(.7)' },
      { name: 'voce',    seconds: 20, code: 'note("~ c4 ~ ~ eb4 ~ f3 ~")\n  .s("triangle").attack(1.5).release(3).lpf(900).gain(.5)' },
      { name: 'campana', seconds: 23, code: 'note("ab5 ~ ~ ~ db5 ~ ~ ~ ~")\n  .s("bell").gain(.4)' },
      { name: 'spazio',  seconds: 13, code: 's("space:1 ~ ~ ~ east:2 ~")\n  .gain(.5)' },
    ],
  };
  const NEW_LOOP = { name: 'nuovo', seconds: 11, code: 'note("c4 ~ g4 ~ ~")\n  .s("epiano").gain(.6)' };

  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  /* ── stato ─────────────────────────────────────────────────────────── */
  let loops = [];
  let room = EXAMPLE.room;
  let selected = 0;
  let running = false;
  let nextId = 1;

  function makeLoop(src) {
    return {
      id: nextId++,
      name: String(src.name || 'loop').slice(0, 24),
      code: String(src.code || ''),
      seconds: Math.min(MAX_S, Math.max(MIN_S, Math.round(Number(src.seconds) || 10))),
      muted: !!src.muted,
      pattern: null,       // l'ultimo codice che funzionava, già valutato
      error: null,
      cache: null,         // { cycle, events } dell'ultimo giro interrogato
      ui: null,
    };
  }

  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({
        room,
        loops: loops.map(l => ({ name: l.name, code: l.code, seconds: l.seconds, muted: l.muted })),
      }));
    } catch (_) {}
  }

  function load() {
    let data = null;
    try { data = JSON.parse(localStorage.getItem(STORE)); } catch (_) {}
    if (!data || !Array.isArray(data.loops) || !data.loops.length) data = EXAMPLE;
    room = Math.min(1, Math.max(0, Number(data.room)));
    if (!isFinite(room)) room = EXAMPLE.room;
    loops = data.loops.slice(0, MAX_LOOPS).map(makeLoop);
    selected = 0;
  }

  /* ── tempo ─────────────────────────────────────────────────────────── */
  const gcd = (a, b) => b ? gcd(b, a % b) : a;
  const lcm = (a, b) => a / gcd(a, b) * b;

  /** Ogni quanti secondi i loop accesi ripartono tutti insieme. */
  function alignEvery() {
    const on = loops.filter(l => l.pattern && !l.muted);
    return on.length ? on.map(l => l.seconds).reduce(lcm) : 0;
  }

  function human(s) {
    s = Math.max(0, Math.round(s));
    const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600),
          m = Math.floor(s % 3600 / 60), sec = s % 60;
    if (d) return d + ' g ' + h + ' h';
    if (h) return h + ' h ' + m + ' min';
    if (m) return m + ' min ' + sec + ' s';
    return sec + ' s';
  }
  const clock = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

  /* ── i suoni di un giro ────────────────────────────────────────────── */
  function describe(value) {
    if (value == null || typeof value !== 'object') return { label: String(value), kind: 'note' };
    if (value.note != null) return { label: String(value.note), kind: 'note' };
    if (value.freq != null) return { label: Math.round(value.freq) + ' Hz', kind: 'note' };
    if (value.s != null) return { label: value.s + (value.n != null ? ':' + value.n : ''), kind: 'sample' };
    if (value.n != null) return { label: String(value.n), kind: 'note' };
    return { label: '·', kind: 'note' };
  }

  /** I suoni del giro numero `cycle` di un loop: dove stanno sull'orbita
      (at, da 0 a 1), quanto durano (len, in giri), come si chiamano. Si
      interroga a ogni giro perché un pattern può cambiare da un giro
      all'altro (<a b>, sometimes…). */
  function eventsOf(loop, cycle) {
    if (!loop.pattern) return [];
    if (loop.cache && loop.cache.cycle === cycle) return loop.cache.events;
    let events = [];
    try {
      events = loop.pattern.queryArc(cycle, cycle + 1)
        .filter(h => h.whole && h.hasOnset())
        .slice(0, MAX_EVENTS)
        .map(h => ({
          at: Number(h.whole.begin) - cycle,
          len: Number(h.whole.end) - Number(h.whole.begin),
          ...describe(h.value),
        }))
        .sort((a, b) => a.at - b.at);
    } catch (e) {
      console.warn('[orbite] loop non interrogabile:', e);
    }
    loop.cache = { cycle, events };
    return events;
  }

  function kindOf(loop) {
    const ev = eventsOf(loop, 0);
    const notes = ev.some(e => e.kind === 'note'), samples = ev.some(e => e.kind === 'sample');
    return notes && samples ? 'note e suoni' : samples ? 'suoni' : notes ? 'note' : '';
  }

  /* ── suono ─────────────────────────────────────────────────────────── */
  const audible = () => loops.filter(l => l.pattern && !l.muted)
    .map(l => ({ pattern: l.pattern, seconds: l.seconds }));

  /** Se sta suonando, fa sentire subito lo stato attuale. */
  function refresh() {
    if (running) OrbitsAudio.play(audible(), room);
  }

  async function start() {
    if (running) return;
    if (!(await OrbitsAudio.play(audible(), room))) {
      setStatus('Il suono non è partito: ricarica la pagina.');
      return;
    }
    running = true;
    document.body.classList.add('running');
  }

  function stop() {
    OrbitsAudio.stop();
    running = false;
    document.body.classList.remove('running');
    for (const l of loops) l.cache = null;
  }

  /** Valuta il codice scritto nella scheda. Se non funziona il loop continua
      a suonare com'era, e la scheda dice cosa non va. */
  async function apply(loop) {
    const code = loop.ui.code.value;
    try {
      loop.pattern = await OrbitsAudio.pattern(code);
      loop.code = code;
      loop.error = null;
      loop.cache = null;
      save();
      refresh();
    } catch (e) {
      loop.error = (e && e.message) ? e.message : String(e);
    }
    paintCard(loop);
    updateCount();
  }

  /* ── le schede dei loop ────────────────────────────────────────────── */
  const colorVar = i => i === 0 ? '--sound' : '--track-' + (i + 1);

  function buildCard(loop) {
    const card = el('article', 'card');
    const head = el('div', 'card-head');
    const dot = el('span', 'dot');
    const name = el('input', 'name');
    name.type = 'text'; name.maxLength = 24; name.value = loop.name;
    name.setAttribute('aria-label', 'Nome del loop');
    const kind = el('span', 'kind');
    const secs = el('span', 'secs');
    const mute = el('button', 'icon', '');
    mute.type = 'button';
    const remove = el('button', 'icon', '×');
    remove.type = 'button'; remove.title = 'Togli questa orbita';
    remove.setAttribute('aria-label', 'Togli questa orbita');
    head.append(dot, name, kind, secs, mute, remove);

    const code = el('textarea', 'code');
    code.value = loop.code; code.spellcheck = false; code.rows = 3;
    code.setAttribute('aria-label', 'Codice del loop');
    const bar = el('div', 'apply-bar');
    const applyBtn = el('button', 'button small', 'aggiorna');
    applyBtn.type = 'button';
    bar.append(applyBtn, el('span', 'hint', 'oppure Ctrl+Invio'));
    const err = el('p', 'error');

    const durRow = el('label', 'dur');
    const range = el('input');
    range.type = 'range'; range.min = MIN_S; range.max = MAX_S; range.step = 1; range.value = loop.seconds;
    durRow.append(el('span', 'section-label', 'Durata'), range);

    card.append(head, code, bar, err, durRow);
    loop.ui = { card, dot, name, kind, secs, mute, code, bar, err, range };

    card.addEventListener('pointerdown', () => select(loop));
    card.addEventListener('focusin', () => select(loop));
    name.addEventListener('input', () => { loop.name = name.value.trim() || 'loop'; save(); });
    code.addEventListener('input', () => paintCard(loop));
    code.addEventListener('keydown', e => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); apply(loop); }
    });
    applyBtn.addEventListener('click', () => apply(loop));
    range.addEventListener('input', () => {
      loop.seconds = Number(range.value);
      paintCard(loop); save(); refresh();
    });
    mute.addEventListener('click', () => {
      loop.muted = !loop.muted;
      paintCard(loop); save(); refresh();
    });
    remove.addEventListener('click', e => {
      e.stopPropagation();
      loops = loops.filter(l => l !== loop);
      selected = Math.min(selected, Math.max(0, loops.length - 1));
      renderCards(); save(); refresh();
    });
    return card;
  }

  function paintCard(loop) {
    const u = loop.ui, i = loops.indexOf(loop);
    u.card.style.setProperty('--c', 'var(' + colorVar(i) + ')');
    u.card.classList.toggle('selected', i === selected);
    u.card.classList.toggle('muted', loop.muted);
    u.kind.textContent = kindOf(loop);
    u.kind.hidden = !u.kind.textContent;
    u.dot.classList.toggle('diamond', kindOf(loop) === 'suoni');
    u.secs.textContent = loop.seconds + ' s';
    u.mute.textContent = loop.muted ? 'spento' : 'acceso';
    u.mute.title = loop.muted ? 'Riaccendi questa orbita' : 'Spegni questa orbita';
    u.mute.setAttribute('aria-pressed', String(loop.muted));
    u.bar.hidden = u.code.value === loop.code && !loop.error;
    u.err.hidden = !loop.error;
    u.err.textContent = loop.error ? 'Questo codice non funziona: ' + loop.error + '. Intanto il loop suona com\'era.' : '';
  }

  function updateCount() {
    $('loop-count').textContent = 'Orbite · ' + loops.length + ' loop';
    $('add').hidden = loops.length >= MAX_LOOPS;
  }

  function renderCards() {
    const box = $('cards');
    box.textContent = '';
    for (const l of loops) box.append(buildCard(l));
    for (const l of loops) paintCard(l);
    updateCount();
  }

  function select(loop) {
    const i = loops.indexOf(loop);
    if (i < 0 || i === selected) return;
    selected = i;
    for (const l of loops) l.ui.card.classList.toggle('selected', l === loop);
  }

  /* ── il disegno ────────────────────────────────────────────────────── */
  const canvas = $('sky');
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0;
  let css = {};

  function readTheme() {
    const s = getComputedStyle(document.documentElement);
    const v = n => s.getPropertyValue(n).trim();
    css = {
      bg: v('--bg'), panel: v('--panel'), line: v('--line'), line2: v('--line-2'),
      ink: v('--ink'), ink2: v('--ink-2'), label: v('--label'), accent: v('--accent'),
      mono: v('--font-mono') || 'monospace', ui: v('--font-ui') || 'sans-serif',
      loops: Array.from({ length: MAX_LOOPS }, (_, i) => v(colorVar(i)) || v('--sound')),
    };
  }

  function resize() {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = r.width; H = r.height;
    canvas.width = Math.max(2, Math.round(W * dpr));
    canvas.height = Math.max(2, Math.round(H * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** Dove sta ogni orbita: la prima è la più esterna. */
  function geometry() {
    const cx = W / 2, cy = H / 2 + 12;
    const outer = Math.max(60, Math.min(W - 70, H - 96) / 2);
    const core = Math.max(46, Math.min(96, outer * 0.26));
    const n = loops.length;
    const gap = n > 1 ? Math.min(66, (outer - core - 30) / (n - 1)) : 0;
    return { cx, cy, outer, core, radius: i => outer - i * gap };
  }

  const angle = frac => -Math.PI / 2 + frac * 2 * Math.PI;   // 0 = in alto, senso orario

  function marker(x, y, kind, size, fill, stroke) {
    ctx.beginPath();
    if (kind === 'sample') {
      ctx.moveTo(x, y - size); ctx.lineTo(x + size, y); ctx.lineTo(x, y + size); ctx.lineTo(x - size, y);
      ctx.closePath();
    } else {
      ctx.arc(x, y, size * 0.85, 0, 2 * Math.PI);
    }
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke(); }
  }

  function pill(text, right, y, color, strong) {
    ctx.font = '500 11px ' + css.mono;
    const w = ctx.measureText(text).width + 16, h = 20;
    const x = right - w;
    ctx.beginPath();
    ctx.roundRect(x, y - h / 2, w, h, 3);
    ctx.fillStyle = css.bg; ctx.globalAlpha = 0.92; ctx.fill();
    ctx.globalAlpha = strong ? 1 : 0.55;
    ctx.strokeStyle = color; ctx.lineWidth = strong ? 1.5 : 1; ctx.stroke();
    ctx.globalAlpha = strong ? 1 : 0.8;
    ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 8, y + 0.5);
    ctx.globalAlpha = 1;
  }

  let playingKey = '';

  function draw() {
    requestAnimationFrame(draw);
    if (!W || !H) return;
    const now = running ? OrbitsAudio.now() : null;
    const t = now == null ? 0 : Math.max(0, now);
    const g = geometry();
    const sounding = [];

    ctx.clearRect(0, 0, W, H);

    // la partenza comune: tutti i pianeti passano di qui al secondo zero
    ctx.setLineDash([2, 5]);
    ctx.strokeStyle = css.accent; ctx.globalAlpha = 0.55; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(g.cx, g.cy - g.outer - 30); ctx.lineTo(g.cx, g.cy - g.core); ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.9;
    ctx.font = '11px ' + css.mono; ctx.fillStyle = css.accent;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('partenza comune', g.cx + 10, g.cy - g.outer - 31);
    ctx.globalAlpha = 1;

    loops.forEach((loop, i) => {
      const r = g.radius(i), color = css.loops[i];
      const on = !!loop.pattern && !loop.muted;
      const turn = t / loop.seconds, cycle = Math.floor(turn), frac = turn - cycle;
      const events = eventsOf(loop, cycle);
      const isSel = i === selected;

      // l'orbita
      ctx.beginPath(); ctx.arc(g.cx, g.cy, r, 0, 2 * Math.PI);
      ctx.strokeStyle = color; ctx.lineWidth = isSel ? 1.6 : 1;
      ctx.globalAlpha = !on ? 0.18 : isSel ? 0.75 : 0.38;
      if (!on) ctx.setLineDash([3, 6]);
      ctx.stroke(); ctx.setLineDash([]);
      ctx.globalAlpha = 1;

      // la scia del pianeta
      if (on && running) {
        const tail = Math.min(0.14, 2.5 / loop.seconds, turn);
        const steps = 14;
        ctx.lineCap = 'round'; ctx.strokeStyle = color;
        for (let k = 0; k < steps; k++) {
          const a0 = angle(frac - tail * (1 - k / steps)), a1 = angle(frac - tail * (1 - (k + 1) / steps));
          ctx.beginPath(); ctx.arc(g.cx, g.cy, r, a0, a1 + 0.004);
          ctx.globalAlpha = 0.5 * Math.pow((k + 1) / steps, 2); ctx.lineWidth = 2 + 4 * (k + 1) / steps;
          ctx.stroke();
        }
        ctx.lineCap = 'butt'; ctx.globalAlpha = 1;
      }

      // i suoni, fermi sull'orbita
      const labels = events.length <= LABELS_UP_TO;
      for (const e of events) {
        const a = angle(e.at), x = g.cx + r * Math.cos(a), y = g.cy + r * Math.sin(a);
        const age = (frac - e.at) * loop.seconds;            // secondi da quando è stato toccato
        const lit = on && running && age >= 0 && age < Math.max(0.6, e.len * loop.seconds);
        if (lit) sounding.push({ loop, i, e });
        if (on && running && age >= 0 && age < 2.4) {        // l'onda di quando parte
          ctx.beginPath(); ctx.arc(x, y, 7 + age * 13, 0, 2 * Math.PI);
          ctx.strokeStyle = color; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.5 * (1 - age / 2.4);
          ctx.stroke(); ctx.globalAlpha = 1;
        }
        ctx.globalAlpha = on ? 1 : 0.35;
        if (lit) { ctx.shadowColor = color; ctx.shadowBlur = 14; }
        marker(x, y, e.kind, lit ? 7 : 5.5, lit ? color : css.bg, color);
        ctx.shadowBlur = 0;
        if (labels) {
          // subito fuori dall'orbita; in alto si sposta a destra della linea
          const lx = g.cx + (r + 15) * Math.cos(a), ly = g.cy + (r + 15) * Math.sin(a);
          const c = Math.cos(a);
          ctx.font = (lit ? '600 ' : '') + '11px ' + css.mono;
          ctx.fillStyle = lit ? color : css.label;
          ctx.textAlign = Math.abs(c) < 0.25 ? (e.at < 0.25 || e.at > 0.75 ? 'left' : 'center') : c > 0 ? 'left' : 'right';
          ctx.textBaseline = 'middle';
          ctx.fillText(e.label, Math.abs(c) < 0.25 && ctx.textAlign === 'left' ? lx + 8 : lx, ly);
        }
        ctx.globalAlpha = 1;
      }

      // il pianeta
      if (on) {
        const a = angle(frac), x = g.cx + r * Math.cos(a), y = g.cy + r * Math.sin(a);
        ctx.shadowColor = color; ctx.shadowBlur = running ? 18 : 0;
        ctx.beginPath(); ctx.arc(x, y, running ? 4.5 : 3, 0, 2 * Math.PI);
        ctx.fillStyle = running ? css.ink : color; ctx.fill();
        ctx.shadowBlur = 0;
      }
    });

    // i nomi, a sinistra della partenza (sopra tutto il resto)
    loops.forEach((loop, i) => {
      pill((i + 1) + ' · ' + loop.name + ' · ' + loop.seconds + ' s',
        g.cx - 12, g.cy - g.radius(i), css.loops[i], i === selected);
    });

    // il centro: fra quanto si ritrovano tutti alla partenza
    const every = alignEvery();
    ctx.beginPath(); ctx.arc(g.cx, g.cy, g.core, 0, 2 * Math.PI);
    ctx.fillStyle = css.panel; ctx.fill();
    ctx.strokeStyle = css.line2; ctx.lineWidth = 1; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const small = g.core < 70;
    ctx.font = (small ? '8px ' : '9.5px ') + css.mono; ctx.fillStyle = css.label;
    ctx.fillText(running ? 'DI NUOVO INSIEME TRA' : 'INSIEME OGNI', g.cx, g.cy - g.core * 0.36);
    ctx.font = '600 ' + (small ? 15 : 21) + 'px ' + css.mono; ctx.fillStyle = css.accent;
    ctx.fillText(every ? human(running ? every - (t % every) : every) : '—', g.cx, g.cy + 2);
    ctx.font = (small ? '9px ' : '11px ') + css.ui; ctx.fillStyle = css.label;
    ctx.fillText(running ? 'tempo ' + clock(t) : 'premi Avvia', g.cx, g.cy + g.core * 0.42);

    // «ora suonano»: si riscrive solo quando cambia
    const key = sounding.map(s => s.loop.id + '/' + s.e.at).join(' ');
    if (key !== playingKey) {
      playingKey = key;
      const list = $('playing');
      list.textContent = '';
      if (!sounding.length) {
        list.append(el('li', 'none', running ? 'silenzio' : 'niente: è fermo'));
      }
      for (const s of sounding) {
        const li = el('li');
        li.style.setProperty('--c', css.loops[s.i]);
        const dot = el('span', 'dot' + (s.e.kind === 'sample' ? ' diamond' : ''));
        li.append(dot, el('span', 'what', s.e.label), el('span', 'who', s.loop.name));
        list.append(li);
      }
    }
  }

  /* un clic su un'orbita la seleziona, e mostra la sua scheda */
  canvas.addEventListener('click', e => {
    const b = canvas.getBoundingClientRect(), g = geometry();
    const d = Math.hypot(e.clientX - b.left - g.cx, e.clientY - b.top - g.cy);
    let best = -1, bestGap = 14;
    loops.forEach((_, i) => {
      const gap = Math.abs(d - g.radius(i));
      if (gap < bestGap) { bestGap = gap; best = i; }
    });
    if (best < 0) return;
    select(loops[best]);
    loops[best].ui.card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });

  /* ── comandi ───────────────────────────────────────────────────────── */
  function setStatus(text) { $('status').textContent = text || ''; }

  function paintRoom() {
    $('room').value = room;
    $('room-value').textContent = room.toFixed(2).replace('.', ',');
  }

  $('play').addEventListener('click', start);
  $('stop').addEventListener('click', stop);
  $('room').addEventListener('input', e => {
    room = Number(e.target.value);
    paintRoom(); save(); refresh();
  });
  $('add').addEventListener('click', async () => {
    if (loops.length >= MAX_LOOPS) return;
    const loop = makeLoop(NEW_LOOP);
    loops.push(loop);
    selected = loops.length - 1;
    renderCards();
    await apply(loop);
    loop.ui.card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  $('reset').addEventListener('click', async () => {
    if (!confirm('Tornare ai quattro loop dell\'esempio? Quelli di adesso si perdono.')) return;
    stop();
    try { localStorage.removeItem(STORE); } catch (_) {}
    load(); renderCards(); paintRoom();
    await evaluateAll();
  });
  document.addEventListener('keydown', e => {
    // la barra spaziatrice avvia e ferma, ma non mentre si scrive
    if (e.code !== 'Space' || /^(INPUT|TEXTAREA|BUTTON|A)$/.test(e.target.tagName)) return;
    e.preventDefault();
    running ? stop() : start();
  });

  async function evaluateAll() {
    for (const loop of loops) await apply(loop);
  }

  /* ── avvio ─────────────────────────────────────────────────────────── */
  (async () => {
    readTheme();
    load();
    renderCards();
    paintRoom();
    resize();
    new ResizeObserver(resize).observe(canvas);
    // i font arrivano dopo: le misure del testo nel disegno vanno rifatte
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(readTheme);
    requestAnimationFrame(draw);

    setStatus('Preparo i suoni…');
    if (!(await OrbitsAudio.ready)) {
      setStatus('Il suono non è partito: ricarica la pagina.');
      return;
    }
    await evaluateAll();
    setStatus(OrbitsAudio.samplesLoaded ? '' :
      'I suoni registrati non si sono caricati: ricarica la pagina. Le note suonano comunque.');
  })();
})();
