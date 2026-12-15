/* ════════════════════════════════════════════════════════════════════════
   ORBITE · AUDIO — l'unico punto in cui Orbite tocca il motore del suono

   Orbite non usa js/engines.js (che porta con sé Hydra, la console e i
   pannelli dell'app completa): parla con Strudel attraverso queste poche
   funzioni, e solo queste.

     OrbitsAudio.ready            Promise<boolean>: il motore è partito?
     OrbitsAudio.pattern(code)    valuta il codice IN SILENZIO → Pattern
     OrbitsAudio.play(loops, fx)  suona (o aggiorna ciò che suona)
       loops: [{ pattern, seconds, start }]  start = il secondo in cui il
              loop comincia il suo primo giro (così un'anteprima parte
              dall'inizio anche se il cielo gira già da un pezzo)
       fx:    { space, light, comet } da 0 a 1 — l'atmosfera di tutto il cielo
     OrbitsAudio.stop()           ferma e riporta il tempo a zero
     OrbitsAudio.now()            secondi dall'avvio, o null se è fermo

   Il tempo: lo scheduler gira a 1 ciclo al secondo, quindi «cicli» e
   «secondi» sono la stessa cosa e un loop lungo 17 secondi è semplicemente
   il suo pattern rallentato 17 volte.

   Gli strumenti (guitar, epiano, organ, bell) sono quelli comuni di
   js/instruments.js; i campioni quelli comuni di samples/.
   ════════════════════════════════════════════════════════════════════════ */

const OrbitsAudio = (() => {

  /* La pagina sta in orbits/: i campioni sono un livello più su. Sempre
     relativo alla pagina, mai con «/» iniziale (l'app vive in /livelab/). */
  const SAMPLES_URL = new URL('../samples/strudel.json', document.baseURI).href;
  const EVAL_TIMEOUT = 4000;
  /* Lunghezza della coda del riverbero, in secondi: fissa, perché cambiarla
     fa ricalcolare la risposta della stanza e si sente uno scatto. */
  const ROOM_SIZE = 8;

  let repl = null;
  let error = null;
  let samplesLoaded = false;

  const ready = (async () => {
    try {
      let prebaked;
      const baked = new Promise(res => { prebaked = res; });
      repl = await strudel.initStrudel({
        prebake: async () => {
          try { Instruments.register(); }
          catch (e) { console.warn('[orbite] strumenti non registrati:', e); }
          try {
            // stessa accortezza di js/engines.js: base assoluta, con lo slash
            const map = await (await fetch(SAMPLES_URL)).json();
            map._base = new URL('.', SAMPLES_URL).href;
            await strudel.samples(map);
            samplesLoaded = true;
          } catch (e) {
            console.warn('[orbite] campioni non caricati:', e);
          }
          prebaked();
        },
      });
      await baked;
      repl.setCps(1);
      return true;
    } catch (e) {
      error = (e && e.message) ? e.message : String(e);
      console.error('[orbite] Strudel non è partito:', e);
      return false;
    }
  })();

  const restoreClock = () => {
    try { strudel.setTime(() => repl.scheduler.now()); } catch (_) {}
  };

  /** Il pattern scritto in `code`, senza suonarlo. Lancia un errore se il
      codice non funziona. Una repl nuova e muta a ogni giro, come fa lo
      spartito dell'app (js/scoreview.js): quella che suona non si tocca. */
  async function pattern(code) {
    if (!(await ready)) throw new Error('il motore del suono non è partito: ricarica la pagina');
    // il tempo è di Orbite (1 ciclo = 1 secondo): un setcps nel loop lo romperebbe
    const clean = String(code).replace(/^\s*setcp[sm]\s*\(.*\)\s*;?\s*$/gmi, '');
    if (!clean.trim()) throw new Error('il loop è vuoto');
    let evalError = null;
    const silent = strudel.repl({
      defaultOutput: () => {},
      getTime: () => 0,
      transpiler: strudel.transpiler,
      onEvalError: e => { evalError = e; },
    });
    const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('il codice ci mette troppo')), EVAL_TIMEOUT));
    let pat;
    try { pat = await Promise.race([silent.evaluate(clean, false, false), timeout]); }
    finally { restoreClock(); }
    if (evalError) throw evalError;
    if (!pat || typeof pat.queryArc !== 'function') throw new Error('il codice non descrive un suono');
    return pat;
  }

  /** Suona i loop tutti insieme. Se sta già suonando cambia ciò che suona
      senza fermare il tempo. L'atmosfera vale per tutto ciò che suona:
        Spazio → quanto riverbero (la stanza ha sempre la stessa grandezza)
        Luce   → un tetto al filtro passa-basso: non cancella i filtri dei
                 singoli loop, li chiude solo di più quando serve
        Cometa → un'eco che si ripete e si spegne piano */
  async function play(loops, fx = {}) {
    if (!(await ready)) return false;
    // il browser dà voce alla pagina solo dopo un clic: lo aspettiamo, ma
    // non all'infinito
    try { await Promise.race([strudel.initAudioOnFirstClick(), new Promise(r => setTimeout(r, 1500))]); } catch (_) {}
    if (!loops.length) { stop(); return true; }
    let all = strudel.stack(...loops.map(l => {
      const p = l.pattern.slow(l.seconds);
      return l.start ? p.late(l.start) : p;
    }));
    const light = fx.light == null ? 1 : fx.light;
    if (light < 0.98) {
      const top = 180 * Math.pow(2, light * 6.7);          // da 180 Hz a ~19 kHz
      all = all.withValue(v => (v && typeof v === 'object')
        ? { ...v, cutoff: Math.min(v.cutoff == null ? 20000 : Number(v.cutoff) || 20000, top) } : v);
    }
    if (fx.space > 0) all = all.room(fx.space).roomsize(ROOM_SIZE);
    if (fx.comet > 0.02) all = all.delay(Math.min(0.7, fx.comet * 0.65)).delaytime(0.62).delayfeedback(Math.min(0.75, fx.comet * 0.72));
    await repl.setPattern(all, true);
    return true;
  }

  function stop() {
    try { repl && repl.stop(); } catch (_) {}
  }

  function now() {
    try {
      const sch = repl && repl.scheduler;
      return sch && sch.started ? Number(sch.now()) : null;
    } catch (_) { return null; }
  }

  return {
    ready, pattern, play, stop, now,
    get error() { return error; },
    get samplesLoaded() { return samplesLoaded; },
  };
})();
