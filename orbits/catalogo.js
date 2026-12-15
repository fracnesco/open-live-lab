/* ════════════════════════════════════════════════════════════════════════
   ORBITE · CATALOGO — i pianeti e i sistemi (solo dati)

   Un pianeta è un loop: { id, name, axis, trad, seconds, code, desc, oll }.
   Il codice descrive UN giro: la durata la decide `seconds`, non uno
   .slow() nel codice. Solo suoni di Open Live Lab: i campioni di samples/
   (tabla, east, jazz, hh, cp, sax, crow, space, bd…) e gli strumenti di
   js/instruments.js (epiano, organ, bell, guitar) più i sintetizzatori.

   `oll` dice da quale materiale di Open Live Lab viene (tutorial, esempio).

   Ogni codice qui dentro va provato nel motore vero prima di pubblicare:
   nella console della pagina, __orbite.compile(codice) lo valuta e dice
   se funziona. Se aggiungi un pianeta, ascoltalo anche dalla Libreria.

   ════════════════════════════════════════════════════════════════════════ */

const AXES = {
  armonia:    { name: 'Armonia',         color: '#62C0FF', desc: 'Note che stanno bene insieme: intervalli, scale, bordoni.' },
  ritmo:      { name: 'Ritmo',           color: '#FF8FC8', desc: 'Colpi distribuiti sul cerchio: cicli, tala, campane.' },
  sfasamento: { name: 'Sfasamento',      color: '#A99BFF', desc: 'Loop di durate diverse che si inseguono e si ritrovano.' },
  timbro:     { name: 'Timbro e spazio', color: '#7FE0A8', desc: 'Il colore del suono e il luogo in cui risuona.' },
};

const TRADS = {
  grecia:   'Grecia antica',
  medioevo: 'Europa medievale',
  keplero:  'Keplero, 1619',
  india:    'India',
  giava:    'Giava e Bali',
  africa:   'Africa occidentale',
  arabo:    'Mondo arabo',
  cuba:     'Cuba',
  oggi:     'Novecento e oggi',
  cielo:    'Il cielo vero',
};

