/* ════════════════════════════════════════════════════════════════════════
   ORBITE · ASPETTI — tre modi di disegnare lo stesso cielo

   Planetario (il principale), Astrario e Taccuino. Un aspetto non sa
   niente del suono: riceve a ogni fotogramma una descrizione di ciò che
   c'è (F) e la disegna. Così si possono aggiungere aspetti senza toccare
   il resto.

     Looks[nome] = {
       tilt,                     schiacciamento delle orbite (1 = cerchio)
       colors: [..8],            un colore per pianeta
       geometry(W, H, panels)    → { cx, cy, R, minR }
       draw(ctx, W, H, F)
     }

   F = { loops: [{ name, seconds, color, on, sel, r, frac, events, hits }],
         running, fx: { space, light, comet }, fired: [{ li, e }], energy }
     events: [{ at, len, label, kind, grid }]   kind: 'note' | 'sample'
     hits:   [{ ei, age }]   le note suonate da poco, con i secondi trascorsi
     frac:   dove sta il pianeta (0..1), oppure 0 se è fermo

   MiniSky disegna un piccolo planetario nelle schede dei menu.
   ════════════════════════════════════════════════════════════════════════ */

const Looks = (() => {
  const TAU = Math.PI * 2;
  const ang = f => -Math.PI / 2 + f * TAU;
  const hexA = (hex, a) => hex + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0');
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a))})`;

  /* ══ PLANETARIO ════════════════════════════════════════════════════ */
  const planetario = (() => {
    const TILT = 0.5;
    let stars = [], sw = 0, sh = 0;
    function makeStars(W, H) {
      sw = W; sh = H;
      stars = Array.from({ length: Math.round(W * H / 3000) }, () => ({ x: Math.random() * W, y: Math.random() * H, r: Math.random() ** 3 * 1.6 + .25, p: Math.random() * TAU, s: .3 + Math.random() }));
    }
    function geometry(W, H, side) {
      const cx = side ? W / 2 + (side.left - side.right) / 2 : W / 2;
      const usable = side ? W - side.left - side.right - 40 : W - 80;
      const cy = H / 2 + 24;
      const R = Math.max(80, Math.min(usable / 2, (H - 150) / 2 / TILT, 620));
      return { cx, cy, R, minR: R * .3 };
    }
    function draw(ctx, W, H, F, g) {
      if (W !== sw || H !== sh) makeStars(W, H);
      const now = performance.now() / 1000, m = F.fx, { cx, cy, R } = g;
      ctx.fillStyle = '#020309'; ctx.fillRect(0, 0, W, H);
      const neb = ctx.createRadialGradient(cx - R * .3, cy - 80, 10, cx, cy, Math.max(W, H) * .7);
      neb.addColorStop(0, `rgba(60,50,120,${.16 + m.light * .12})`); neb.addColorStop(.5, 'rgba(20,30,70,.10)'); neb.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = neb; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#dfe6ff';
      for (const s of stars) {
        ctx.globalAlpha = (.55 + .45 * Math.sin(now * s.s + s.p)) * (.3 + m.light * .55);
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (!F.loops.length) return;

      const items = [];
      F.loops.forEach((l, i) => {
        const P = a => [cx + l.r * Math.cos(a), cy + l.r * Math.sin(a) * TILT];
        l.events.forEach((e, ei) => {
          const [x, y] = P(ang(e.at));
          const h = l.hits.find(h => h.ei === ei);
          items.push({ y, fn: () => note(ctx, x, y, l, e, h ? h.age : 99, m) });
        });
        const a = ang(l.frac), [px, py] = P(a);
        items.push({ y: py, fn: () => planet(ctx, l, a, px, py, P, g, F.running, m) });
      });
      // la partenza
      const top = Math.max(...F.loops.map(l => l.r));
      ctx.strokeStyle = 'rgba(241,201,107,.35)'; ctx.setLineDash([2, 5]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx, cy - 30); ctx.lineTo(cx, cy - top * TILT - 22); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = '500 10.5px Outfit, sans-serif'; ctx.fillStyle = 'rgba(241,201,107,.75)'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.fillText('PARTENZA', cx, cy - top * TILT - 30);

      F.loops.forEach(l => orbit(ctx, cx, cy, l, Math.PI, TAU));
      items.filter(it => it.y < cy).sort((a, b) => a.y - b.y).forEach(it => it.fn());
      sun(ctx, cx, cy, R, F.energy, m);
      F.loops.forEach(l => orbit(ctx, cx, cy, l, 0, Math.PI));
      items.filter(it => it.y >= cy).sort((a, b) => a.y - b.y).forEach(it => it.fn());
    }
    function orbit(ctx, cx, cy, l, a0, a1) {
      ctx.beginPath(); ctx.ellipse(cx, cy, l.r, l.r * TILT, 0, a0, a1);
      const front = a0 === 0;
      ctx.strokeStyle = hexA(l.color, !l.on ? .12 : l.sel ? (front ? .8 : .45) : (front ? .42 : .2));
      ctx.lineWidth = l.sel ? 2 : front ? 1.4 : 1;
      if (!l.on) ctx.setLineDash([3, 6]);
      ctx.stroke(); ctx.setLineDash([]);
    }
    function sun(ctx, cx, cy, R, energy, m) {
      const pulse = Math.min(1, energy * .4), rs = R * .07 * (1 + pulse * .25);
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rs * 6);
      g.addColorStop(0, `rgba(255,236,190,${.55 + pulse * .3})`); g.addColorStop(.15, `rgba(241,201,107,${.35 + pulse * .25})`);
      g.addColorStop(.5, `rgba(241,150,80,${.05 + m.light * .06})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, rs * 6, 0, TAU); ctx.fill();
      const core = ctx.createRadialGradient(cx - rs * .3, cy - rs * .3, 0, cx, cy, rs);
      core.addColorStop(0, '#fffaf0'); core.addColorStop(.6, '#ffd98a'); core.addColorStop(1, '#f0a850');
      ctx.fillStyle = core; ctx.beginPath(); ctx.arc(cx, cy, rs, 0, TAU); ctx.fill();
    }
    function note(ctx, x, y, l, e, age, m) {
      const c = l.color, life = 1.6 + m.space * 4.5;
      if (age < life) {
        const echoes = m.comet > .08 ? 1 + Math.round(m.comet * 4) : 0;
        for (let k = 0; k <= echoes; k++) {
          const ag = age - k * .62;
          if (ag < 0 || ag > life) continue;
          const p = ag / life, rad = 6 + p * (30 + m.space * 50) * (k ? .6 : 1);
          ctx.beginPath(); ctx.ellipse(x, y, rad, rad * TILT * 1.4, 0, 0, TAU);
          ctx.strokeStyle = hexA(c, (1 - p) * (k ? .35 * (1 - k / (echoes + 1)) : .7)); ctx.lineWidth = k ? 1 : 1.6; ctx.stroke();
        }
      }
      const lit = Math.max(0, 1 - age / 1.2);
      const size = (e.kind === 'sample' ? 4 : 3.6) + lit * 4;
      ctx.globalAlpha = l.on ? 1 : .3;
      ctx.shadowColor = c; ctx.shadowBlur = 6 + lit * 24;
      ctx.fillStyle = lit > 0 ? '#ffffff' : hexA(c, .85);
      if (e.kind === 'sample') { ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4); ctx.fillRect(-size * .7, -size * .7, size * 1.4, size * 1.4); ctx.restore(); }
      else { ctx.beginPath(); ctx.arc(x, y, size, 0, TAU); ctx.fill(); }
      ctx.shadowBlur = 0;
      if (lit > 0) {
        ctx.globalAlpha = lit; ctx.font = '500 12px "JetBrains Mono", monospace'; ctx.fillStyle = c; ctx.textAlign = 'center';
        ctx.fillText(e.label, x, y - 14 - (1 - lit) * 8);
      }
      ctx.globalAlpha = 1;
    }
    function planet(ctx, l, a, px, py, P, g, running, m) {
      if (!l.on) { ctx.globalAlpha = .35; }
      if (running && l.on) {
        const len = Math.min(.25 + m.comet * 1.4, l.frac * TAU + .001), N = 40;
        for (let k = N; k > 0; k--) {
          const [x, y] = P(a - len * k / N);
          ctx.fillStyle = hexA(l.color, (1 - k / N) * .5); ctx.beginPath(); ctx.arc(x, y, 3.2 * (1 - k / N) + .6, 0, TAU); ctx.fill();
        }
      }
      const depth = (py - g.cy) / (l.r * TILT || 1);
      const size = (6 + Math.min(60, l.seconds) / 5) * (1 + depth * .18);
      const glow = ctx.createRadialGradient(px, py, 0, px, py, size * 4);
      glow.addColorStop(0, hexA(l.color, l.sel ? .6 : .42)); glow.addColorStop(1, hexA(l.color, 0));
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(px, py, size * 4, 0, TAU); ctx.fill();
      const dx = g.cx - px, dy = g.cy - py, d = Math.hypot(dx, dy) || 1;
      const gr = ctx.createRadialGradient(px + dx / d * size * .45, py + dy / d * size * .45, size * .1, px, py, size);
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(.35, l.color); gr.addColorStop(1, '#0a0d1a');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(px, py, size, 0, TAU); ctx.fill();
      ctx.font = (l.sel ? '600 ' : '500 ') + '12.5px Outfit, sans-serif'; ctx.fillStyle = 'rgba(242,245,251,.88)'; ctx.textAlign = 'left';
      ctx.fillText(l.name, px + size + 8, py + 4);
      ctx.globalAlpha = 1;
    }
    return { tilt: TILT, colors: ['#62C0FF', '#A99BFF', '#7FE0A8', '#FF8FC8', '#F1C96B', '#4FD6D0', '#E88BC4', '#B6D36A'], geometry, draw };
  })();

  /* ══ ASTRARIO ══════════════════════════════════════════════════════ */
  const astrario = (() => {
    const INK = '#3B2A18', INK2 = '#6B5236', BRASS2 = '#E2C27A', RED = '#9E3B2A';
    const GLYPH = ['☿', '♀', '♁', '♂', '♃', '♄', '☽', '⛢'];
    const ROMAN = n => [['L', 50], ['XL', 40], ['X', 10], ['IX', 9], ['V', 5], ['IV', 4], ['I', 1]].reduce((s, [r, v]) => { while (n >= v) { s += r; n -= v; } return s; }, '');
    let grain = null, gw = 0, gh = 0;
    function makeGrain(W, H) {
      gw = W; gh = H; grain = document.createElement('canvas'); grain.width = W; grain.height = H;
      const g = grain.getContext('2d');
      const bg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .2, W / 2, H / 2, Math.max(W, H) * .75);
      bg.addColorStop(0, '#F3EBD6'); bg.addColorStop(.7, '#EADCBA'); bg.addColorStop(1, '#D8C59A');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      for (let i = 0; i < W * H / 60; i++) {
        g.fillStyle = `rgba(${Math.random() < .5 ? '90,60,20' : '255,250,235'},${Math.random() * .08})`;
        g.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 1.5, 1 + Math.random() * 1.5);
      }
    }
    function star(ctx, x, y, r, pts, fill, stroke) {
      ctx.beginPath();
      for (let k = 0; k < pts * 2; k++) { const a = -Math.PI / 2 + k * Math.PI / pts, rr = k % 2 ? r * .42 : r; ctx.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a)); }
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
    }
    function geometry(W, H, side) {
      const cx = side ? W / 2 + (side.left - side.right) / 2 : W / 2;
      const usable = side ? W - side.left - side.right - 40 : W - 80;
      const R = Math.max(80, Math.min(usable / 2, (H - 130) / 2) - 40);
      return { cx, cy: H / 2 + 28, R, minR: R * .36 };
    }
    function draw(ctx, W, H, F, g) {
      if (W !== gw || H !== gh) makeGrain(W, H);
      ctx.drawImage(grain, 0, 0, W, H);
      const now = performance.now() / 1000, m = F.fx, { cx, cy, R } = g;
      // la ruota dentata
      const G = R + 30, teeth = 96, rot = now * .02;
      ctx.beginPath();
      for (let k = 0; k <= teeth * 4; k++) { const a = rot + k * TAU / (teeth * 4), rr = (k % 4 === 1 || k % 4 === 2) ? G + 7 : G; ctx.lineTo(cx + rr * Math.cos(a), cy + rr * Math.sin(a)); }
      ctx.closePath();
      const rim = ctx.createRadialGradient(cx, cy, G - 26, cx, cy, G + 8);
      rim.addColorStop(0, 'rgba(184,137,58,0)'); rim.addColorStop(.6, 'rgba(184,137,58,.35)'); rim.addColorStop(1, 'rgba(226,194,122,.6)');
      ctx.fillStyle = rim; ctx.fill(); ctx.strokeStyle = 'rgba(110,78,26,.6)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.strokeStyle = INK2;
      for (let k = 0; k < 60; k++) {
        const a = ang(k / 60), long = k % 5 === 0; ctx.lineWidth = long ? 1.2 : .6;
        ctx.beginPath(); ctx.moveTo(cx + (R + 8) * Math.cos(a), cy + (R + 8) * Math.sin(a));
        ctx.lineTo(cx + (R + (long ? 20 : 14)) * Math.cos(a), cy + (R + (long ? 20 : 14)) * Math.sin(a)); ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(cx, cy, R + 8, 0, TAU); ctx.lineWidth = .8; ctx.stroke();
      ctx.fillStyle = RED; ctx.font = '20px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText('⚜', cx, cy - R - 40);
      // le fasce
      F.loops.forEach((l, i) => {
        const r = l.r;
        ctx.globalAlpha = l.on ? 1 : .35;
        ctx.strokeStyle = l.sel ? RED : INK2; ctx.lineWidth = l.sel ? 1.2 : .7;
        ctx.beginPath(); ctx.arc(cx, cy, r - 6, 0, TAU); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, r + 6, 0, TAU); ctx.stroke();
        const grid = Math.min(32, Math.max(1, ...l.events.map(e => e.grid || 1)));
        ctx.lineWidth = .7; ctx.strokeStyle = INK2;
        for (let s = 0; s < grid; s++) {
          const a = ang(s / grid);
          ctx.beginPath(); ctx.moveTo(cx + (r - 6) * Math.cos(a), cy + (r - 6) * Math.sin(a)); ctx.lineTo(cx + (r + 6) * Math.cos(a), cy + (r + 6) * Math.sin(a)); ctx.stroke();
        }
        ctx.font = 'italic 500 15px "Cormorant Garamond", Georgia, serif';
        const label = l.name + ' · ' + ROMAN(Math.round(l.seconds)), tw = ctx.measureText(label).width;
        const la = Math.PI * .75 + i * .045, lx = cx + r * Math.cos(la), ly = cy + r * Math.sin(la);
        ctx.fillStyle = 'rgba(239,229,207,.95)'; ctx.fillRect(lx - tw / 2 - 6, ly - 9, tw + 12, 18);
        ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, lx, ly);
        ctx.globalAlpha = 1;
      });
      // la rosa al centro
      const core = Math.max(26, g.minR * .5);
      star(ctx, cx, cy, core, 16, null, 'rgba(110,78,26,.5)');
      star(ctx, cx, cy, core * .8, 8, 'rgba(226,194,122,.55)', 'rgba(110,78,26,.7)');
      const sg = ctx.createRadialGradient(cx - 4, cy - 4, 0, cx, cy, core * .38);
      sg.addColorStop(0, '#FFF4D0'); sg.addColorStop(.6, 'rgba(232,180,80,.9)'); sg.addColorStop(1, '#9A6A20');
      ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(cx, cy, core * .38 * (1 + Math.min(.3, F.energy * .08)), 0, TAU); ctx.fill();
      ctx.strokeStyle = '#6E4E1A'; ctx.lineWidth = 1; ctx.stroke();
      // lancette
      F.loops.forEach(l => {
        if (!l.on) return;
        const a = ang(l.frac);
        ctx.strokeStyle = 'rgba(142,100,35,.75)'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(cx - 14 * Math.cos(a), cy - 14 * Math.sin(a)); ctx.lineTo(cx + (l.r - 14) * Math.cos(a), cy + (l.r - 14) * Math.sin(a)); ctx.stroke();
      });
      // note e pianeti
      F.loops.forEach((l, i) => {
        ctx.globalAlpha = l.on ? 1 : .35;
        l.events.forEach((e, ei) => {
          const a = ang(e.at), x = cx + l.r * Math.cos(a), y = cy + l.r * Math.sin(a);
          const h = l.hits.find(h => h.ei === ei), age = h ? h.age : 99, life = 1.5 + m.space * 4;
          if (age < life) {
            const echoes = m.comet > .08 ? 1 + Math.round(m.comet * 3) : 0;
            for (let k = 0; k <= echoes; k++) {
              const ag = age - k * .62; if (ag < 0 || ag > life) continue;
              const p = ag / life;
              ctx.beginPath(); ctx.arc(x, y, 8 + p * (22 + m.space * 40) * (k ? .65 : 1), 0, TAU);
              ctx.strokeStyle = `rgba(158,59,42,${(1 - p) * (k ? .3 : .6)})`; ctx.lineWidth = k ? .7 : 1.2; ctx.stroke();
            }
          }
          const lit = Math.max(0, 1 - age / 1.4);
          if (lit > 0) { ctx.shadowColor = 'rgba(255,190,60,.9)'; ctx.shadowBlur = 18 * lit; }
          star(ctx, x, y, 6 + lit * 5, e.kind === 'sample' ? 4 : 6, lit > 0 ? `rgba(226,170,60,${.5 + lit * .5})` : 'rgba(239,229,207,1)', INK);
          ctx.shadowBlur = 0;
          if (lit > 0) {
            ctx.globalAlpha = lit; ctx.font = 'italic 600 15px "Cormorant Garamond", Georgia, serif'; ctx.fillStyle = RED;
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(e.label, x + 24 * Math.cos(a), y + 24 * Math.sin(a)); ctx.globalAlpha = l.on ? 1 : .35;
          }
        });
        const a = ang(l.frac), px = cx + l.r * Math.cos(a), py = cy + l.r * Math.sin(a), pr = 11 + Math.min(60, l.seconds) / 6;
        const pg = ctx.createRadialGradient(px - pr * .35, py - pr * .35, 1, px, py, pr);
        pg.addColorStop(0, '#FFF3CC'); pg.addColorStop(.45, BRASS2); pg.addColorStop(1, '#8E6423');
        ctx.shadowColor = 'rgba(60,40,10,.35)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
        ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(px, py, pr, 0, TAU); ctx.fill();
        ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
        ctx.strokeStyle = l.sel ? RED : '#6E4E1A'; ctx.lineWidth = l.sel ? 2 : 1; ctx.stroke();
        ctx.fillStyle = INK; ctx.font = `${pr * 1.1}px "EB Garamond", Georgia, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(GLYPH[i % GLYPH.length], px, py + 1);
        ctx.globalAlpha = 1;
      });
      ctx.textBaseline = 'alphabetic';
    }
    return { tilt: 1, colors: ['#9E3B2A', '#3B5A8C', '#5B7A3A', '#8C5A2A', '#6B3A7A', '#2F6F6A', '#A3627A', '#6B5236'], glyphs: GLYPH, geometry, draw };
  })();

  /* ══ TACCUINO ══════════════════════════════════════════════════════ */
  const taccuino = (() => {
    const COL = [[52, 84, 150], [196, 132, 48], [104, 142, 108], [190, 92, 104], [120, 90, 160], [60, 140, 150], [170, 110, 60], [90, 110, 60]];
    let paint = null, pctx = null, pw = 0, ph = 0, lastFade = 0;
    const pending = [];
    function geometry(W, H, side) {
      const cx = side ? W / 2 + (side.left - side.right) / 2 : W / 2;
      const usable = side ? W - side.left - side.right - 40 : W - 80;
      const R = Math.max(80, Math.min(usable / 2, (H - 120) / 2));
      return { cx, cy: H / 2 + 20, R, minR: R * .3 };
    }
    function blot(x, y, col, size, a) {
      for (let L = 0; L < 6; L++) {
        const pts = 14, base = size * (.55 + Math.random() * .6), ox = (Math.random() - .5) * size * .5, oy = (Math.random() - .5) * size * .5;
        const rr = Array.from({ length: pts }, () => base * (.7 + Math.random() * .55));
        pctx.beginPath();
        for (let k = 0; k <= pts; k++) {
          const an = k / pts * TAU, r0 = rr[k % pts], X = x + ox + r0 * Math.cos(an), Y = y + oy + r0 * Math.sin(an);
          if (!k) pctx.moveTo(X, Y); else pctx.quadraticCurveTo(x + ox + r0 * 1.05 * Math.cos(an - .2), y + oy + r0 * 1.05 * Math.sin(an - .2), X, Y);
        }
        pctx.closePath(); pctx.fillStyle = rgba(col, a); pctx.fill();
      }
    }
    function clear() { if (pctx) pctx.clearRect(0, 0, pw, ph); }
    function draw(ctx, W, H, F, g) {
      if (W !== pw || H !== ph) { paint = document.createElement('canvas'); paint.width = pw = W; paint.height = ph = H; pctx = paint.getContext('2d'); }
      const now = performance.now() / 1000, m = F.fx, { cx, cy } = g;
      ctx.fillStyle = '#F5F2EA'; ctx.fillRect(0, 0, W, H);
      if (now - lastFade > .1) {
        pctx.globalCompositeOperation = 'destination-out';
        pctx.fillStyle = `rgba(0,0,0,${.012 * (1.25 - m.space)})`; pctx.fillRect(0, 0, W, H);
        pctx.globalCompositeOperation = 'source-over'; lastFade = now;
      }
      for (const f of F.fired) {
        const l = F.loops[f.li]; if (!l) continue;
        const a = ang(f.e.at), col = COL[f.li % COL.length];
        const size = (f.e.kind === 'sample' ? 26 : 20) + m.space * 16;
        blot(cx + l.r * Math.cos(a), cy + l.r * Math.sin(a), col, size, .035 + m.light * .03);
        const echoes = Math.round(m.comet * 4);
        for (let k = 1; k <= echoes; k++) pending.push({ at: now + k * .62, x: cx + l.r * Math.cos(ang(f.e.at + k * .62 / l.seconds)), y: cy + l.r * Math.sin(ang(f.e.at + k * .62 / l.seconds)), col, size: size * (1 - k * .18), a: (.035 + m.light * .03) * (1 - k * .2) });
      }
      for (let i = pending.length - 1; i >= 0; i--) if (pending[i].at <= now) { const p = pending[i]; blot(p.x, p.y, p.col, p.size, p.a); pending.splice(i, 1); }
      ctx.drawImage(paint, 0, 0, W, H);
      F.loops.forEach((l, i) => {
        const col = COL[i % COL.length];
        ctx.globalAlpha = l.on ? 1 : .35;
        ctx.strokeStyle = l.sel ? rgba(col, .7) : 'rgba(34,32,28,.14)'; ctx.lineWidth = l.sel ? 1.5 : 1;
        ctx.beginPath(); ctx.arc(cx, cy, l.r, 0, TAU); ctx.stroke();
        for (const e of l.events) {
          const a = ang(e.at); ctx.fillStyle = 'rgba(34,32,28,.35)';
          ctx.beginPath(); ctx.arc(cx + l.r * Math.cos(a), cy + l.r * Math.sin(a), 1.8, 0, TAU); ctx.fill();
        }
        const a = ang(l.frac);
        if (F.running && l.on) { ctx.strokeStyle = rgba(col, .6); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(cx, cy, l.r, a - Math.min(.35 + m.comet * .6, l.frac * TAU), a); ctx.stroke(); }
        ctx.fillStyle = '#22201C'; ctx.beginPath(); ctx.arc(cx + l.r * Math.cos(a), cy + l.r * Math.sin(a), 4, 0, TAU); ctx.fill();
        ctx.font = (l.sel ? '500 ' : '400 ') + '12px "Inter Tight", sans-serif'; ctx.fillStyle = '#6A655B'; ctx.textAlign = 'left';
        ctx.fillText(l.name, cx + l.r * Math.cos(a) + 9, cy + l.r * Math.sin(a) + 4);
        for (const h of l.hits) {
          if (h.age > 2.5) continue;
          const e = l.events[h.ei], ea = ang(e.at);
          ctx.globalAlpha = (1 - h.age / 2.5) * (l.on ? 1 : .35); ctx.font = '13px "IBM Plex Mono", monospace'; ctx.fillStyle = '#22201C'; ctx.textAlign = 'center';
          ctx.fillText(e.label, cx + (l.r + 24) * Math.cos(ea), cy + (l.r + 24) * Math.sin(ea) + 4);
        }
        ctx.globalAlpha = 1;
      });
      ctx.fillStyle = '#22201C'; ctx.beginPath(); ctx.arc(cx, cy, 2.5, 0, TAU); ctx.fill();
    }
    return { tilt: 1, colors: COL.map(c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('')), geometry, draw, clear };
  })();

  return { planetario, astrario, taccuino };
})();

/* ══ MINISKY — un piccolo planetario per le schede dei menu ═══════════ */
const MiniSky = (() => {
  const TAU = Math.PI * 2;
  const items = new Set();
  const hexA = (hex, a) => hex + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0');
  /** canvas; get() → { loops: [{ name, seconds, color, events }], time (s) o null, labels, kepler, nuovi } */
  function attach(canvas, get) { const it = { canvas, get, ctx: canvas.getContext('2d') }; items.add(it); return it; }
  function detachAll(root) { for (const it of items) if (!root || root.contains(it.canvas)) items.delete(it); }
  function frame() {
    for (const it of items) {
      const c = it.canvas;
      if (!c.isConnected) { items.delete(it); continue; }
      const r = c.getBoundingClientRect();
      if (!r.width || r.bottom < 0 || r.top > innerHeight) continue;
      const d = Math.min(2, devicePixelRatio || 1);
      if (c.width !== Math.round(r.width * d) || c.height !== Math.round(r.height * d)) { c.width = Math.round(r.width * d); c.height = Math.round(r.height * d); }
      const ctx = it.ctx; ctx.setTransform(d, 0, 0, d, 0, 0);
      const S = it.get(), W = r.width, H = r.height, T = S.tilt || .55, loops = S.loops, n = loops.length;
      ctx.clearRect(0, 0, W, H);
      const cx = W / 2, cy = H / 2 + (S.labels ? 6 : 0);
      const R = Math.min(W / 2 - 14, (H / 2 - 12) / T), minR = R * (n > 3 ? .28 : .42);
      const Tmax = Math.max(1, ...loops.map(l => l.seconds));
      const t = S.time == null ? performance.now() / 1000 : S.time;
      const sg = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * .22);
      sg.addColorStop(0, 'rgba(255,236,190,.9)'); sg.addColorStop(.25, 'rgba(241,201,107,.5)'); sg.addColorStop(1, 'rgba(241,201,107,0)');
      ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(cx, cy, R * .22, 0, TAU); ctx.fill();
      loops.forEach((l, i) => {
        const rad = S.kepler ? R * Math.pow(l.seconds / Tmax, 2 / 3) : (n > 1 ? R - i * (R - minR) / (n - 1) : R * .75);
        const fresh = (S.nuovi || []).includes(i);
        const pulse = fresh ? .5 + .5 * Math.sin(performance.now() / 300) : 0;
        ctx.beginPath(); ctx.ellipse(cx, cy, rad, rad * T, 0, 0, TAU);
        ctx.strokeStyle = hexA(l.color, .35 + pulse * .4); ctx.lineWidth = fresh ? 1.6 : 1; ctx.stroke();
        const frac = ((t % l.seconds) + l.seconds) % l.seconds / l.seconds;
        for (const e of l.events || []) {
          const a = -Math.PI / 2 + e.at * TAU, x = cx + rad * Math.cos(a), y = cy + rad * Math.sin(a) * T;
          let age = (frac - e.at) * l.seconds; if (age < 0) age += l.seconds;
          const lit = S.time == null ? 0 : Math.max(0, 1 - age / 1.1);
          if (S.time != null && age < 2.2) { ctx.beginPath(); ctx.ellipse(x, y, 3 + age * 9, (3 + age * 9) * Math.max(T, .6), 0, 0, TAU); ctx.strokeStyle = hexA(l.color, (1 - age / 2.2) * .6); ctx.stroke(); }
          ctx.fillStyle = lit > 0 ? '#ffffff' : hexA(l.color, .85);
          if (e.kind === 'sample') { ctx.save(); ctx.translate(x, y); ctx.rotate(.785); const s = 2 + lit * 2; ctx.fillRect(-s, -s, 2 * s, 2 * s); ctx.restore(); }
          else { ctx.beginPath(); ctx.arc(x, y, 2 + lit * 2.5, 0, TAU); ctx.fill(); }
        }
        const a = -Math.PI / 2 + frac * TAU, px = cx + rad * Math.cos(a), py = cy + rad * Math.sin(a) * T;
        for (let k = 12; k > 0; k--) { const b = a - .5 * k / 12; ctx.fillStyle = hexA(l.color, (1 - k / 12) * .45); ctx.beginPath(); ctx.arc(cx + rad * Math.cos(b), cy + rad * Math.sin(b) * T, 1.8 * (1 - k / 12) + .4, 0, TAU); ctx.fill(); }
        const g = ctx.createRadialGradient(px - 1.5, py - 1.5, .5, px, py, 5);
        g.addColorStop(0, '#fff'); g.addColorStop(.4, l.color); g.addColorStop(1, '#0a0d1a');
        ctx.shadowColor = l.color; ctx.shadowBlur = 12; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, 4.5, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
        if (S.labels) {
          ctx.font = '500 11px Outfit, sans-serif'; ctx.fillStyle = 'rgba(242,245,251,.8)';
          const txt = l.name + (fresh ? '  ✦' : ''), tw = ctx.measureText(txt).width, right = px + 8 + tw < W - 4;
          ctx.textAlign = right ? 'left' : 'right'; ctx.fillText(txt, right ? px + 8 : px - 8, py + 4);
        }
      });
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return { attach, detachAll };
})();