const PIANETI = [
  /* ── armonia ───────────────────────────────────────────────────────── */
  { id: 'monocordo', name: 'Il monocordo', axis: 'armonia', trad: 'grecia', seconds: 12,
    code: 'freq("220 ~ 440 ~ 330 ~ 293.3 ~")\n  .s("triangle").release(1.5).gain(.7)',
    desc: 'La corda di Pitagora: intera, a metà (ottava, 2:1), a due terzi (quinta, 3:2), a tre quarti (quarta, 4:3).' },
  { id: 'quinta', name: 'Una quinta pura', axis: 'armonia', trad: 'grecia', seconds: 16,
    code: 'note("c3 ~ ~ g3 ~ ~")\n  .s("organ").attack(.8).release(3).gain(.5)',
    desc: 'Due note il cui rapporto di frequenze è 3:2. Per Pitagora la consonanza più bella dopo l\'ottava.' },
  { id: 'terra', name: 'Il canto della Terra', axis: 'armonia', trad: 'keplero', seconds: 13,
    code: 'note("g4 ~ ab4 ~ g4 ~ ~ ~")\n  .s("epiano").gain(.6)',
    desc: 'Keplero diede a ogni pianeta una melodia. La Terra sale e scende di un semitono, mi fa mi: «miseria e fame», scrisse.' },
  { id: 'venere', name: 'Il canto di Venere', axis: 'armonia', trad: 'keplero', seconds: 8,
    code: 'note("e5 ~ ~ e5 ~ ~")\n  .s("bell").gain(.35)',
    desc: 'L\'orbita di Venere è quasi un cerchio perfetto: per Keplero canta quasi sempre la stessa nota.' },
  { id: 'bordone', name: 'Bordone di re', axis: 'armonia', trad: 'india', seconds: 16,
    code: 's("sax:9").speed(0.25)\n  .lpf(800).gain(.6)',
    desc: 'Una nota grave che non cambia mai e tiene insieme tutto il resto, come il tanpura indiano o la cornamusa.',
    oll: 'Tutorial «Ambient con il sax», passo «Il bordone»' },
  { id: 'tanpura', name: 'Tanpura', axis: 'armonia', trad: 'india', seconds: 6,
    code: 'note("g2 c3 c3 c2")\n  .s("guitar").gain(.6)',
    desc: 'Le quattro corde del tanpura, pizzicate sempre nello stesso ordine: pa, sa, sa, e il sa grave.' },
  { id: 'sax-penta', name: 'Pentatonica del sax', axis: 'armonia', trad: 'oggi', seconds: 20,
    code: 'n("0|5|9|10|18 ~ 0|5|9|10|18 ~").s("sax")\n  .speed("1|0.5|-0.5").pan(rand).gain(.6)',
    desc: 'Note di sassofono scelte a caso fra le cinque della pentatonica di la minore: qualunque ordine esca, suona bene.',
    oll: 'Tutorial «Ambient con il sax», passo «Note a caso, ma intonate»' },
  { id: 'slendro', name: 'Slendro', axis: 'armonia', trad: 'giava', seconds: 18,
    code: 'freq("293 337 ~ 387 445 ~ 511 ~")\n  .s("bell").gain(.35)',
    desc: 'La scala del gamelan giavanese: l\'ottava divisa in cinque passi quasi uguali, che un pianoforte non sa suonare. Qui in versione regolare, cinque passi identici.' },
  { id: 'organum', name: 'Organum', axis: 'armonia', trad: 'medioevo', seconds: 24,
    code: 'note("[d3,a3] [e3,b3] [f3,c4] [e3,b3]")\n  .s("organ").attack(.6).release(2).gain(.4)',
    desc: 'A Notre-Dame, intorno al 1200, le voci cantano una melodia raddoppiata una quinta sopra.' },

  /* ── ritmo ─────────────────────────────────────────────────────────── */
  { id: 'tresillo', name: 'Tresillo', axis: 'ritmo', trad: 'cuba', seconds: 4,
    code: 's("bd(3,8)")',
    desc: 'Tre colpi distribuiti nel modo più uniforme possibile in otto passi. Due numeri, e un ritmo che si ritrova in mezzo mondo.',
    oll: 'Esempio «Ritmi euclidei»' },
  { id: 'campana', name: 'La campana ewe', axis: 'ritmo', trad: 'africa', seconds: 6,
    code: 's("jazz:1 ~ jazz:1 ~ jazz:1 jazz:1 ~ jazz:1 ~ jazz:1 ~ jazz:1")\n  .gain(.6)',
    desc: 'Il ritmo di campana dell\'Africa occidentale, dei popoli ewe di Ghana e Togo: sette colpi su dodici. Tutti gli altri strumenti si orientano su di lei.' },
  { id: 'teentaal', name: 'Teentaal', axis: 'ritmo', trad: 'india', seconds: 16,
    code: 's("tabla:0 tabla:1 tabla:1 tabla:0 tabla:0 tabla:1 tabla:1 tabla:0 tabla:0 east:0 east:0 east:0 east:0 tabla:1 tabla:1 tabla:0")\n  .gain(.8)',
    desc: 'Il tala di sedici battiti, in quattro gruppi da quattro. Il primo battito, il «sam», è il punto in cui tutto ritorna; il nono, più leggero, è il «khali», il vuoto.' },
  { id: 'rupak', name: 'Rupak', axis: 'ritmo', trad: 'india', seconds: 7,
    code: 's("east:0 east:0 east:0 tabla:0 tabla:1 tabla:0 tabla:1")\n  .gain(.8)',
    desc: 'Un tala di sette battiti, tre più due più due. È l\'unico che comincia con il battito leggero, il vuoto.' },
  { id: 'maqsum', name: 'Maqsum', axis: 'ritmo', trad: 'arabo', seconds: 4,
    code: 's("tabla:2 east:0 ~ east:0 tabla:2 ~ east:0 ~")\n  .gain(.8)',
    desc: 'Un ciclo ritmico arabo: dum è il colpo grave al centro del tamburo, tek quello secco sul bordo. Nel Duecento Safi al-Din disegnava cicli come questo su un cerchio.' },
  { id: 'gong', name: 'Gong ageng', axis: 'ritmo', trad: 'giava', seconds: 32,
    code: 's("hh:1").speed(0.25)\n  .lpf(700).gain(.9)',
    desc: 'Il gong più grande del gamelan: suona una volta sola per ciclo, e chiude il cerchio.' },
  { id: 'kenong', name: 'Kenong', axis: 'ritmo', trad: 'giava', seconds: 8,
    code: 'note("g3").s("bell").gain(.45)',
    desc: 'Divide il ciclo del gong in quattro parti: gira quattro volte più veloce.' },
  { id: 'kethuk', name: 'Kethuk', axis: 'ritmo', trad: 'giava', seconds: 4,
    code: 's("~ east:0").gain(.6)',
    desc: 'Il gong più piccolo: un tocco secco a metà di ogni giro, otto volte per ogni gong.' },
  { id: 'giri', name: 'Tre giri che non si incontrano', axis: 'ritmo', trad: 'oggi', seconds: 8,
    code: 'stack(\n  n("{0 ~ ~ 8 ~}%16").s("xbreak1"),\n  n("{~ ~ 2 ~ ~ ~ 10}%16").s("dnb1"),\n  n("{3 6 9}%16").s("xbreak1").gain(.5)\n)',
    desc: 'Tre voci che girano su 5, 7 e 3 passi dentro lo stesso giro: tornano allineate solo dopo 105 passi.',
    oll: 'Esempio IDM «Tre giri che non si incontrano»' },

  /* ── sfasamento ────────────────────────────────────────────────────── */
  { id: 'battimani', name: 'Battimani', axis: 'sfasamento', trad: 'oggi', seconds: 12,
    code: 's("cp cp cp ~ cp cp ~ cp ~ cp cp ~")\n  .gain(.7)',
    desc: 'Il ritmo di Clapping Music di Steve Reich (1972). Due copie con durate un poco diverse si allontanano e si ritrovano.' },
  { id: 'canone', name: 'Canone a tre voci', axis: 'sfasamento', trad: 'medioevo', seconds: 16,
    code: 'n("[0 2 4 2] [3 1 -1 ~] [4 5 7 5] [4 2 0 ~]")\n  .off(0.25, x => x.add(n(-7)))\n  .off(0.5, x => x.add(n(-14)))\n  .scale("C5:minor").s("triangle").release(.4).gain(.5)',
    desc: 'Una melodia che insegue sé stessa, come «Sumer is icumen in», il canone inglese del Duecento.',
    oll: 'Tutorial «Contrappunto», passo «Il canone»' },
  { id: 'martino', name: 'Fra Martino', axis: 'sfasamento', trad: 'medioevo', seconds: 24,
    code: 'note("[c4 d4 e4 c4]!2 [e4 f4 g4@2]!2 [[g4 a4] [g4 f4] e4 c4]!2 [c4 g3 c4@2]!2")\n  .off(0.25, x => x.transpose(12))\n  .s("triangle").gain(.5)',
    desc: 'Il canone che tutti conoscono: la seconda voce canta le stesse note, due battute dopo, un\'ottava sopra.',
    oll: 'Esempio «Fra Martino (canone)»' },
  { id: 'io', name: 'Io', axis: 'sfasamento', trad: 'cielo', seconds: 7,
    code: 'note("c5").s("bell").gain(.35)',
    desc: 'La luna di Giove più vicina. Fa due giri mentre Europa ne fa uno, quattro mentre Ganimede ne fa uno.' },
  { id: 'europa', name: 'Europa', axis: 'sfasamento', trad: 'cielo', seconds: 14,
    code: 'note("g4").s("bell").gain(.35)',
    desc: 'La seconda luna della risonanza 1:2:4 di Giove.' },
  { id: 'ganimede', name: 'Ganimede', axis: 'sfasamento', trad: 'cielo', seconds: 28,
    code: 'note("c4").s("bell").gain(.45)',
    desc: 'La luna più grande del sistema solare chiude la risonanza 1:2:4.' },
  { id: 'nettuno', name: 'Nettuno', axis: 'sfasamento', trad: 'cielo', seconds: 20,
    code: 'note("d3 ~ a3 ~").s("epiano").gain(.5)',
    desc: 'Nettuno fa tre giri mentre Plutone ne fa due: per questo non si scontrano mai, anche se le loro orbite si incrociano.' },
  { id: 'plutone', name: 'Plutone', axis: 'sfasamento', trad: 'cielo', seconds: 30,
    code: 'note("a4 ~ ~ e5").s("bell").gain(.3)',
    desc: 'La risonanza 3:2 con Nettuno lo tiene al sicuro da miliardi di anni.' },

  /* ── timbro e spazio ───────────────────────────────────────────────── */
  { id: 'tabla-catt', name: 'Tabla in cattedrale', axis: 'timbro', trad: 'india', seconds: 9,
    code: 's("tabla:2").speed(rand.range(-0.5, 0.5))\n  .gain(.8)',
    desc: 'Un colpo di tabla rallentato, a volte al contrario. Con Spazio al massimo diventa una cattedrale.',
    oll: 'Tutorial «Ambient soundscape», passo «Un pitch a caso»' },
  { id: 'crash', name: 'Il piatto lontano', axis: 'timbro', trad: 'oggi', seconds: 15,
    code: 's("hh:1").speed(rand.range(-0.5, 0.5))\n  .lpf(2000).gain(.5)',
    desc: 'Un piatto rallentato e scurito: diventa un respiro.',
    oll: 'Tutorial «Ambient soundscape», passo «Un secondo strato»' },
  { id: 'corvo', name: 'Il corvo', axis: 'timbro', trad: 'oggi', seconds: 29,
    code: 's("~ ~ crow ~ ~")\n  .speed(.8).gain(.4)',
    desc: 'Un verso lontano che torna ogni tanto, mai nello stesso punto rispetto agli altri.' },
  { id: 'spazio', name: 'Spazio', axis: 'timbro', trad: 'oggi', seconds: 13,
    code: 's("space:1 ~ ~ ~ east:2 ~")\n  .gain(.5)',
    desc: 'Suoni elettronici e un colpo di legno giapponese: il quarto pianeta del cielo di partenza.' },
];

const P = (id, more) => ({ ...PIANETI.find(p => p.id === id), ...(more || {}) });

/* il cielo di partenza: lo stesso esempio di sempre */
const PARTENZA = [
  { name: 'piano',   seconds: 17, code: 'note("f4 ~ ~ ab4 ~ ~ c5 ~")\n  .s("epiano").gain(.7)' },
  { name: 'voce',    seconds: 20, code: 'note("~ c4 ~ ~ eb4 ~ f3 ~")\n  .s("triangle").attack(1.5).release(3).lpf(900).gain(.5)' },
  { name: 'campana', seconds: 23, code: 'note("ab5 ~ ~ ~ db5 ~ ~ ~ ~")\n  .s("bell").gain(.4)' },
  { name: 'spazio',  seconds: 13, code: 's("space:1 ~ ~ ~ east:2 ~")\n  .gain(.5)' },
];

const SISTEMI = [
  { id: 'partenza', name: 'Il cielo di partenza', axis: 'sfasamento', trad: 'oggi',
    desc: 'L\'esempio che si apre la prima volta: quattro loop di 17, 20, 23 e 13 secondi, ispirati a Music for Airports di Brian Eno.',
    loops: PARTENZA },
  { id: 'giove', name: 'Le lune di Giove', axis: 'sfasamento', trad: 'cielo',
    desc: 'Io, Europa e Ganimede girano a velocità in rapporto 1:2:4. Si ritrovano allineate ogni 28 secondi.',
    loops: [P('io'), P('europa'), P('ganimede')] },
  { id: 'venere-terra', name: 'Venere e Terra', axis: 'sfasamento', trad: 'keplero',
    desc: 'Mentre la Terra fa 8 giri, Venere ne fa quasi esattamente 13. Il disegno che tracciano insieme nel cielo è una stella a cinque punte.',
    loops: [P('venere'), P('terra')] },
  { id: 'nettuno-plutone', name: 'Nettuno e Plutone', axis: 'sfasamento', trad: 'cielo',
    desc: 'Tre giri di Nettuno per due di Plutone: una risonanza 3:2 che si ripete ogni minuto.',
    loops: [P('nettuno'), P('plutone')] },
  { id: 'gamelan', name: 'Gamelan notturno', axis: 'ritmo', trad: 'giava',
    desc: 'Cicli dentro cicli: il gong, il kenong quattro volte più veloce, il kethuk otto volte, e una melodia slendro.',
    loops: [P('gong'), P('slendro', { seconds: 16 }), P('kenong'), P('kethuk')] },
  { id: 'tala', name: 'Tala e bordone', axis: 'ritmo', trad: 'india',
    desc: 'Il teentaal sopra il tanpura, con la pentatonica del sax che vaga libera.',
    loops: [P('teentaal'), P('tanpura'), P('sax-penta')] },
  { id: 'notre-dame', name: 'Notre-Dame, 1200', axis: 'armonia', trad: 'medioevo',
    desc: 'Bordone, organum e una campana: tre orbite lente sotto le volte di una cattedrale.',
    loops: [P('bordone'), P('organum'), P('venere', { name: 'campana', seconds: 23 })], fx: { space: .9 } },
  { id: 'reich', name: 'Battimani che si sfasano', axis: 'sfasamento', trad: 'oggi',
    desc: 'Lo stesso ritmo su due orbite di 12 e 13 secondi: si allontanano e si ritrovano ogni 156 secondi.',
    loops: [P('battimani'), P('battimani', { name: 'battimani 2', seconds: 13 })], fx: { space: .3 } },
  { id: 'ambient-sax', name: 'Ambient con il sax', axis: 'timbro', trad: 'oggi', oll: 'Tutorial «Ambient con il sax»',
    desc: 'Il tutorial di Open Live Lab portato nel cielo: la pentatonica del sax, il bordone e un piatto lontano.',
    loops: [P('sax-penta'), P('bordone'), P('crash')], fx: { space: .9 } },
];

/* La vetrina: ciò che la Libreria e i dadi mostrano oggi. Pochi esempi,
   curati; il resto del catalogo resta qui per i percorsi e per dopo. */
const VETRINA = {
  pianeti: ['quinta', 'venere', 'bordone', 'sax-penta', 'tresillo', 'campana', 'gong', 'battimani', 'martino', 'tabla-catt'],
  sistemi: ['partenza', 'ambient-sax'],
};
