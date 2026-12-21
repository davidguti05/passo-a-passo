/* Passo a Passo - App logic (Fase 1)
 * No external APIs. Progress stored locally.
 */
(function () {
  'use strict';

  // ---------- Utilities ----------
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
  const uid = () => 'id_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const todayKey = () => {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const escapeHtml = (s) => String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const normalize = (s) => String(s || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[’'`]/g, "'")
    .replace(/[^a-z0-9'\s]/g, ' ')
    .replace(/\s+/g, ' ').trim();

  // ---------- Storage ----------
  const STORE_KEY = 'passoapasso_v1';
  const defaultState = () => ({
    version: 1,
    createdAt: new Date().toISOString(),
    activeProfileId: null,
    settings: { fontSize: 'medium', audioEnabled: true, speechEnabled: true, weeklyGoalHours: 4 },
    couple: { minutesThisWeek: 0, weekKey: getWeekKey(), sessions: [] },
    profiles: []
  });

  function getWeekKey() {
    const d = new Date();
    const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dayNum = date.getUTCDay() || 7;
    date.setUTCDate(date.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((date - yearStart) / 86400000) + 1) / 7);
    return date.getUTCFullYear() + '-W' + String(weekNo).padStart(2, '0');
  }

  function loadState() {
    try {
      if (typeof localStorage === 'undefined') return defaultState();
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return migrateState(parsed);
    } catch (e) {
      console.warn('No se pudo cargar el estado, se crea uno nuevo.', e);
      return defaultState();
    }
  }

  function migrateState(s) {
    const base = defaultState();
    const state = { ...base, ...s, settings: { ...base.settings, ...(s.settings || {}) }, couple: { ...base.couple, ...(s.couple || {}) } };
    state.profiles = Array.isArray(s.profiles) ? s.profiles.map(migrateProfile) : [];
    // Reset weekly couple minutes if week changed
    const wk = getWeekKey();
    if (state.couple.weekKey !== wk) {
      state.couple.weekKey = wk;
      state.couple.minutesThisWeek = 0;
    }
    return state;
  }

  function migrateProfile(p) {
    return {
      id: p.id || uid(),
      name: p.name || 'Perfil',
      level: p.level || 'A1',
      color: p.color || 'a',
      createdAt: p.createdAt || new Date().toISOString(),
      streak: p.streak || 0,
      lastStudyDate: p.lastStudyDate || null,
      minutesTotal: p.minutesTotal || 0,
      minutesThisWeek: p.minutesThisWeek || 0,
      weekKey: p.weekKey || getWeekKey(),
      unitProgress: p.unitProgress || {}, // unitId: { completed: bool, score: 0-100, stepsDone: n, totalSteps: n, completedAt }
      srs: p.srs || {}, // cardId: { due, interval, ease, reps, lapses, lastGrade }
      reviewsDone: p.reviewsDone || 0
    };
  }

  let state = loadState();
  function storageAvailable() {
    try {
      var k = '__pp_test__';
      localStorage.setItem(k, '1');
      localStorage.removeItem(k);
      return true;
    } catch (e) {
      return false;
    }
  }
  var _storageOk = storageAvailable();

  function saveState() {
    if (!_storageOk) return;
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
    catch (e) { console.warn('No se pudo guardar.', e); }
  }

  function ensureProfiles() {
    if (state.profiles.length === 0) return false;
    // ensure week keys
    const wk = getWeekKey();
    state.profiles.forEach(p => {
      if (p.weekKey !== wk) { p.weekKey = wk; p.minutesThisWeek = 0; }
    });
    if (!state.activeProfileId || !state.profiles.find(p => p.id === state.activeProfileId)) {
      state.activeProfileId = state.profiles[0].id;
    }
    return true;
  }
  function activeProfile() { return state.profiles.find(p => p.id === state.activeProfileId) || state.profiles[0]; }
  function otherProfile() { return state.profiles.find(p => p.id !== state.activeProfileId) || null; }
  // ---------- Curriculum data (Fase 1: A1 U0-U2) ----------
  const LEVELS = {
    A1: {
      name: 'A1 — Acceso',
      title: 'Sopravvivere e connettersi',
      desc: 'Sobrevivir en interacciones cotidianas simples, presentarte y empezar a hablar italiano en rutinas reales.',
      hours: '60–90 h para consolidar A1 (estimación orientativa).'
    },
    A2: {
      name: 'A2 — Plataforma',
      title: 'Vivere il quotidiano',
      desc: 'Manejar tareas rutinarias, narrar experiencias simples y describir tu entorno y necesidades.',
      hours: '180–200 h acumuladas desde cero (estimación orientativa).'
    },
    B1: {
      name: 'B1 — Umbral',
      title: 'Cavarsela davvero',
      desc: 'Desenvolverte con independencia en situaciones familiares, opinar y resolver imprevistos.',
      hours: '350–400 h acumuladas (estimación orientativa).'
    },
    B2: {
      name: 'B2 — Avanzado',
      title: 'Vivere in italiano',
      desc: 'Interactuar con fluidez, argumentar y manejar la vida real en Italia con matices.',
      hours: '500–650 h acumuladas (estimación orientativa). No se alcanza solo con una app.'
    }
  };

  const UNITS = [
    // A1
    {
      id: 'a1-u0', level: 'A1', num: 'U0', title: 'Arrivo',
      desc: 'Sonidos, saludos y frases para sobrevivir desde el primer día.',
      goal: 'Saludar, pedir que repitan y usar frases de cortesía básicas.',
      grammar: 'Pronunciación básica, fórmulas fijas',
      vocab: 'Saludos, cortesía, números 0–10',
      time: '20–25 min',
      available: true,
      exercises: [] // filled below
    },
    {
      id: 'a1-u1', level: 'A1', num: 'U1', title: 'Io e tu',
      desc: 'Presentarte, decir tu nombre, de dónde eres y preguntar lo básico.',
      goal: 'Presentarte y conocer a alguien con frases simples.',
      grammar: 'Essere, chiamarsi, pronombres, preguntas básicas',
      vocab: 'Nombre, país, idiomas, profesión',
      time: '25–30 min',
      available: true,
      exercises: []
    },
    {
      id: 'a1-u2', level: 'A1', num: 'U2', title: 'La nostra giornata',
      desc: 'Rutina, horas y acciones para coordinar el día en italiano.',
      goal: 'Contar tu rutina y preguntar la hora o qué hace el otro.',
      grammar: 'Presente regular (-are), andare/fare, hora',
      vocab: 'Rutina, horas, días, acciones diarias',
      time: '25–30 min',
      available: true,
      exercises: []
    },
    // A1 locked placeholders
    { id:'a1-u3', level:'A1', num:'U3', title:'Casa dolce casa', desc:'Casa, objetos y dónde están las cosas.', goal:'Describir tu casa y ubicar objetos.', grammar:"C'è/ci sono, artículos, género", vocab:'Habitaciones, muebles, objetos', time:'25–30 min', available:true, exercises:[] },
    { id:'a1-u4', level:'A1', num:'U4', title:'A tavola', desc:'Comer, comprar y pedir con cortesía.', goal:'Pedir en un bar y hacer una lista de compras.', grammar:'Vorrei, mi piace, cantidades', vocab:'Comida, bebidas, compras', time:'25–30 min', available:true, exercises:[] },
    { id:'a1-u5', level:'A1', num:'U5', title:'Famiglia e persone', desc:'Familia y descripciones simples.', goal:'Describir personas y hablar de familia.', grammar:'Posesivos, acuerdo adjetivo', vocab:'Familia, aspecto, carácter', time:'25–30 min', available:true, exercises:[] },
    { id:'a1-u6', level:'A1', num:'U6', title:'In città', desc:'Lugares, transporte e indicaciones.', goal:'Pedir y dar indicaciones básicas.', grammar:'Preposiciones de lugar, imperativo básico', vocab:'Ciudad, transporte, direcciones', time:'25–30 min', available:true, exercises:[] },
    { id:'a1-u7', level:'A1', num:'U7', title:'Tempo libero', desc:'Gustos, planes y clima.', goal:'Proponer un plan y decir qué te gusta.', grammar:'Mi piace + infinitivo, sapere/potere (intro)', vocab:'Hobbies, clima, fin de semana', time:'25–30 min', available:true, exercises:[] },
    { id:'a1-u8', level:'A1', num:'U8', title:'Cierre A1', desc:'Repaso integrado y simulacro del nivel.', goal:'Comprobar lo aprendido en A1.', grammar:'Repaso', vocab:'Repaso', time:'35–45 min', available:true, exercises:[] },
    // A2 placeholders
    { id:'a2-u1', level:'A2', num:'U1', title:'Ieri e oggi', desc:'Qué hiciste ayer.', goal:'Contar acciones recientes.', grammar:'Passato prossimo con avere', vocab:'Actividades pasadas', time:'30 min', available:true, exercises:[] },
    { id:'a2-u2', level:'A2', num:'U2', title:'Ricordi e storie', desc:'Recuerdos y experiencias.', goal:'Narrar un recuerdo simple.', grammar:'Passato prossimo con essere', vocab:'Viajes, eventos', time:'30 min', available:true, exercises:[] },
    { id:'a2-u3', level:'A2', num:'U3', title:'Spesa e cucina', desc:'Comprar y cocinar.', goal:'Hacer compras y seguir una receta simple.', grammar:'Cantidades, preposiciones articuladas', vocab:'Comida, medidas', time:'30 min', available:true, exercises:[] },
    { id:'a2-u4', level:'A2', num:'U4', title:'Salute e corpo', desc:'Salud y bienestar.', goal:'Explicar un malestar básico.', grammar:'Modales dovere/potere', vocab:'Síntomas, farmacia', time:'30 min', available:true, exercises:[] },
    { id:'a2-u5', level:'A2', num:'U5', title:'In viaggio', desc:'Viajes y reservas.', goal:'Reservar y resolver problemas de viaje.', grammar:'Futuro, condizionale de cortesía', vocab:'Hotel, estación, reservas', time:'30 min', available:true, exercises:[] },
    { id:'a2-u6', level:'A2', num:'U6', title:'Casa e servizi', desc:'Casa, servicios y recados.', goal:'Llamar al casero o a un técnico.', grammar:'Pronombres directos, ci', vocab:'Reparaciones, mudanza', time:'30 min', available:true, exercises:[] },
    { id:'a2-u7', level:'A2', num:'U7', title:'Lavoro e studio', desc:'Trabajo, metas y mensajes.', goal:'Hablar de tu trabajo y objetivos.', grammar:'Mi piacerebbe, da/per, registro', vocab:'Trabajo, metas, mensajes', time:'30 min', available:true, exercises:[] },
    { id:'a2-u8', level:'A2', num:'U8', title:'Cierre A2', desc:'Repaso + preparación para B1.', goal:'Manejar situaciones cotidianas más reales.', grammar:'Repaso', vocab:'Repaso', time:'40–50 min', available:true, exercises:[] },
    { id:'a2-u9', level:'A2', num:'U9', title:'Cierre A2', desc:'Repaso integrado y simulacro.', goal:'Comprobar lo aprendido en A2.', grammar:'Repaso', vocab:'Repaso', time:'40 min', available:false, exercises:[] },
    // B1/B2 placeholders (summary)
    { id:'b1-u1', level:'B1', num:'U1', title:'Opinioni e preferenze', desc:'Opiniones y preferencias personales.', goal:'Dar y justificar opiniones simples.', grammar:'Secondo me, penso che, accordo/disaccordo', vocab:'Opiniones, preferencias', time:'35 min', available:true, exercises:[] },
    { id:'b1-u2', level:'B1', num:'U2', title:'Raccontare', desc:'Historias y anécdotas.', goal:'Contar una historia corta con secuencia.', grammar:'Imperfetto + passato prossimo', vocab:'Relatos, emociones', time:'35 min', available:true, exercises:[] },
    { id:'b1-u3', level:'B1', num:'U3', title:'Obiettivi e progetti', desc:'Planes de estudio y de vida.', goal:'Hablar de metas futuras con detalle.', grammar:'Futuro, condizionale, intenzioni', vocab:'Metas, estudio, mudanza', time:'35 min', available:true, exercises:[] },
    { id:'b1-u4', level:'B1', num:'U4', title:'Lavoro e futuro', desc:'Trabajo y metas.', goal:'Hablar de planes profesionales.', grammar:'Condizionale, ipotesi', vocab:'Trabajo, metas', time:'35 min', available:true, exercises:[] },
    { id:'b1-u5', level:'B1', num:'U5', title:'Notizie e media', desc:'Noticias y medios.', goal:'Resumir y opinar sobre una noticia.', grammar:'Discurso referido básico', vocab:'Noticias, medios', time:'35 min', available:true, exercises:[] },
    { id:'b1-u6', level:'B1', num:'U6', title:'Noi due', desc:'Relaciones y emociones.', goal:'Resolver un malentendido con respeto.', grammar:'Sentirsi, scusarsi, subjuntivo útil', vocab:'Emociones, acuerdos', time:'35 min', available:true, exercises:[] },
    { id:'b1-u7', level:'B1', num:'U7', title:'Consigli e ipotesi', desc:'Consejos e hipótesis.', goal:'Pedir y dar consejos.', grammar:'Condizionale, se + imperfetto', vocab:'Consejos, problemas', time:'35 min', available:true, exercises:[] },
    { id:'b1-u8', level:'B1', num:'U8', title:'Imprevisti in viaggio', desc:'Imprevistos y reclamaciones.', goal:'Resolver un problema real.', grammar:'Trapassato (intro), reclami', vocab:'Reclamaciones, viajes', time:'35 min', available:true, exercises:[] },
    { id:'b1-u9', level:'B1', num:'U9', title:'Italia quotidiana', desc:'Cultura y hábitos.', goal:'Comparar costumbres.', grammar:'Si impersonal, relativos', vocab:'Cultura, hábitos', time:'35 min', available:false, exercises:[] },
    { id:'b1-u10', level:'B1', num:'U10', title:'Cierre B1', desc:'Repaso integrado y simulacro.', goal:'Comprobar lo aprendido en B1.', grammar:'Repaso', vocab:'Repaso', time:'45 min', available:false, exercises:[] },
    { id:'b2-u1', level:'B2', num:'U1', title:'Argomentare', desc:'Opinar con estructura.', goal:'Defender una postura.', grammar:'Conectores de argumentación', vocab:'Opinión, debate', time:'40 min', available:false, exercises:[] },
    { id:'b2-u2', level:'B2', num:'U2', title:'Dubbi e desideri', desc:'Matizar opiniones.', goal:'Expresar duda y deseo.', grammar:'Congiuntivo presente/passato', vocab:'Matices, deseos', time:'40 min', available:false, exercises:[] },
    { id:'b2-u3', level:'B2', num:'U3', title:'Racconti complessi', desc:'Narrar con matices.', goal:'Contar hechos con antecedentes.', grammar:'Tiempos pasados combinados', vocab:'Narración', time:'40 min', available:false, exercises:[] },
    { id:'b2-u4', level:'B2', num:'U4', title:'Lavoro reale', desc:'Trabajo y reuniones.', goal:'Negociar y escribir formalmente.', grammar:'Registro formal', vocab:'Trabajo, reuniones', time:'40 min', available:false, exercises:[] },
    { id:'b2-u5', level:'B2', num:'U5', title:'Burocrazia italiana', desc:'Trámites de mudanza.', goal:'Gestionar trámites reales.', grammar:'Si passivante/impersonal', vocab:'Trámites, vivienda', time:'40 min', available:false, exercises:[] },
    { id:'b2-u6', level:'B2', num:'U6', title:'Temi attuali', desc:'Actualidad y sociedad.', goal:'Comentar y argumentar.', grammar:'Cautela y opinión', vocab:'Actualidad', time:'40 min', available:false, exercises:[] },
    { id:'b2-u7', level:'B2', num:'U7', title:'Italiano vivo', desc:'Registro y naturalidad.', goal:'Adaptar el registro.', grammar:'Coloquial vs formal', vocab:'Expresiones comunes', time:'40 min', available:false, exercises:[] },
    { id:'b2-u8', level:'B2', num:'U8', title:'Se fosse…', desc:'Hipótesis y arrepentimientos.', goal:'Hablar de hipótesis.', grammar:'Periodo hipotético', vocab:'Hipótesis', time:'40 min', available:false, exercises:[] },
    { id:'b2-u9', level:'B2', num:'U9', title:'Testi complessi', desc:'Leer y resumir.', goal:'Comprender y sintetizar textos.', grammar:'Estrategias de lectura', vocab:'Conectores avanzados', time:'40 min', available:false, exercises:[] },
    { id:'b2-u10', level:'B2', num:'U10', title:'Cierre B2', desc:'Integración y simulacro.', goal:'Medir preparación dentro de la app.', grammar:'Repaso', vocab:'Repaso', time:'50 min', available:false, exercises:[] }
  ];
  // ---------- Exercises (A1 U0-U2) ----------
  // Types: listen_choice, choice, order, fill, speak, dialogue, roleplay, match
  // Each exercise: {id,type,prompt,...}
  const EXERCISES = {
    'a1-u0': [
      { id:'u0-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige el saludo.', tts:'Ciao!', options:['Hola / Chao (informal)', 'Buenos días (formal)', 'Buenas noches'], answer:0, explain:'“Ciao” es informal y sirve para saludar y también para despedirse. Con desconocidos o en situaciones formales se usa más “Buongiorno” o “Buonasera”.' },
      { id:'u0-2', type:'choice', kicker:'Significado', prompt:'¿Qué significa “Buongiorno”?', options:['Buenas noches', 'Buenos días / Buen día', 'Hasta luego'], answer:1, explain:'“Buongiorno” se usa de día en contextos formales o amables. “Buona notte” se usa al despedirse para ir a dormir.' },
      { id:'u0-3', type:'match', kicker:'Empareja', prompt:'Une el italiano con el español.', pairs:[
        {it:'Per favore', es:'Por favor'},
        {it:'Grazie', es:'Gracias'},
        {it:'Scusa', es:'Perdón / Disculpa'},
        {it:'Sì', es:'Sí'}
      ], explain:'Cortesía básica: “Per favore” (por favor), “Grazie” (gracias), “Scusa” (disculpa, informal). “Sì” lleva acento en italiano.' },
      { id:'u0-4', type:'listen_choice', kicker:'Escucha', prompt:'Escucha la frase. ¿Qué pide la persona?', tts:'Puoi ripetere, per favore?', options:['Que hable más rápido', 'Que repita, por favor', 'Que escriba su nombre'], answer:1, explain:'“Puoi ripetere, per favore?” = ¿Puedes repetir, por favor? Es una frase de supervivencia muy útil cuando estás aprendiendo.' },
      { id:'u0-5', type:'order', kicker:'Ordena', prompt:'Ordena la frase: “No entiendo”.', words:['capisco','Non'], answer:['Non','capisco'], explain:'En italiano la negación va con “non” antes del verbo: “Non capisco” (No entiendo). Parecido al español, pero es una sola palabra: “non”.' },
      { id:'u0-6', type:'choice', kicker:'Frase útil', prompt:'Estás en Italia y alguien habla muy rápido. ¿Qué dices?', options:['Più piano, per favore.', 'Buona notte!', 'Mi chiamo piano.'], answer:0, explain:'“Più piano, per favore” = Más despacio, por favor. “Piano” aquí significa despacio; cuidado: también puede significar “piso/plano” según contexto.' },
      { id:'u0-7', type:'speak', kicker:'Pronuncia', prompt:'Di este saludo en voz alta.', target:'Buongiorno, piacere!', translation:'Buenos días, ¡mucho gusto!', explain:'“Piacere” se usa al conocer a alguien. La “ce” suena como “che” en español. Si el reconocimiento de voz no está disponible, usa el botón de escuchar y repite.' },
      { id:'u0-8', type:'dialogue', kicker:'Mini diálogo', prompt:'Lee y escucha el diálogo.', lines:[
        {side:'left', speaker:'Luca', it:'Ciao! Io sono Luca.', es:'¡Hola! Yo soy Luca.'},
        {side:'right', speaker:'Tu', it:'Ciao! Piacere.', es:'¡Hola! Mucho gusto.'},
        {side:'left', speaker:'Luca', it:'Come stai?', es:'¿Cómo estás?'},
        {side:'right', speaker:'Tu', it:'Bene, grazie. E tu?', es:'Bien, gracias. ¿Y tú?'}
      ], explain:'“Come stai?” es informal (tú). “E tu?” devuelve la pregunta. En formal usarías “Come sta? E Lei?”.' },
      { id:'u0-9', type:'choice', kicker:'Cultura útil', prompt:'En un bar italiano por la mañana, ¿qué es natural decir al entrar?', options:['Buona notte', 'Buongiorno', 'A domani'], answer:1, explain:'“Buongiorno” es el saludo de día. “Buona notte” se reserva para despedirse tarde/noche antes de dormir. “A domani” = hasta mañana.' },
      { id:'u0-10', type:'roleplay', kicker:'Pareja', prompt:'Práctica rápida en pareja', scene:'Están llegando a Italia. Practiquen este mini intercambio.',
        turns:[
          { who:'A', say:'Ciao! Buongiorno!', hint:'Saluda.' },
          { who:'B', say:'Ciao! Piacere.', hint:'Responde y di “mucho gusto”.' },
          { who:'A', say:'Puoi ripetere, per favore?', hint:'Pide que repita.' },
          { who:'B', say:'Sì! Piacere. Come stai?', hint:'Repite y pregunta cómo está.' }
        ],
        explain:'Objetivo: usar frases de supervivencia sin preocuparte por la perfección. Si se traban, está bien mirar la frase modelo.' }
    ],

    'a1-u1': [
      { id:'u1-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha. ¿Cómo se llama la persona?', tts:'Ciao, mi chiamo Sofia.', options:['Su nombre es Sofia', 'Su nombre es Silvia', 'Vive en Sofia'], answer:0, explain:'“Mi chiamo…” significa “Me llamo…”. Literalmente es “me llamo a mí mismo/a”, por eso usa “mi”.' },
      { id:'u1-2', type:'choice', kicker:'Gramática', prompt:'Completa la idea: “Io ___ Marco.”', options:['sono', 'sei', 'è'], answer:0, explain:'Verbo “essere” (ser/estar): io sono, tu sei, lui/lei è. “Io sono Marco” = Yo soy Marco.' },
      { id:'u1-3', type:'order', kicker:'Ordena', prompt:'Ordena la pregunta: “¿Cómo te llamas?”', words:['chiami?','ti','Come'], answer:['Come','ti','chiami?'], explain:'“Come ti chiami?” es la forma informal. En español decimos “cómo te llamas”; en italiano el orden es muy parecido.' },
      { id:'u1-4', type:'match', kicker:'Empareja', prompt:'Une pronombre y forma de “essere”.', pairs:[
        {it:'io', es:'sono'},
        {it:'tu', es:'sei'},
        {it:'lui / lei', es:'è'},
        {it:'noi', es:'siamo'}
      ], explain:'“Essere” es irregular, como “ser” en español. Vale la pena memorizarlo desde el inicio porque aparece en todas partes.' },
      { id:'u1-5', type:'fill', kicker:'Completa', prompt:'Completa: “Io ___ di Madrid.” (soy de Madrid)', answer:['sono'], hint:'Verbo essere, primera persona.', explain:'Para decir de dónde eres: “Sono di…” + ciudad. Para país también se usa “Sono di…” o “Vengo da…” según el caso; por ahora usa “Sono di + ciudad / Sono + nacionalidad”.' },
      { id:'u1-6', type:'choice', kicker:'Comprensión', prompt:'Lee: “Lei è Anna, è di Roma e parla spagnolo.” ¿Qué es verdad?', options:['Anna es de Roma y habla español.', 'Anna vive en España y habla italiano.', 'Anna es de Roma y habla francés.'], answer:0, explain:'“È di Roma” = es de Roma. “Parla spagnolo” = habla español. “Parlare” es un verbo regular en -are.' },
      { id:'u1-7', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige la respuesta correcta.', tts:'Di dove sei?', options:['Sono di Colombia.', 'Mi chiamo Ana.', 'Ho venti anni.'], answer:0, explain:'“Di dove sei?” pregunta por el origen. “Sono di Colombia” responde a eso. Las otras respuestas sirven para nombre y edad.' },
      { id:'u1-8', type:'speak', kicker:'Habla', prompt:'Preséntate en voz alta.', target:'Mi chiamo ____ e sono di ____.', translation:'Me llamo ____ y soy de ____.', explain:'Sustituye los espacios por tu nombre y ciudad. Lo importante es practicar la estructura completa.', open:true },
      { id:'u1-9', type:'choice', kicker:'Falso amigo / nota', prompt:'¿Cómo se dice “apellido” en italiano?', options:['Cognome', 'Nome', 'Soprannome'], answer:0, explain:'“Cognome” = apellido. “Nome” = nombre. Cuidado: “cognome” se parece a “cónyuge/nombre conocido” para hispanohablantes, pero no significa eso.' },
      { id:'u1-10', type:'roleplay', kicker:'Pareja', prompt:'Role-play: conocerse', scene:'Imaginen que conocen a un vecino en Italia. Hagan el diálogo y luego cambien de papel.',
        turns:[
          { who:'A', say:'Ciao! Mi chiamo ____. E tu?', hint:'Di tu nombre y pregunta.' },
          { who:'B', say:'Mi chiamo ____. Piacere! Di dove sei?', hint:'Responde y pregunta de dónde es.' },
          { who:'A', say:'Sono di ____. E tu?', hint:'Di tu origen.' },
          { who:'B', say:'Sono di ____. Parlo spagnolo e un po\' di italiano.', hint:'Di tu origen y los idiomas.' }
        ],
        explain:'Meta real: poder hacer esta presentación sin leer. Si la hacen dos veces cambiando roles, mejor.' }
    ],

    'a1-u2': [
      { id:'u2-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha. ¿Qué hora es?', tts:'Sono le otto.', options:['Son las ocho.', 'Son las tres.', 'Es la una.'], answer:0, explain:'Para la mayoría de horas se usa “Sono le…” (Son las…). Para la una: “È l’una”.' },
      { id:'u2-2', type:'match', kicker:'Empareja', prompt:'Une la acción con su significado.', pairs:[
        {it:'mi sveglio', es:'me despierto'},
        {it:'faccio colazione', es:'desayuno'},
        {it:'lavoro', es:'trabajo'},
        {it:'vado a casa', es:'voy a casa'}
      ], explain:'Rutina básica. “Faccio colazione” usa “fare” (hacer): en italiano “haces” el desayuno, no “tomas” (aunque también se puede decir de otras formas).' },
      { id:'u2-3', type:'choice', kicker:'Gramática', prompt:'“Noi ___ a casa alle sei.” (Vamos a casa a las seis)', options:['andiamo', 'andate', 'vanno'], answer:0, explain:'Verbo “andare” (ir): io vado, tu vai, lui/lei va, noi andiamo, voi andate, loro vanno. Es irregular.' },
      { id:'u2-4', type:'order', kicker:'Ordena', prompt:'Ordena la frase: “Me levanto a las siete”.', words:['alle','sveglio','Mi','sette.'], answer:['Mi','sveglio','alle','sette.'], explain:'“Mi sveglio” = me despierto/levanto. Los verbos reflexivos llevan “mi/ti/si…” antes del verbo en presente.' },
      { id:'u2-5', type:'fill', kicker:'Completa', prompt:'Completa: “La mattina io ___ colazione.” (Por la mañana desayuno)', answer:['faccio'], hint:'Verbo fare, primera persona.', explain:'“Fare colazione” = desayunar. “Faccio” es irregular (yo). Como en español “hago”, también irregular.' },
      { id:'u2-6', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige qué hace.', tts:'La sera guardo un film e poi dormo.', options:['Por la noche mira una película y luego duerme.', 'Por la mañana trabaja y luego come.', 'Por la tarde estudia y luego sale.'], answer:0, explain:'“La sera” = por la noche/tarde-noche. “Guardo un film” = miro una película. “Poi” = luego/después.' },
      { id:'u2-7', type:'choice', kicker:'Pregunta útil', prompt:'Quieres preguntar “¿Qué haces hoy?”. ¿Cuál es correcta?', options:['Che cosa fai oggi?', 'Che cosa oggi fai tu?', 'Che fai cosa oggi?'], answer:0, explain:'“Che cosa fai oggi?” / “Cosa fai oggi?” son formas naturales. En italiano la pregunta puede ir sin cambiar tanto el orden, pero el “che cosa” va al inicio.' },
      { id:'u2-8', type:'speak', kicker:'Habla', prompt:'Di esta frase en voz alta.', target:'Oggi lavoro e poi studio italiano.', translation:'Hoy trabajo y luego estudio italiano.', explain:'Buena frase para usar en la vida real. Nota: “studio” (estudio) y “lavoro” (trabajo) son regulares en -are/-o.' },
      { id:'u2-9', type:'dialogue', kicker:'Mini diálogo', prompt:'Lee el diálogo entre pareja.', lines:[
        {side:'left', speaker:'A', it:'Che cosa fai oggi?', es:'¿Qué haces hoy?'},
        {side:'right', speaker:'B', it:'Oggi lavoro fino alle cinque. E tu?', es:'Hoy trabajo hasta las cinco. ¿Y tú?'},
        {side:'left', speaker:'A', it:'Io studio italiano e poi faccio la spesa.', es:'Yo estudio italiano y luego hago la compra.'},
        {side:'right', speaker:'B', it:'Perfetto! A che ora ceniamo?', es:'¡Perfecto! ¿A qué hora cenamos?'}
      ], explain:'“Fino alle cinque” = hasta las cinco. “Fare la spesa” = hacer la compra. “Ceniamo” = cenamos (presente usado para plan cercano).' },
      { id:'u2-10', type:'roleplay', kicker:'Pareja', prompt:'Misión en pareja: coordinar el día', scene:'Usen italiano para coordinar un día real o imaginario. Después cámbienlo por su rutina real.',
        turns:[
          { who:'A', say:'Buongiorno! A che ora ti svegli oggi?', hint:'Pregunta a qué hora se despierta.' },
          { who:'B', say:'Mi sveglio alle ____. E tu?', hint:'Responde con tu hora.' },
          { who:'A', say:'Io mi sveglio alle ____. Che cosa fai oggi?', hint:'Responde y pregunta qué hace hoy.' },
          { who:'B', say:'Oggi ____. E tu?', hint:'Cuenta una actividad real de hoy.' }
        ],
        explain:'Esta es una misión útil para la vida real: intenten hacer una versión de este diálogo por WhatsApp o en casa durante la semana.' }
    ],

    'a1-u3': [
      { id:'u3-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige qué hay en la casa.', tts:"In cucina c'è un tavolo.", options:['En la cocina hay una mesa.', 'En la cocina hay una silla.', 'En la cocina hay una cama.'], answer:0, explain:"\"C'è\" = hay (una cosa). \"Tavolo\" = mesa. En italiano el singular usa \"c'è\" y el plural \"ci sono\"." },
      { id:'u3-2', type:'choice', kicker:'Gramática', prompt:'Completa la idea: "In camera ___ due sedie."', options:["c'è", 'ci sono', 'sono'], answer:1, explain:"\"Ci sono\" = hay (plural). \"C'è\" = hay (singular). En español \"hay\" no cambia; en italiano sí." },
      { id:'u3-3', type:'match', kicker:'Empareja', prompt:'Une la palabra con su significado.', pairs:[
        {it:'la cucina', es:'la cocina'},
        {it:'il bagno', es:'el baño'},
        {it:'la camera da letto', es:'el dormitorio'},
        {it:'il soggiorno', es:'la sala / el salón'}
      ], explain:'Vocabulario de la casa. "Camera da letto" significa literalmente "habitación para dormir".' },
      { id:'u3-4', type:'choice', kicker:'Artículos', prompt:'¿Cuál es correcto? "___ finestra" (la ventana)', options:['Il', 'La', 'Lo'], answer:1, explain:'"Finestra" es femenino singular: la finestra. Los artículos italianos se usan mucho; conviene aprender cada palabra con su artículo.' },
      { id:'u3-5', type:'order', kicker:'Ordena', prompt:'Ordena la frase: "Hay un libro sobre la mesa".', words:['un','c\'è','tavolo.','libro','sul'], answer:["c'è",'un','libro','sul','tavolo.'], explain:'"Sul" = su + il (sobre el). Las preposiciones articuladas unen preposición + artículo: su + il = sul.' },
      { id:'u3-6', type:'fill', kicker:'Completa', prompt:'Completa: "___ letto è grande." (La cama es grande)', answer:['Il','il'], hint:'Artículo masculino singular.', explain:'"Letto" (cama) es masculino en italiano, aunque en español "cama" es femenino. El género no siempre coincide.' },
      { id:'u3-7', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige la respuesta correcta.', tts:"Dov'è il bagno?", options:['Il bagno è a destra.', 'Il bagno è grande.', 'Il bagno è nuovo.'], answer:0, explain:"\"Dov'è...?\" = ¿Dónde está...? Responde con una ubicación: \"è a destra\" (está a la derecha)." },
      { id:'u3-8', type:'choice', kicker:'Este / ese', prompt:'Quieres señalar algo cercano: "___ sedia è comoda" (esta silla es cómoda).', options:['Questa', 'Quella', 'Questo'], answer:0, explain:'"Questo/questa" = este/esta (cerca). "Quello/quella" = ese/aquel (lejos). Concuerda en género y número.' },
      { id:'u3-9', type:'dialogue', kicker:'Mini diálogo', prompt:'Lee el diálogo en un piso nuevo.', lines:[
        {side:'left', speaker:'A', it:"Com'è la casa nuova?", es:'¿Cómo es la casa nueva?'},
        {side:'right', speaker:'B', it:"È piccola, ma luminosa. C'è un balcone.", es:'Es pequeña, pero luminosa. Hay un balcón.'},
        {side:'left', speaker:'A', it:'E ci sono due camere da letto?', es:'¿Y hay dos dormitorios?'},
        {side:'right', speaker:'B', it:'Sì, e il bagno è grande.', es:'Sí, y el baño es grande.'}
      ], explain:"\"Com'è...?\" = ¿Cómo es...? Para describir: piccolo/grande, luminoso/buio, nuovo/vecchio." },
      { id:'u3-10', type:'roleplay', kicker:'Pareja', prompt:'Describan su casa', scene:'Uno describe una habitación real o imaginaria. El otro hace preguntas. Luego cambien.',
        turns:[
          { who:'A', say:"Nella mia casa c'è una cucina e un soggiorno.", hint:'Describe qué hay.' },
          { who:'B', say:"Dov'è il divano?", hint:'Pregunta dónde está algo.' },
          { who:'A', say:'Il divano è in soggiorno. E ci sono due sedie.', hint:'Responde y añade otro detalle.' },
          { who:'B', say:'La casa è bella!', hint:'Reacciona.' }
        ],
        explain:'Misión real: en casa, nombren 5 objetos en italiano ("la sedia, il tavolo, il letto...").' }
    ],

    'a1-u4': [
      { id:'u4-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige qué quiere la persona.', tts:'Vorrei un caffè, per favore.', options:['Quiere un café, por favor.', 'Quiere un té, por favor.', 'Quiere la cuenta, por favor.'], answer:0, explain:'"Vorrei..." = Quisiera... (forma cortés). Muy útil para pedir en bares y restaurantes.' },
      { id:'u4-2', type:'match', kicker:'Empareja', prompt:'Une la comida con su significado.', pairs:[
        {it:'il pane', es:'el pan'},
        {it:'il formaggio', es:'el queso'},
        {it:"l'acqua", es:'el agua'},
        {it:'la frutta', es:'la fruta'}
      ], explain:'Vocabulario básico de comida. "Acqua" es femenino; lleva apóstrofo en "l\'acqua".' },
      { id:'u4-3', type:'choice', kicker:'Gramática', prompt:'"Mi ___ la pizza." (Me gusta la pizza)', options:['piace', 'piacciono', 'piaci'], answer:0, explain:'"Mi piace" + singular. "Mi piacciono" + plural. El verbo concuerda con la cosa que gusta, como en español.' },
      { id:'u4-4', type:'fill', kicker:'Completa', prompt:'Completa: "Mi ___ gli spaghetti." (Me gustan los espaguetis)', answer:['piacciono'], hint:'Plural: ¿piace o piacciono?', explain:'"Gli spaghetti" es plural, por eso "piacciono". Igual que "me gustan" en español.' },
      { id:'u4-5', type:'order', kicker:'Ordena', prompt:'Ordena la frase: "Quisiera un agua, por favor".', words:["acqua,","un'",'Vorrei','favore.','per'], answer:['Vorrei',"un'","acqua,",'per','favore.'], explain:'En el bar: "Vorrei..." es práctico y cortés. También oirás "Per me..." o "Prendo...".' },
      { id:'u4-6', type:'choice', kicker:'En el bar', prompt:'El camarero dice "Prego?". ¿Qué significa aquí?', options:['De nada', '¿Qué le pongo? / Dígame', 'Lo siento'], answer:1, explain:'"Prego" tiene varios usos: "de nada", "adelante", y en tiendas/bares "¿Dígame?". El contexto importa.' },
      { id:'u4-7', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige el total.', tts:'Sono cinque euro e cinquanta.', options:['5,50 €', '15,50 €', '50 €'], answer:0, explain:'Números útiles: cinque (5), cinquanta (50). "Euro" suele mantenerse igual en habla cotidiana.' },
      { id:'u4-8', type:'dialogue', kicker:'Mini diálogo', prompt:'En un bar italiano.', lines:[
        {side:'left', speaker:'Barista', it:'Buongiorno! Prego?', es:'¡Buenos días! ¿Qué le pongo?'},
        {side:'right', speaker:'Tu', it:'Vorrei un cappuccino e un cornetto, per favore.', es:'Quisiera un capuchino y un cruasán, por favor.'},
        {side:'left', speaker:'Barista', it:'Va bene. Sono quattro euro.', es:'Está bien. Son cuatro euros.'},
        {side:'right', speaker:'Tu', it:'Ecco a Lei. Grazie!', es:'Aquí tiene. ¡Gracias!'}
      ], explain:'"Cornetto" es común para cruasán en muchas zonas de Italia (en otras, "brioche"). "Ecco a Lei" es cortés al entregar algo.' },
      { id:'u4-9', type:'speak', kicker:'Habla', prompt:'Pide en un bar.', target:'Vorrei un caffè, per favore.', translation:'Quisiera un café, por favor.', explain:'Practica esta frase hasta que salga automática. Te servirá de verdad en Italia.' },
      { id:'u4-10', type:'roleplay', kicker:'Pareja', prompt:'Role-play: en el bar', scene:'Uno es el/la barista y el otro el cliente. Luego cambien.',
        turns:[
          { who:'A (barista)', say:'Buongiorno! Prego?', hint:'Recibe al cliente.' },
          { who:'B (cliente)', say:'Vorrei ____, per favore.', hint:'Pide algo.' },
          { who:'A (barista)', say:'Va bene. Altro?', hint:'Pregunta si quiere algo más.' },
          { who:'B (cliente)', say:"No, basta così. Quanto costa?", hint:'Di que es todo y pregunta el precio.' }
        ],
        explain:"\"Altro?\" = ¿Algo más? \"Basta così\" = Así está bien. \"Quanto costa?\" = ¿Cuánto cuesta?" }
    ],

    'a1-u5': [
      { id:'u5-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige a quién describe.', tts:'Mia sorella si chiama Lucia.', options:['Mi hermana se llama Lucia.', 'Mi madre se llama Lucia.', 'Mi amiga se llama Lucia.'], answer:0, explain:'"Sorella" = hermana. "Fratello" = hermano. "Mia" es posesivo femenino singular.' },
      { id:'u5-2', type:'match', kicker:'Empareja', prompt:'Une el familiar con su significado.', pairs:[
        {it:'il padre', es:'el padre'},
        {it:'la madre', es:'la madre'},
        {it:'il figlio', es:'el hijo'},
        {it:'la nonna', es:'la abuela'}
      ], explain:'Familia básica. Nota: "genitori" significa "padres" (padre y madre), no "parientes" en general.' },
      { id:'u5-3', type:'choice', kicker:'Gramática', prompt:'Completa: "___ fratello è alto." (Mi hermano es alto)', options:['Mio', 'Mia', 'Mie'], answer:0, explain:'Los posesivos concuerdan con la cosa poseída: mio (masc. sing.), mia (fem. sing.), miei/mie (plural).' },
      { id:'u5-4', type:'choice', kicker:'Matiz útil', prompt:'¿Cuál es la forma más segura para A1 al hablar de familia?', options:['La mia mamma è simpatica.', 'Mia mamma è simpatica.'], answer:0, explain:'En italiano estándar, con posesivos y familiares suele aparecer el artículo ("la mia mamma"). Hay excepciones, pero en A1 esta regla te evita errores.' },
      { id:'u5-5', type:'fill', kicker:'Completa', prompt:'Completa: "I ___ genitori sono in Italia." (Mis padres están en Italia)', answer:['miei'], hint:'Masculino plural.', explain:'"Genitori" es masculino plural, por eso "i miei".' },
      { id:'u5-6', type:'order', kicker:'Ordena', prompt:'Ordena: "Mi hermano tiene 25 años".', words:['ha','fratello','Mio','anni.','venticinque'], answer:['Mio','fratello','ha','venticinque','anni.'], explain:'La edad va con "avere": "Ha 25 anni" (tiene 25 años). Como en español, no uses "è 25 anni".' },
      { id:'u5-7', type:'choice', kicker:'Descripción', prompt:'"Lui è simpatico e alto." ¿Qué describe?', options:['Carácter y aspecto', 'Edad y trabajo', 'Lugar y hora'], answer:0, explain:'"Simpatico" = carácter; "alto" = aspecto físico. Los adjetivos concuerdan: simpatico/simpatica, alto/alta.' },
      { id:'u5-8', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige la frase correcta.', tts:'Mio marito è spagnolo e parla italiano.', options:['Mi esposo es español y habla italiano.', 'Mi hermano es español y habla italiano.', 'Mi esposo es italiano y habla español.'], answer:0, explain:'"Marito" = esposo/marido. "Moglie" = esposa. "Parla" = habla.' },
      { id:'u5-9', type:'dialogue', kicker:'Mini diálogo', prompt:'Hablando de la familia.', lines:[
        {side:'left', speaker:'A', it:'Hai fratelli o sorelle?', es:'¿Tienes hermanos o hermanas?'},
        {side:'right', speaker:'B', it:'Sì, ho una sorella. Si chiama Marta.', es:'Sí, tengo una hermana. Se llama Marta.'},
        {side:'left', speaker:'A', it:"Com'è?", es:'¿Cómo es?'},
        {side:'right', speaker:'B', it:'È simpatica e molto paziente.', es:'Es simpática y muy paciente.'}
      ], explain:"\"Com'è?\" pide una descripción general. Para describir: \"È + adjetivo\"." },
      { id:'u5-10', type:'roleplay', kicker:'Pareja', prompt:'Describan a alguien conocido', scene:'Cada uno describe a un familiar o amigo. El otro escucha y hace una pregunta.',
        turns:[
          { who:'A', say:'Mio/Mia ____ si chiama ____.', hint:'Elige una persona y di su nombre.' },
          { who:'B', say:"Com'è?", hint:'Pregunta cómo es.' },
          { who:'A', say:'È ____ e ____. Ha ____ anni.', hint:'Describe con dos adjetivos y la edad.' },
          { who:'B', say:"Che bello! Anche mio/mia ____ è ____.", hint:'Comenta y comparte.' }
        ],
        explain:'Usar personas reales hace que el vocabulario se recuerde mejor. Intenten hacerlo sin mirar notas la segunda vez.' }
    ],

    'a1-u6': [
      { id:'u6-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige a dónde quiere ir.', tts:"Scusi, dov'è la stazione?", options:['A la estación.', 'Al supermercado.', 'Al hotel.'], answer:0, explain:"\"Scusi\" es formal (disculpe). \"Dov'è la stazione?\" = ¿Dónde está la estación?" },
      { id:'u6-2', type:'match', kicker:'Empareja', prompt:'Une el lugar con su significado.', pairs:[
        {it:'la farmacia', es:'la farmacia'},
        {it:'il supermercato', es:'el supermercado'},
        {it:'la fermata', es:'la parada (bus/tranvía)'},
        {it:'la strada', es:'la calle'}
      ], explain:'Lugares útiles en la ciudad. "Fermata" = parada; "stazione" = estación (tren/metro).' },
      { id:'u6-3', type:'choice', kicker:'Gramática', prompt:'Para dar una instrucción informal: "___ a destra" (gira a la derecha).', options:['Gira', 'Girare', 'Giro'], answer:0, explain:'Imperativo informal (tu) de "girare": "gira". Para indicaciones: "Gira a destra/sinistra", "Vai dritto".' },
      { id:'u6-4', type:'order', kicker:'Ordena', prompt:'Ordena la indicación: "Sigue recto y luego gira a la izquierda".', words:['sinistra.','e','dritto','Vai','poi','gira','a'], answer:['Vai','dritto','e','poi','gira','a','sinistra.'], explain:'"Vai dritto" = sigue recto. "Poi" = luego. "A sinistra" = a la izquierda.' },
      { id:'u6-5', type:'fill', kicker:'Completa', prompt:'Completa: "La farmacia è ___ alla banca." (La farmacia está cerca del banco)', answer:['vicino'], hint:'Cerca de...', explain:'"Vicino a" = cerca de. "Lontano da" = lejos de. Preposiciones clave para moverte en la ciudad.' },
      { id:'u6-6', type:'listen_choice', kicker:'Escucha', prompt:'Escucha la indicación.', tts:"Vai dritto e poi gira a destra.", options:['Sigue recto y luego gira a la derecha.', 'Sigue recto y luego gira a la izquierda.', 'Vuelve atrás y gira a la derecha.'], answer:0, explain:'"Dritto" = recto. "Destra" = derecha. "Sinistra" = izquierda.' },
      { id:'u6-7', type:'choice', kicker:'En la ciudad', prompt:'Quieres comprar billetes de bus. ¿Dónde es común comprarlos?', options:['En tabaccheria o en la fermata (máquina).', 'En la farmacia.', 'En el dormitorio.'], answer:0, explain:'En Italia se compran a menudo en tabaccheria, quioscos o máquinas. "Fermata" es la parada.' },
      { id:'u6-8', type:'dialogue', kicker:'Mini diálogo', prompt:'Pidiendo indicaciones.', lines:[
        {side:'left', speaker:'Tu', it:"Scusi, dov'è il supermercato?", es:'Disculpe, ¿dónde está el supermercado?'},
        {side:'right', speaker:'Local', it:"Vai dritto, poi gira a sinistra.", es:'Siga recto, luego gire a la izquierda.'},
        {side:'left', speaker:'Tu', it:"È lontano?", es:'¿Está lejos?'},
        {side:'right', speaker:'Local', it:"No, è vicino. Cinque minuti a piedi.", es:'No, está cerca. Cinco minutos a pie.'}
      ], explain:'"A piedi" = a pie. "Vicino/lontano" = cerca/lejos. Con desconocidos se usa registro formal (Scusi).' },
      { id:'u6-9', type:'speak', kicker:'Habla', prompt:'Di esta frase útil.', target:"Scusi, dov'è la fermata dell'autobus?", translation:'Disculpe, ¿dónde está la parada del autobús?', explain:'Frase muy útil al viajar. "Dell\'autobus" = del autobús.' },
      { id:'u6-10', type:'roleplay', kicker:'Pareja', prompt:'Turista y local', scene:'Uno pide indicaciones, el otro responde. Luego cambien roles.',
        turns:[
          { who:'A', say:"Scusa/Scusi, dov'è ____?", hint:'Pregunta por un lugar.' },
          { who:'B', say:"Vai dritto e gira a destra/sinistra.", hint:'Da una indicación.' },
          { who:'A', say:"È lontano?", hint:'Pregunta si está lejos.' },
          { who:'B', say:"No, è vicino.", hint:'Responde.' }
        ],
        explain:"Prueben con lugares reales de su ciudad para hacerlo útil de verdad." }
    ],

    'a1-u7': [
      { id:'u7-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige qué le gusta.', tts:'Mi piace ascoltare musica.', options:['Le gusta escuchar música.', 'Le gusta tocar música.', 'Le gusta bailar.'], answer:0, explain:'"Mi piace + infinitivo" = Me gusta... "Ascoltare" = escuchar.' },
      { id:'u7-2', type:'match', kicker:'Empareja', prompt:'Une la actividad con su significado.', pairs:[
        {it:'leggere', es:'leer'},
        {it:'cucinare', es:'cocinar'},
        {it:'guardare la TV', es:'ver la tele'},
        {it:'fare sport', es:'hacer deporte'}
      ], explain:'Tiempo libre. "Fare sport" usa "fare" (hacer), como en español.' },
      { id:'u7-3', type:'choice', kicker:'Gramática', prompt:'"Mi ___ i film." (Me gustan las películas)', options:['piace', 'piacciono', 'piacevano'], answer:1, explain:'Con plural: "mi piacciono". Con singular: "mi piace".' },
      { id:'u7-4', type:'order', kicker:'Ordena', prompt:'Ordena la invitación: "¿Quieres ir al cine?"', words:['andare','al','Vuoi','cinema?'], answer:['Vuoi','andare','al','cinema?'], explain:'"Vuoi + infinitivo" = ¿Quieres...? "Al" = a + il.' },
      { id:'u7-5', type:'fill', kicker:'Completa', prompt:'Completa: "Oggi ___ freddo." (Hoy hace frío)', answer:['fa'], hint:'Verbo fare.', explain:"El clima suele ir con \"fare\": fa freddo, fa caldo. También \"c'è il sole\"." },
      { id:'u7-6', type:'choice', kicker:'Respuesta', prompt:'Te invitan: "Vuoi uscire stasera?" Quieres aceptar.', options:['Sì, volentieri!', 'No, non posso mai.', 'Forse ieri.'], answer:0, explain:'"Volentieri" = con gusto. Para rechazar amablemente: "Mi dispiace, non posso".' },
      { id:'u7-7', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige qué propone.', tts:'Andiamo a fare una passeggiata?', options:['Ir a dar un paseo.', 'Ir a comprar.', 'Ir a dormir.'], answer:0, explain:'"Fare una passeggiata" = dar un paseo. "Andiamo...?" también sirve para proponer.' },
      { id:'u7-8', type:'dialogue', kicker:'Mini diálogo', prompt:'Haciendo planes para el fin de semana.', lines:[
        {side:'left', speaker:'A', it:'Cosa fai questo fine settimana?', es:'¿Qué haces este fin de semana?'},
        {side:'right', speaker:'B', it:'Non lo so. Perché?', es:'No lo sé. ¿Por qué?'},
        {side:'left', speaker:'A', it:'Vuoi andare al parco?', es:'¿Quieres ir al parque?'},
        {side:'right', speaker:'B', it:'Sì, volentieri! Mi piace camminare.', es:'¡Sí, con gusto! Me gusta caminar.'}
      ], explain:'"Fine settimana" = fin de semana. "Perché?" aquí es "¿por qué?" (también "porque").' },
      { id:'u7-9', type:'speak', kicker:'Habla', prompt:'Propón un plan.', target:'Vuoi andare al cinema con me?', translation:'¿Quieres ir al cine conmigo?', explain:'Invitación simple y útil. "Con me" = conmigo.' },
      { id:'u7-10', type:'roleplay', kicker:'Pareja', prompt:'Plan real del fin de semana', scene:'Propongan un plan real para este fin de semana usando italiano.',
        turns:[
          { who:'A', say:'Cosa vuoi fare questo fine settimana?', hint:'Pregunta qué quiere hacer.' },
          { who:'B', say:'Mi piace ____. E tu?', hint:'Di una actividad que te guste.' },
          { who:'A', say:'Possiamo andare a ____.', hint:'Propón un lugar/actividad.' },
          { who:'B', say:'Sì, volentieri! / Mi dispiace, non posso.', hint:'Acepta o rechaza con amabilidad.' }
        ],
        explain:'Misión: usen esta estructura para decidir algo real esta semana.' }
    ],

    'a1-u8': [
      { id:'u8-1', type:'listen_choice', kicker:'Repaso', prompt:'Escucha y elige la respuesta natural.', tts:'Ciao! Come stai?', options:['Bene, grazie. E tu?', 'Mi chiamo bene.', 'Sono le otto.'], answer:0, explain:'Repaso U0/U1: responder a "Come stai?" y devolver la pregunta.' },
      { id:'u8-2', type:'fill', kicker:'Repaso', prompt:'Completa: "Io ___ di Buenos Aires." (Soy de Buenos Aires)', answer:['sono'], hint:'Verbo essere.', explain:'Repaso U1: "essere" para origen/identidad.' },
      { id:'u8-3', type:'order', kicker:'Repaso', prompt:'Ordena: "Quisiera un café, por favor".', words:['un','Vorrei','per','favore.','caffè,'], answer:['Vorrei','un','caffè,','per','favore.'], explain:'Repaso U4: frase útil con "Vorrei...".' },
      { id:'u8-4', type:'choice', kicker:'Repaso', prompt:'¿Cuál frase es correcta para "Hay dos sillas"?', options:['Ci sono due sedie.', "C'è due sedie.", 'Sono due sedie.'], answer:0, explain:"Repaso U3: c'è (singular) / ci sono (plural)." },
      { id:'u8-5', type:'match', kicker:'Repaso', prompt:'Une las preguntas con su respuesta.', pairs:[
        {it:'Come ti chiami?', es:'Mi chiamo Ana.'},
        {it:"Dov'è il bagno?", es:'È a destra.'},
        {it:'Che cosa fai oggi?', es:'Lavoro e studio.'},
        {it:'Quanto costa?', es:'Sono cinque euro.'}
      ], explain:'Repaso de preguntas clave de A1.' },
      { id:'u8-6', type:'listen_choice', kicker:'Repaso', prompt:'Escucha y elige.', tts:'Mi piace la pizza, ma non mi piacciono gli spaghetti.', options:['Le gusta la pizza, pero no le gustan los espaguetis.', 'Le gustan la pizza y los espaguetis.', 'No le gusta la pizza.'], answer:0, explain:'Repaso U4: piace/piacciono y negación con "non".' },
      { id:'u8-7', type:'choice', kicker:'Repaso', prompt:'Tu pareja te pregunta "A che ora ceniamo?". ¿Qué pregunta?', options:['¿A qué hora cenamos?', '¿Qué cenamos?', '¿Dónde cenamos?'], answer:0, explain:'Repaso U2: "A che ora...?" = ¿A qué hora...?' },
      { id:'u8-8', type:'dialogue', kicker:'Escena final', prompt:'Lee esta escena de vida cotidiana en Italia.', lines:[
        {side:'left', speaker:'A', it:'Buongiorno! Vorrei un caffè, per favore.', es:'¡Buenos días! Quisiera un café, por favor.'},
        {side:'right', speaker:'Barista', it:'Certo. Altro?', es:'Claro. ¿Algo más?'},
        {side:'left', speaker:'A', it:"No, grazie. Scusi, dov'è la stazione?", es:'No, gracias. Disculpe, ¿dónde está la estación?'},
        {side:'right', speaker:'Barista', it:'È vicino. Vai dritto e poi a destra.', es:'Está cerca. Siga recto y luego a la derecha.'}
      ], explain:'Esta escena mezcla saludos, pedido, cortesía e indicaciones: A1 en acción.' },
      { id:'u8-9', type:'speak', kicker:'Habla', prompt:'Di esta frase completa.', target:"Ciao, mi chiamo ____. Oggi studio italiano.", translation:'Hola, me llamo ____. Hoy estudio italiano.', explain:'Si puedes decir esto con naturalidad, ya tienes una base real de A1.' },
      { id:'u8-10', type:'roleplay', kicker:'Cierre en pareja', prompt:'Escena final: primer día en el barrio', scene:'Hagan una escena completa con saludo, una pregunta y una respuesta útil.',
        turns:[
          { who:'A', say:'Buongiorno! Mi chiamo ____. E tu?', hint:'Presentación.' },
          { who:'B', say:'Ciao, mi chiamo ____. Piacere!', hint:'Responder.' },
          { who:'A', say:"Dov'è un buon bar qui vicino?", hint:'Preguntar por un lugar.' },
          { who:'B', say:"È vicino. Andiamo! Vuoi un caffè?", hint:'Responder y proponer algo.' }
        ],
        explain:'¡Cierre de A1! Hagan la escena dos veces cambiando roles. Si improvisan una parte, mejor.' }
    ],

    'a2-u1': [
      { id:'a2u1-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige qué hizo ayer.', tts:'Ieri ho lavorato tutto il giorno.', options:['Ayer trabajó todo el día.', 'Ayer estudió todo el día.', 'Hoy trabaja todo el día.'], answer:0, explain:'"Ieri" = ayer. "Ho lavorato" es passato prossimo (he trabajado/trabajé). En italiano hablado se usa mucho para acciones pasadas terminadas.' },
      { id:'a2u1-2', type:'choice', kicker:'Gramática', prompt:'Completa: "Ieri io ___ mangiato la pizza." (Ayer comí pizza)', options:['ho', 'sono', 'ha'], answer:0, explain:'Passato prossimo con "avere": io ho, tu hai, lui/lei ha, noi abbiamo, voi avete, loro hanno + participio. "Mangiare" → mangiato.' },
      { id:'a2u1-3', type:'match', kicker:'Empareja', prompt:'Une el infinitivo con su participio pasado.', pairs:[
        {it:'parlare', es:'parlato'},
        {it:'vedere', es:'visto'},
        {it:'fare', es:'fatto'},
        {it:'comprare', es:'comprato'}
      ], explain:'Participios regulares: -are → -ato, -ere → -uto, -ire → -ito. Pero hay irregulares frecuentes: vedere→visto, fare→fatto.' },
      { id:'a2u1-4', type:'order', kicker:'Ordena', prompt:'Ordena: "Ayer vimos una película".', words:['un','Ieri','visto','abbiamo','film.'], answer:['Ieri','abbiamo','visto','un','film.'], explain:'"Abbiamo visto" = vimos/hemos visto. "Visto" es participio irregular de "vedere".' },
      { id:'a2u1-5', type:'fill', kicker:'Completa', prompt:'Completa: "Tu ___ studiato italiano ieri?" (¿Estudiaste italiano ayer?)', answer:['hai'], hint:'Avere, segunda persona.', explain:'Con "tu": hai + participio. "Hai studiato?" = ¿Estudiaste/Has estudiado?' },
      { id:'a2u1-6', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige qué hizo.', tts:'Ieri sera ho cucinato e poi ho guardato la TV.', options:['Cocinó y luego vio la tele.', 'Salió y luego durmió.', 'Cenó en un restaurante.'], answer:0, explain:'"Ieri sera" = ayer por la noche. Dos acciones pasadas: ho cucinato, ho guardato.' },
      { id:'a2u1-7', type:'choice', kicker:'Español vs italiano', prompt:'En italiano hablado, "Ayer comí pizza" suele decirse:', options:['Ieri ho mangiato la pizza.', 'Ieri mangiavo la pizza.', 'Ieri mangio la pizza.'], answer:0, explain:'Para acciones terminadas en el pasado, el italiano hablado usa mucho el passato prossimo. El imperfecto ("mangiavo") se usa para hábitos/descripciones en el pasado (lo verás más adelante).' },
      { id:'a2u1-8', type:'dialogue', kicker:'Mini diálogo', prompt:'¿Qué hicieron ayer?', lines:[
        {side:'left', speaker:'A', it:'Cosa hai fatto ieri?', es:'¿Qué hiciste ayer?'},
        {side:'right', speaker:'B', it:'Ho lavorato la mattina e poi ho fatto la spesa.', es:'Trabajé por la mañana y luego hice la compra.'},
        {side:'left', speaker:'A', it:'E la sera?', es:'¿Y por la noche?'},
        {side:'right', speaker:'B', it:'Ho preparato la cena e abbiamo guardato un film.', es:'Preparé la cena y vimos una película.'}
      ], explain:'"Fatto" es participio irregular de "fare". "Fare la spesa" = hacer la compra. Observa "ho..." para yo y "abbiamo..." para nosotros.' },
      { id:'a2u1-9', type:'speak', kicker:'Habla', prompt:'Di qué hiciste ayer.', target:'Ieri ho studiato italiano e ho ascoltato musica.', translation:'Ayer estudié italiano y escuché música.', explain:'Puedes cambiar los verbos por acciones reales tuyas. Lo importante es usar "ho + participio".' },
      { id:'a2u1-10', type:'roleplay', kicker:'Pareja', prompt:'¿Qué hiciste ayer?', scene:'Cuéntense su día de ayer en italiano. Usen al menos dos acciones pasadas.',
        turns:[
          { who:'A', say:'Cosa hai fatto ieri?', hint:'Pregunta.' },
          { who:'B', say:'Ieri ho ____ e poi ho ____. E tu?', hint:'Di dos acciones.' },
          { who:'A', say:'Io ho _____. A che ora hai finito?', hint:'Responde y pregunta.' },
          { who:'B', say:'Ho finito alle ____.', hint:'Responde con una hora.' }
        ],
        explain:'Misión real: esta noche cuéntense 2 cosas que hicieron hoy usando "ho + participio".' }
    ],

    'a2-u2': [
      { id:'a2u2-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige qué pasó.', tts:'Ieri sono andato al supermercato.', options:['Ayer fue al supermercado.', 'Ayer fue al trabajo.', 'Ayer fue al médico.'], answer:0, explain:'Algunos verbos forman el passato prossimo con "essere", no con "avere". "Andare" → sono andato/a.' },
      { id:'a2u2-2', type:'choice', kicker:'Gramática', prompt:'Completa: "Maria ___ andata a Roma." (María fue a Roma)', options:['è', 'ha', 'sono'], answer:0, explain:'Con "essere", el participio concuerda con el sujeto: andato (masc.), andata (fem.). Maria → è andata.' },
      { id:'a2u2-3', type:'match', kicker:'Empareja', prompt:'Une el verbo con su participio (verbos con essere).', pairs:[
        {it:'andare', es:'andato/a'},
        {it:'uscire', es:'uscito/a'},
        {it:'venire', es:'venuto/a'},
        {it:'arrivare', es:'arrivato/a'}
      ], explain:'Verbos de movimiento/cambio suelen usar "essere": andare, venire, uscire, arrivare, partire, entrare...' },
      { id:'a2u2-4', type:'order', kicker:'Ordena', prompt:'Ordena: "Nosotros llegamos tarde".', words:['arrivati','Siamo','tardi.'], answer:['Siamo','arrivati','tardi.'], explain:'Con "essere": siamo arrivati/e. El participio concuerda en género y número con el sujeto.' },
      { id:'a2u2-5', type:'fill', kicker:'Completa', prompt:'Completa: "Ieri mi ___ svegliato presto." (Ayer me desperté temprano)', answer:['sono'], hint:'Verbo reflexivo: essere.', explain:'Los verbos reflexivos usan "essere" en passato prossimo: mi sono svegliato/a, ti sei svegliato/a...' },
      { id:'a2u2-6', type:'choice', kicker:'Avere o essere', prompt:'¿Cuál es correcta?', options:['Ieri ho mangiato una pizza.', 'Ieri sono mangiato una pizza.'], answer:0, explain:'"Mangiare" lleva "avere" (ho mangiato). Regla práctica: muchos verbos de movimiento/cambio usan essere; la mayoría de los transitivos usan avere. Habrá excepciones, pero esta guía ayuda.' },
      { id:'a2u2-7', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige.', tts:'Sabato siamo usciti con gli amici.', options:['El sábado salimos con amigos.', 'El sábado trabajamos con amigos.', 'El sábado comimos con amigos.'], answer:0, explain:'"Siamo usciti" = salimos (essere + uscire). "Con gli amici" = con los amigos.' },
      { id:'a2u2-8', type:'dialogue', kicker:'Mini diálogo', prompt:'Un recuerdo de fin de semana.', lines:[
        {side:'left', speaker:'A', it:'Cosa avete fatto sabato?', es:'¿Qué hicieron el sábado?'},
        {side:'right', speaker:'B', it:'Siamo andati al mare e abbiamo nuotato.', es:'Fuimos al mar y nadamos.'},
        {side:'left', speaker:'A', it:'Che bello! A che ora siete tornati?', es:'¡Qué lindo! ¿A qué hora volvieron?'},
        {side:'right', speaker:'B', it:'Siamo tornati tardi, alle undici.', es:'Volvimos tarde, a las once.'}
      ], explain:'Mezcla de essere y avere: "siamo andati" (movimiento) / "abbiamo nuotato" (actividad). "Tornare" usa essere.' },
      { id:'a2u2-9', type:'speak', kicker:'Habla', prompt:'Cuenta algo que hiciste.', target:'Ieri sono uscito e sono andato al parco.', translation:'Ayer salí y fui al parque.', explain:'Adapta la frase a ti: si eres mujer, en la forma escrita sería "uscita/andata"; al hablar la diferencia se nota menos en algunas palabras, pero es importante aprenderla.' },
      { id:'a2u2-10', type:'roleplay', kicker:'Pareja', prompt:'Recuerdo de un viaje', scene:'Cuéntense un recuerdo corto de un viaje o salida. No tiene que ser perfecto.',
        turns:[
          { who:'A', say:'Dove sei andato/a l\'ultima volta in vacanza?', hint:'Pregunta por un viaje pasado.' },
          { who:'B', say:'Sono andato/a a ____. Sono partito/a ____.', hint:'Responde adónde y cuándo/cómo.' },
          { who:'A', say:'Cosa hai fatto lì?', hint:'Pregunta qué hizo.' },
          { who:'B', say:'Ho visitato ____ e ho mangiato ____.', hint:'Cuenta dos actividades.' }
        ],
        explain:'Aquí mezclan essere (movimiento) y avere (acciones). No se preocupen por cada concordancia: la comunicación es primero.' }
    ],

    'a2-u3': [
      { id:'a2u3-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige qué necesita.', tts:'Vorrei un chilo di pomodori, per favore.', options:['Un kilo de tomates.', 'Medio kilo de pan.', 'Una botella de agua.'], answer:0, explain:'"Un chilo di..." = un kilo de... "Pomodori" = tomates. Para cantidades se usa "di": un po\' di, un chilo di, una bottiglia di.' },
      { id:'a2u3-2', type:'match', kicker:'Empareja', prompt:'Une la cantidad con su significado.', pairs:[
        {it:'un chilo di', es:'un kilo de'},
        {it:'mezzo chilo di', es:'medio kilo de'},
        {it:'una bottiglia di', es:'una botella de'},
        {it:'un po\' di', es:'un poco de'}
      ], explain:'Cantidades útiles para comprar. "Di" conecta cantidad y producto: un chilo di pane.' },
      { id:'a2u3-3', type:'choice', kicker:'Gramática', prompt:'Completa: "Vorrei ___ pane." (Quisiera un poco de pan)', options:['un po\' di', 'un po\' da', 'un po\' a'], answer:0, explain:'La cantidad va seguida de "di": un po\' di pane, un litro di latte, un etto di prosciutto.' },
      { id:'a2u3-4', type:'order', kicker:'Ordena', prompt:'Ordena la frase: "Necesitamos leche y huevos".', words:['uova.','latte','e','Abbiamo','di','bisogno'], answer:['Abbiamo','bisogno','di','latte','e','uova.'], explain:'"Avere bisogno di" = necesitar. Otra forma: "Ci serve..." (nos hace falta...).' },
      { id:'a2u3-5', type:'fill', kicker:'Completa', prompt:'Completa: "Vado ___ supermercato." (Voy al supermercado)', answer:['al'], hint:'a + il = ...', explain:'Preposiciones articuladas: a + il = al, a + la = alla, in + il = nel. "Vado al supermercato".' },
      { id:'a2u3-6', type:'listen_choice', kicker:'Escucha', prompt:'Escucha la lista.', tts:'Per la pasta ci serve il pomodoro, l\'olio e il formaggio.', options:['Tomate, aceite y queso.', 'Tomate, pan y queso.', 'Aceite, leche y queso.'], answer:0, explain:'"Ci serve" = nos hace falta. Ingredientes básicos para una pasta sencilla.' },
      { id:'a2u3-7', type:'choice', kicker:'En la tienda', prompt:'Quieres saber el precio. ¿Qué dices?', options:['Quanto costa?', 'Quanto è?', 'Come costa?'], answer:0, explain:'"Quanto costa?" (singular) / "Quanto costano?" (plural) = ¿Cuánto cuesta/cuestan?' },
      { id:'a2u3-8', type:'dialogue', kicker:'Mini diálogo', prompt:'En el mercado.', lines:[
        {side:'left', speaker:'Cliente', it:'Buongiorno, vorrei mezzo chilo di pomodori.', es:'Buenos días, quisiera medio kilo de tomates.'},
        {side:'right', speaker:'Venditore', it:'Altro?', es:'¿Algo más?'},
        {side:'left', speaker:'Cliente', it:"Sì, un po' di formaggio. Quanto costa?", es:'Sí, un poco de queso. ¿Cuánto cuesta?'},
        {side:'right', speaker:'Venditore', it:"Sono otto euro in tutto.", es:'Son ocho euros en total.'}
      ], explain:'"In tutto" = en total. "Venditore/venditrice" = vendedor/a. En mercados es normal pedir por peso.' },
      { id:'a2u3-9', type:'speak', kicker:'Habla', prompt:'Pide algo en una tienda.', target:"Vorrei un chilo di pane, per favore.", translation:'Quisiera un kilo de pan, por favor.', explain:'Cambia el producto por algo que compres de verdad. Practicar con cosas reales ayuda a recordar.' },
      { id:'a2u3-10', type:'roleplay', kicker:'Pareja', prompt:'Lista de compras y tienda', scene:'Hagan la lista y luego simulen la compra.',
        turns:[
          { who:'A', say:'Cosa ci serve per cena?', hint:'Pregunta qué hace falta para cenar.' },
          { who:'B', say:'Ci serve ____ e ____.', hint:'Nombra dos cosas.' },
          { who:'A', say:'Va bene. Io vado al supermercato. Vorrei ____, per favore.', hint:'Haz de cliente.' },
          { who:'B', say:'Ecco. Altro?', hint:'Haz de vendedor.' }
        ],
        explain:'Misión real: escriban una lista de compras corta en italiano (5 productos) y úsenla esta semana.' }
    ],

    'a2-u4': [
      { id:'a2u4-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige qué le pasa.', tts:'Mi fa male la testa.', options:['Le duele la cabeza.', 'Le duele la espalda.', 'Tiene fiebre.'], answer:0, explain:'"Mi fa male..." = Me duele... "La testa" = la cabeza. Para dolencias: mi fa male + parte del cuerpo.' },
      { id:'a2u4-2', type:'match', kicker:'Empareja', prompt:'Une la parte del cuerpo con su significado.', pairs:[
        {it:'la pancia', es:'la panza/barriga'},
        {it:'la gola', es:'la garganta'},
        {it:'la schiena', es:'la espalda'},
        {it:'il braccio', es:'el brazo'}
      ], explain:'Vocabulario básico de salud. "Avere mal di pancia/gola/testa" también es muy común.' },
      { id:'a2u4-3', type:'choice', kicker:'Gramática', prompt:'Completa: "Oggi non ___ andare al lavoro, sto male." (Hoy no puedo ir al trabajo)', options:['posso', 'devo', 'voglio'], answer:0, explain:'"Potere" = poder (posso, puoi, può...). "Dovere" = deber/tener que. "Volere" = querer. Aquí: posibilidad/capacidad.' },
      { id:'a2u4-4', type:'order', kicker:'Ordena', prompt:'Ordena: "Tengo que ir al médico".', words:['dal','andare','Devo','medico.'], answer:['Devo','andare','dal','medico.'], explain:'"Dovere + infinitivo" = tener que... "Dal medico" = al médico (da + il).' },
      { id:'a2u4-5', type:'fill', kicker:'Completa', prompt:'Completa: "Ho la ___." (Tengo fiebre)', answer:['febbre'], hint:'Palabra femenina.', explain:'"Avere la febbre" = tener fiebre. En italiano se usa "avere" para muchas condiciones: avere fame, avere sonno, avere la febbre.' },
      { id:'a2u4-6', type:'listen_choice', kicker:'Escucha', prompt:'Escucha en la farmacia.', tts:'Buongiorno, ha qualcosa per il mal di gola?', options:['Pide algo para el dolor de garganta.', 'Pide algo para la fiebre.', 'Pide una cita médica.'], answer:0, explain:'"Ha qualcosa per...?" = ¿Tiene algo para...? Frase útil en farmacia. "Mal di gola" = dolor de garganta.' },
      { id:'a2u4-7', type:'choice', kicker:'Consejo', prompt:'El médico dice: "___ riposare." (Tienes que descansar)', options:['Devi', 'Puoi', 'Vuoi'], answer:0, explain:'"Devi riposare" = tienes que descansar. El médico da una recomendación/obligación con "dovere".' },
      { id:'a2u4-8', type:'dialogue', kicker:'Mini diálogo', prompt:'Llamar al médico.', lines:[
        {side:'left', speaker:'Paziente', it:'Buongiorno, vorrei prendere un appuntamento.', es:'Buenos días, quisiera pedir una cita.'},
        {side:'right', speaker:'Reception', it:"Qual è il problema?", es:'¿Cuál es el problema?'},
        {side:'left', speaker:'Paziente', it:'Ho la febbre e mi fa male la gola.', es:'Tengo fiebre y me duele la garganta.'},
        {side:'right', speaker:'Reception', it:'Può venire domani alle nove?', es:'¿Puede venir mañana a las nueve?'}
      ], explain:'"Prendere un appuntamento" = pedir una cita. "Può venire...?" = ¿Puede venir...? (formal, con potere).' },
      { id:'a2u4-9', type:'speak', kicker:'Habla', prompt:'Di cómo te sientes.', target:'Non mi sento bene. Ho mal di testa.', translation:'No me siento bien. Tengo dolor de cabeza.', explain:'"Non mi sento bene" es una frase clave para salud. También: "Mi sento male" (me siento mal).' },
      { id:'a2u4-10', type:'roleplay', kicker:'Pareja', prompt:'En la farmacia / médico', scene:'Uno tiene un malestar, el otro ayuda o hace de farmacéutico. Luego cambien.',
        turns:[
          { who:'A', say:'Ciao, come ti senti?', hint:'Pregunta cómo se siente.' },
          { who:'B', say:'Non mi sento bene. Ho ____.', hint:'Di un síntoma.' },
          { who:'A', say:'Devi riposare. Vuoi che chiami il medico?', hint:'Da un consejo.' },
          { who:'B', say:'Sì, per favore. Puoi prendere un appuntamento?', hint:'Pide ayuda.' }
        ],
        explain:'Aunque la última frase usa una estructura un poco más avanzada, es útil reconocerla. En la vida real pueden simplificar: "Puoi chiamare il medico?"' }
    ],

    'a2-u5': [
      { id:'a2u5-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige qué necesita.', tts:'Vorrei prenotare una camera per due notti.', options:['Reservar una habitación por dos noches.', 'Comprar un billete de tren.', 'Cancelar una reserva.'], answer:0, explain:'"Prenotare" = reservar. "Camera" = habitación. "Per due notti" = por dos noches.' },
      { id:'a2u5-2', type:'match', kicker:'Empareja', prompt:'Une la palabra con su significado.', pairs:[
        {it:'la prenotazione', es:'la reserva'},
        {it:'il biglietto', es:'el billete/boletos'},
        {it:"l'orario", es:'el horario'},
        {it:'la valigia', es:'la maleta'}
      ], explain:'Vocabulario de viaje. "Biglietto" sirve para tren, bus, cine, etc.' },
      { id:'a2u5-3', type:'choice', kicker:'Gramática', prompt:'"Domani ___ a Roma." (Mañana iremos a Roma)', options:['andremo', 'siamo andati', 'andiamo ieri'], answer:0, explain:'Futuro semplice: andare → andrò, andrai, andrà, andremo, andrete, andranno. Se usa para planes futuros.' },
      { id:'a2u5-4', type:'order', kicker:'Ordena', prompt:'Ordena: "¿A qué hora sale el tren?"', words:['parte','A','ora','che','il','treno?'], answer:['A','che','ora','parte','il','treno?'], explain:'"Partire" = salir/partir (un medio de transporte). "A che ora parte...?"' },
      { id:'a2u5-5', type:'fill', kicker:'Completa', prompt:'Completa: "Vorrei ___ una camera doppia." (Quisiera reservar una habitación doble)', answer:['prenotare'], hint:'Infinitivo: reservar.', explain:'"Vorrei + infinitivo" es una forma cortés muy útil para reservas y pedidos.' },
      { id:'a2u5-6', type:'listen_choice', kicker:'Escucha', prompt:'Escucha en la estación.', tts:'Il treno parte dal binario tre.', options:['El tren sale del andén tres.', 'El tren llega al andén tres.', 'El tren sale a las tres.'], answer:0, explain:'"Binario" = andén/vía. "Parte da..." = sale de...' },
      { id:'a2u5-7', type:'choice', kicker:'Problema de viaje', prompt:'Tu reserva no aparece. ¿Qué dices?', options:['Ho una prenotazione, ma non la trovo.', 'Vorrei una pizza.', 'Dov\'è il bagno?'], answer:0, explain:'"Non la trovo" = no la encuentro. "Ho una prenotazione" = tengo una reserva. Útil en hotel o estación.' },
      { id:'a2u5-8', type:'dialogue', kicker:'Mini diálogo', prompt:'En el hotel.', lines:[
        {side:'left', speaker:'Cliente', it:'Buonasera, ho una prenotazione a nome di Garcia.', es:'Buenas tardes, tengo una reserva a nombre de Garcia.'},
        {side:'right', speaker:'Reception', it:'Sì, una camera doppia per due notti.', es:'Sí, una habitación doble por dos noches.'},
        {side:'left', speaker:'Cliente', it:'A che ora è la colazione?', es:'¿A qué hora es el desayuno?'},
        {side:'right', speaker:'Reception', it:'Dalle sette alle dieci.', es:'De siete a diez.'}
      ], explain:'"A nome di..." = a nombre de... "Dalle... alle..." = de... a... (horario).' },
      { id:'a2u5-9', type:'speak', kicker:'Habla', prompt:'Haz una reserva.', target:'Vorrei prenotare una camera per due persone.', translation:'Quisiera reservar una habitación para dos personas.', explain:'Puedes cambiar "due persone / due notti / una notte" según la situación.' },
      { id:'a2u5-10', type:'roleplay', kicker:'Pareja', prompt:'Planear un viaje corto', scene:'Imaginen que van a Italia un fin de semana. Uno reserva, el otro pregunta detalles.',
        turns:[
          { who:'A', say:'Vorrei prenotare una camera per ____.', hint:'Haz la reserva.' },
          { who:'B', say:'Per quante notti?', hint:'Pregunta cuántas noches.' },
          { who:'A', say:'Per ____ notti. A che ora è la colazione?', hint:'Responde y pregunta.' },
          { who:'B', say:'Dalle sette alle dieci. Benvenuti!', hint:'Da la información.' }
        ],
        explain:'Conecten esto con su objetivo real: imaginen una ciudad de Italia a la que les gustaría ir a vivir o visitar.' }
    ],

    'a2-u6': [
      { id:'a2u6-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige el problema.', tts:"C'è un problema con la luce in cucina.", options:['Hay un problema con la luz en la cocina.', 'Hay un problema con el agua en el baño.', 'Hay un problema con la puerta.'], answer:0, explain:'"Luce" = luz. "C\'è un problema con..." = hay un problema con...' },
      { id:'a2u6-2', type:'match', kicker:'Empareja', prompt:'Une la palabra con su significado.', pairs:[
        {it:"l'affitto", es:'el alquiler'},
        {it:'il padrone di casa', es:'el dueño/casero'},
        {it:'la bolletta', es:'la factura (servicio)'},
        {it:'il rubinetto', es:'el grifo/canilla'}
      ], explain:'Vocabulario útil para vivir en Italia. "Bolletta" se usa para luz, gas, agua, etc.' },
      { id:'a2u6-3', type:'choice', kicker:'Gramática', prompt:'Sustituye el objeto: "Chiamo il tecnico." → "___ chiamo."', options:['Lo', 'La', 'Li'], answer:0, explain:'Pronombres directos: lo (lo), la (la), li (los), le (las). "Il tecnico" es masculino singular → lo.' },
      { id:'a2u6-4', type:'order', kicker:'Ordena', prompt:'Ordena: "La llave, no la encuentro".', words:['trovo.','non','La','chiave','la'], answer:['La','chiave','non','la','trovo.'], explain:'En italiano se puede repetir el objeto para énfasis: "La chiave non la trovo". El pronombre va antes del verbo.' },
      { id:'a2u6-5', type:'fill', kicker:'Completa', prompt:'Completa: "C\'è una festa domani? Sì, ___ vado." (Sí, voy allí)', answer:['ci'], hint:'Partícula de lugar.', explain:'"Ci" puede significar "allí/a ese lugar": "Ci vado" = voy allí. Es muy común en italiano hablado.' },
      { id:'a2u6-6', type:'listen_choice', kicker:'Escucha', prompt:'Escucha el mensaje.', tts:'La caldaia non funziona. Può mandare un tecnico?', options:['La caldera no funciona y pide un técnico.', 'La puerta no funciona y pide ayuda.', 'La luz no funciona y pide una cita.'], answer:0, explain:'"Caldaia" = caldera. "Non funziona" = no funciona. "Può mandare...?" = ¿Puede enviar...?' },
      { id:'a2u6-7', type:'choice', kicker:'Describir antes', prompt:'"Quando ero piccolo, la casa ___ piccola." (era pequeña)', options:['era', 'è stata', 'sarà'], answer:0, explain:'Imperfetto (introducción): "era" describe una situación en el pasado. "Ero/eri/era..." se usa para descripciones y hábitos pasados.' },
      { id:'a2u6-8', type:'dialogue', kicker:'Mini diálogo', prompt:'Llamada al casero.', lines:[
        {side:'left', speaker:'Inquilino', it:"Buongiorno, c'è un problema in bagno.", es:'Buenos días, hay un problema en el baño.'},
        {side:'right', speaker:'Padrone', it:"Che cosa succede?", es:'¿Qué pasa?'},
        {side:'left', speaker:'Inquilino', it:"Il rubinetto non funziona e perde acqua.", es:'El grifo no funciona y pierde agua.'},
        {side:'right', speaker:'Padrone', it:"Va bene, chiamo un tecnico e lo mando oggi.", es:'Está bien, llamo a un técnico y lo envío hoy.'}
      ], explain:'"Inquilino" = inquilino. "Perde acqua" = pierde/gotea agua. Nota "lo mando" (pronombre directo + verbo).' },
      { id:'a2u6-9', type:'speak', kicker:'Habla', prompt:'Reporta un problema.', target:"C'è un problema. Il rubinetto non funziona.", translation:'Hay un problema. El grifo no funciona.', explain:'Frase práctica para vivir en Italia. Puedes cambiar "rubinetto" por "luce / caldaia / porta".' },
      { id:'a2u6-10', type:'roleplay', kicker:'Pareja', prompt:'Problema en casa', scene:'Uno es inquilino/a y el otro el/la casero/a. Describan el problema y acuerden una solución.',
        turns:[
          { who:'A (inquilino)', say:"Buongiorno, c'è un problema con ____. ", hint:'Explica el problema.' },
          { who:'B (casero/a)', say:'Mi dispiace. Quando è successo?', hint:'Pregunta cuándo pasó.' },
          { who:'A (inquilino)', say:'È successo oggi. Può mandare un tecnico?', hint:'Pide una solución.' },
          { who:'B (casero/a)', say:'Sì, lo chiamo subito.', hint:'Confirma la solución.' }
        ],
        explain:'Esta situación es muy real para su objetivo de vivir en Italia. Practíquenla hasta que se sientan cómodos.' }
    ],

    'a2-u7': [
      { id:'a2u7-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige el trabajo.', tts:'Mio fratello lavora come infermiere in ospedale.', options:['Trabaja como enfermero en un hospital.', 'Trabaja como profesor en una escuela.', 'Trabaja como camarero en un bar.'], answer:0, explain:'\"Infermiere\" = enfermero. \"Ospedale\" = hospital. \"Lavora come...\" = trabaja como...' },
      { id:'a2u7-2', type:'match', kicker:'Empareja', prompt:'Une la profesión con su significado.', pairs:[
        {it:'l\'insegnante', es:'el/la docente'},
        {it:'il commesso', es:'el dependiente/vendedor'},
        {it:'l\'ingegnere', es:'el/la ingeniero/a'},
        {it:'il cuoco', es:'el cocinero'}
      ], explain:'Profesiones útiles. Algunas cambian por género (cuoco/cuoca), otras son iguales en masculino/femenino (insegnante).' },
      { id:'a2u7-3', type:'choice', kicker:'Gramática', prompt:'\"Lavoro qui ___ tre anni.\" (Trabajo aquí desde hace tres años)', options:['da', 'per', 'fa'], answer:0, explain:'\"Da + tiempo\" indica una acción que empezó en el pasado y continúa: \"Vivo qui da tre anni\". \"Per\" suele indicar duración completa.' },
      { id:'a2u7-4', type:'order', kicker:'Ordena', prompt:'Ordena: \"Me gustaría trabajar en Italia\".', words:['lavorare','Mi','in','piacerebbe','Italia.'], answer:['Mi','piacerebbe','lavorare','in','Italia.'], explain:'\"Mi piacerebbe + infinitivo\" = me gustaría... (condizionale de cortesía/deseo). Muy útil para hablar de planes.' },
      { id:'a2u7-5', type:'fill', kicker:'Completa', prompt:'Completa: \"Ogni giorno ___ le e-mail.\" (Cada día respondo a los correos)', answer:['rispondo'], hint:'Verbo rispondere, io.', explain:'\"Rispondere\" (responder). Presente: rispondo, rispondi, risponde... En contexto laboral es muy útil.' },
      { id:'a2u7-6', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige.', tts:'Devo inviare il curriculum e poi scrivere una mail.', options:['Tiene que enviar el currículum y luego escribir un correo.', 'Tiene que llamar y luego ir a una entrevista.', 'Tiene que estudiar y luego trabajar.'], answer:0, explain:'\"Inviare\" = enviar. \"Curriculum\" se usa también en italiano (o CV). \"Scrivere una mail\" = escribir un correo.' },
      { id:'a2u7-7', type:'choice', kicker:'Registro', prompt:'Para escribir un correo formal en italiano, es mejor empezar con:', options:['Gentile Signora / Egregio Dottore,', 'Ciao bella!', 'Ehi, come va?'], answer:0, explain:'En contextos formales se usa \"Gentile...\" o \"Egregio/a...\". \"Ciao\" es informal. El registro importa mucho en trabajo/trámites.' },
      { id:'a2u7-8', type:'dialogue', kicker:'Mini diálogo', prompt:'Una pequeña entrevista.', lines:[
        {side:'left', speaker:'Datore', it:'Che lavoro fa?', es:'¿A qué se dedica? / ¿Qué trabajo hace?'},
        {side:'right', speaker:'Tu', it:'Sono insegnante, ma adesso studio italiano.', es:'Soy docente, pero ahora estudio italiano.'},
        {side:'left', speaker:'Datore', it:'Perché vuole lavorare qui?', es:'¿Por qué quiere trabajar aquí?'},
        {side:'right', speaker:'Tu', it:'Perché mi piace l\'Italia e voglio imparare.', es:'Porque me gusta Italia y quiero aprender.'}
      ], explain:'\"Datore di lavoro\" = empleador. Preguntas comunes: Che lavoro fa? Perché vuole lavorare qui? Habla simple y claro es suficiente en A2.' },
      { id:'a2u7-9', type:'speak', kicker:'Habla', prompt:'Di tu trabajo o actividad.', target:'Adesso studio italiano perché voglio vivere in Italia.', translation:'Ahora estudio italiano porque quiero vivir en Italia.', explain:'Esta frase conecta con su objetivo real. Puedes personalizarla: lavoro come..., studio..., voglio...' },
      { id:'a2u7-10', type:'roleplay', kicker:'Pareja', prompt:'Entrevista simple', scene:'Uno hace preguntas de trabajo, el otro responde. Mantengan respuestas cortas y claras.',
        turns:[
          { who:'A', say:'Che lavoro fai?', hint:'Pregunta por trabajo/actividad.' },
          { who:'B', say:'Sono ____. E tu?', hint:'Responde y devuelve la pregunta.' },
          { who:'A', say:'Lavoro come ____. Perché studi italiano?', hint:'Responde y pregunta por la motivación.' },
          { who:'B', say:'Perché voglio ____.', hint:'Di tu motivo real.' }
        ],
        explain:'Practicar su motivación real en italiano es útil y motivador: conecta el idioma con su proyecto de vida.' }
    ],

    'a2-u8': [
      { id:'a2u8-1', type:'listen_choice', kicker:'Repaso', prompt:'Escucha y elige.', tts:'Ieri sono andato al mercato e ho comprato la frutta.', options:['Ayer fue al mercado y compró fruta.', 'Ayer fue al médico y compró medicina.', 'Mañana irá al mercado.'], answer:0, explain:'Repaso A2: passato prossimo con essere (sono andato) y con avere (ho comprato).' },
      { id:'a2u8-2', type:'fill', kicker:'Repaso', prompt:'Completa: \"Vorrei ___ una camera per due notti.\"', answer:['prenotare'], hint:'Reservar.', explain:'Repaso viaje: \"prenotare\" = reservar. \"Vorrei + infinitivo\" para pedir con cortesía.' },
      { id:'a2u8-3', type:'choice', kicker:'Repaso', prompt:'¿Cuál frase es correcta?', options:['Non mi sento bene, ho la febbre.', 'Non mi sento bene, sono la febbre.', 'Non mi sento bene, faccio la febbre.'], answer:0, explain:'Repaso salud: \"avere la febbre\" = tener fiebre. Muchas condiciones usan avere.' },
      { id:'a2u8-4', type:'order', kicker:'Repaso', prompt:'Ordena: \"Tenemos que llamar al técnico\".', words:['tecnico.','chiamare','Dobbiamo','il'], answer:['Dobbiamo','chiamare','il','tecnico.'], explain:'Repaso casa/servicios: \"dovere + infinitivo\" para obligación/necesidad.' },
      { id:'a2u8-5', type:'match', kicker:'Repaso', prompt:'Une la situación con la frase útil.', pairs:[
        {it:'In farmacia', es:'Ha qualcosa per il mal di gola?'},
        {it:'In hotel', es:'Ho una prenotazione a nome di...'},
        {it:'In casa', es:'C\'è un problema con la caldaia.'},
        {it:'Al lavoro', es:'Mi piacerebbe lavorare qui.'}
      ], explain:'Frases útiles de A2 por contexto. Reconocer la situación te ayuda a elegir la frase correcta.' },
      { id:'a2u8-6', type:'choice', kicker:'Repaso', prompt:'\"Lavoro qui ___ due anni.\"', options:['da', 'tra', 'fa'], answer:0, explain:'\"Da\" = desde hace (acción que continúa). \"Fa\" = hace (momento pasado). \"Tra/fra\" = dentro de (futuro).' },
      { id:'a2u8-7', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y comprende.', tts:"Scusi, c'è un problema nella camera. L'acqua calda non funziona.", options:['Hay un problema en la habitación: no funciona el agua caliente.', 'Hay un problema en la cocina: no funciona la luz.', 'Quiere cambiar de habitación por el precio.'], answer:0, explain:"Repaso: problema en alojamiento. 'Acqua calda' = agua caliente. 'Non funziona' = no funciona." },
      { id:'a2u8-8', type:'dialogue', kicker:'Escena final A2', prompt:'Lee esta escena en Italia.', lines:[
        {side:'left', speaker:'A', it:'Ciao! Come va? Sei arrivato/a bene?', es:'¡Hola! ¿Cómo va? ¿Llegaste bien?'},
        {side:'right', speaker:'B', it:'Sì, sono arrivato/a ieri. Ma c\'è un problema in casa.', es:'Sí, llegué ayer. Pero hay un problema en casa.'},
        {side:'left', speaker:'A', it:'Che cosa è successo?', es:'¿Qué pasó?'},
        {side:'right', speaker:'B', it:'Non funziona la caldaia. Devo chiamare un tecnico.', es:'No funciona la caldera. Tengo que llamar a un técnico.'}
      ], explain:'Esta escena mezcla pasado, descripción de problema y necesidad. Es el tipo de situación real de A2.' },
      { id:'a2u8-9', type:'speak', kicker:'Habla', prompt:'Di una frase útil para vivir en Italia.', target:'Ho una prenotazione, ma c\'è un problema.', translation:'Tengo una reserva, pero hay un problema.', explain:'Frase flexible: sirve en hotel, restaurante o servicios. Puedes adaptarla a muchas situaciones.' },
      { id:'a2u8-10', type:'roleplay', kicker:'Cierre A2 en pareja', prompt:'Escena: primer mes en Italia', scene:'Inventen una escena realista: llegar a Italia, resolver un problema y hacer un plan.',
        turns:[
          { who:'A', say:'Quando sei arrivato/a?', hint:'Pregunta por la llegada.' },
          { who:'B', say:'Sono arrivato/a ____. Ho già fatto ____.', hint:'Responde con pasado.' },
          { who:'A', say:'C\'è un problema? Cosa dobbiamo fare?', hint:'Pregunta por un problema.' },
          { who:'B', say:'Dobbiamo ____. Poi possiamo ____.', hint:'Propón una solución y un plan.' }
        ],
        explain:'¡Cierre de A2! Si pueden sostener esta escena, ya tienen herramientas útiles para situaciones reales. La próxima meta es B1: más detalle, opiniones y experiencias.' }
    ],

    'b1-u1': [
      { id:'b1u1-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha la opinión y elige el sentido.', tts:"Secondo me, vivere in un'altra città è difficile ma interessante.", options:['Le parece difícil pero interesante vivir en otra ciudad.', 'Le parece fácil y aburrido vivir en otra ciudad.', 'No quiere vivir en otra ciudad.'], answer:0, explain:'"Secondo me" = en mi opinión / según yo. Es una forma muy útil para opinar sin sonar absoluto.' },
      { id:'b1u1-2', type:'choice', kicker:'Gramática', prompt:'Elige la opción más natural para dar una opinión suave.', options:['Secondo me, è una buona idea.', 'Tu sei sbagliato, è una buona idea.', 'È una buona idea e basta.'], answer:0, explain:'En italiano, suavizar opiniones ayuda: "Secondo me...", "Penso che...", "Forse...". Decir "sei sbagliato" suena fuerte.' },
      { id:'b1u1-3', type:'match', kicker:'Empareja', prompt:'Une la expresión con su función.', pairs:[
        {it:'Penso che...', es:'Creo que... (opinión)'},
        {it:'Sono d\'accordo', es:'Estoy de acuerdo'},
        {it:'Non sono d\'accordo', es:'No estoy de acuerdo'},
        {it:'Dipende', es:'Depende'}
      ], explain:'Estas frases te permiten participar en una conversación real: opinar, estar de acuerdo o discrepar con respeto.' },
      { id:'b1u1-4', type:'order', kicker:'Ordena', prompt:'Ordena la frase: "Creo que es importante estudiar cada día".', words:['che','importante','Penso','ogni','studiare','sia','giorno.'], answer:['Penso','che','sia','importante','studiare','ogni','giorno.'], explain:'"Penso che..." puede ir seguido de subjuntivo ("sia") en italiano estándar. En B1 es importante reconocerlo; en habla informal a veces se usa indicativo, pero aquí practicamos la forma cuidada.' },
      { id:'b1u1-5', type:'fill', kicker:'Completa', prompt:'Completa: "___ me, questo quartiere è molto tranquillo." (En mi opinión...)', answer:['Secondo'], hint:'Expresión para opinar.', explain:'"Secondo me" = en mi opinión. También: "Per me..." (más coloquial).' },
      { id:'b1u1-6', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige la reacción.', tts:"Preferisco vivere in città perché ci sono più servizi.", options:['Prefiere vivir en la ciudad porque hay más servicios.', 'Prefiere vivir en el campo porque es tranquilo.', 'No le gusta la ciudad.'], answer:0, explain:'"Preferisco..." = prefiero. "Perché" = porque. "Ci sono più servizi" = hay más servicios.' },
      { id:'b1u1-7', type:'choice', kicker:'Conector', prompt:'Quieres dar una razón. ¿Qué palabra usas?', options:['perché', 'ma', 'oppure'], answer:0, explain:'"Perché" = porque (razón). "Ma" = pero (contraste). "Oppure" = o / o bien (alternativa).' },
      { id:'b1u1-8', type:'dialogue', kicker:'Mini diálogo', prompt:'Opiniones sobre dónde vivir.', lines:[
        {side:'left', speaker:'A', it:"Preferisci vivere in città o in campagna?", es:'¿Prefieres vivir en la ciudad o en el campo?'},
        {side:'right', speaker:'B', it:"Secondo me, in città è meglio perché ci sono più opportunità.", es:'En mi opinión, en la ciudad es mejor porque hay más oportunidades.'},
        {side:'left', speaker:'A', it:"Capisco, ma per me la campagna è più tranquilla.", es:'Entiendo, pero para mí el campo es más tranquilo.'},
        {side:'right', speaker:'B', it:"Dipende da cosa cerchi.", es:'Depende de lo que busques.'}
      ], explain:'Conversación real: preguntar preferencia, opinar, contrastar ("ma per me...") y cerrar con "dipende".' },
      { id:'b1u1-9', type:'speak', kicker:'Habla', prompt:'Da tu opinión.', target:"Secondo me, imparare l'italiano è importante perché voglio vivere in Italia.", translation:'En mi opinión, aprender italiano es importante porque quiero vivir en Italia.', explain:'Personaliza la razón. Lo importante es la estructura: opinión + razón.' },
      { id:'b1u1-10', type:'roleplay', kicker:'Pareja', prompt:'¿Ciudad o pueblo?', scene:'Hablen de dónde les gustaría vivir en Italia. No hace falta estar de acuerdo.',
        turns:[
          { who:'A', say:"Secondo me, è meglio vivere in ____. Perché ____.", hint:'Da una opinión y una razón.' },
          { who:'B', say:"Capisco, ma io preferisco ____.", hint:'Responde con respeto y da otra preferencia.' },
          { who:'A', say:"Sei d'accordo su ____?", hint:'Busca un punto en común.' },
          { who:'B', say:"Sì, su questo sono d'accordo.", hint:'Encuentra acuerdo parcial.' }
        ],
        explain:'En B1 no se trata de hablar perfecto, sino de sostener una opinión y responder al otro con claridad.' }
    ],

    'b1-u2': [
      { id:'b1u2-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige qué pasó.', tts:"Mentre cucinavo, è arrivato un messaggio.", options:['Mientras cocinaba, llegó un mensaje.', 'Cocinó y después escribió un mensaje.', 'Llegó un mensaje y salió.'], answer:0, explain:'"Mentre" = mientras. El imperfecto ("cucinavo") describe una acción en curso; el passato prossimo ("è arrivato") marca un evento que ocurrió.' },
      { id:'b1u2-2', type:'choice', kicker:'Gramática', prompt:'Elige la mejor opción: "Quando ero piccolo, ___ in un paese piccolo."', options:['vivevo', 'ho vissuto', 'vivo'], answer:0, explain:'Para hábitos/descripciones en el pasado se usa el imperfetto: "vivevo" (vivía). "Ho vissuto" se usaría para un periodo terminado con otro matiz.' },
      { id:'b1u2-3', type:'match', kicker:'Empareja', prompt:'Une la forma con su uso típico.', pairs:[
        {it:'Passato prossimo', es:'acción terminada / evento'},
        {it:'Imperfetto', es:'hábito / descripción en pasado'},
        {it:'Mentre', es:'mientras (acción en curso)'},
        {it:'All\'improvviso', es:'de repente (evento)'}
      ], explain:'Passato prossimo + imperfetto juntos cuentan historias: fondo (imperfetto) + evento (passato prossimo). Esta es una habilidad clave de B1.' },
      { id:'b1u2-4', type:'fill', kicker:'Completa', prompt:'Completa: "Ieri ___ molto stanco, quindi sono rimasto a casa." (estaba)', answer:['ero'], hint:'Imperfetto de essere, io.', explain:'"Ero" = estaba/era (yo). Imperfecto de essere: ero, eri, era, eravamo, eravate, erano.' },
      { id:'b1u2-5', type:'order', kicker:'Ordena', prompt:'Ordena la historia: "Estaba lloviendo, así que tomé el autobús".', words:['l\'autobus.','quindi','Pioveva,','ho','preso'], answer:['Pioveva,','quindi','ho','preso','l\'autobus.'], explain:'Fondo: "Pioveva" (llovía). Consecuencia/acción: "ho preso l\'autobus". "Quindi" = así que/por eso.' },
      { id:'b1u2-6', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige.', tts:"Quando abitavo in Spagna, studiavo inglese ogni settimana.", options:['Cuando vivía en España, estudiaba inglés cada semana.', 'Cuando vivió en España, estudió inglés una vez.', 'Vive en España y estudia inglés.'], answer:0, explain:'Dos hábitos en el pasado: "abitavo", "studiavo" (imperfetto). "Ogni settimana" refuerza la idea de hábito.' },
      { id:'b1u2-7', type:'choice', kicker:'Conector', prompt:'Quieres contar una secuencia: primero desayuné, ___ salí.', options:['poi', 'perché', 'mentre'], answer:0, explain:'"Poi" = luego/después. "Prima" = antes/primero. "Mentre" = mientras. Para secuencias: prima, poi, dopo, alla fine.' },
      { id:'b1u2-8', type:'dialogue', kicker:'Mini diálogo', prompt:'Contando un recuerdo.', lines:[
        {side:'left', speaker:'A', it:"Com'era la tua prima settimana qui?", es:'¿Cómo fue tu primera semana aquí?'},
        {side:'right', speaker:'B', it:"All'inizio ero un po' nervoso, ma poi ho conosciuto persone gentili.", es:'Al principio estaba un poco nervioso, pero luego conocí gente amable.'},
        {side:'left', speaker:'A', it:"Che bello! E cosa hai fatto il primo giorno?", es:'¡Qué lindo! ¿Y qué hiciste el primer día?'},
        {side:'right', speaker:'B', it:"Ho visitato il quartiere e ho preso un caffè in un bar.", es:'Visité el barrio y tomé un café en un bar.'}
      ], explain:'Mezcla natural: "ero nervoso" (estado/descripción) + "ho conosciuto / ho visitato / ho preso" (eventos).' },
      { id:'b1u2-9', type:'speak', kicker:'Habla', prompt:'Cuenta un recuerdo corto.', target:"Quando ero bambino, giocavo sempre fuori. Un giorno ho conosciuto un amico speciale.", translation:'Cuando era niño, jugaba siempre afuera. Un día conocí a un amigo especial.', explain:'No importa si no es perfecto. Intenta combinar una descripción/hábito (imperfetto) con un evento (passato prossimo).' },
      { id:'b1u2-10', type:'roleplay', kicker:'Pareja', prompt:'Una anécdota real', scene:'Cuéntense una anécdota real corta (un viaje, un problema, un día especial).',
        turns:[
          { who:'A', say:'Ti ricordi quando ____?', hint:'Abre con un recuerdo.' },
          { who:'B', say:'Sì! Era ____, e poi è successo ____.', hint:'Describe el contexto y un evento.' },
          { who:'A', say:'E come ti sei sentito/a?', hint:'Pregunta cómo se sintió.' },
          { who:'B', say:'Mi sono sentito/a ____.', hint:'Responde con una emoción.' }
        ],
        explain:'Las anécdotas personales son ideales para practicar pasado. La pareja puede ayudar completando palabras.' }
    ],

    'b1-u3': [
      { id:'b1u3-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige el plan.', tts:"L'anno prossimo vorremmo trasferirci in Italia.", options:['El año próximo querrían mudarse a Italia.', 'El año pasado se mudaron a Italia.', 'Quieren viajar a Italia mañana.'], answer:0, explain:'"L\'anno prossimo" = el año próximo. "Vorremmo" (condizionale) = querríamos. "Trasferirci" = mudarnos.' },
      { id:'b1u3-2', type:'match', kicker:'Empareja', prompt:'Une la expresión con su significado.', pairs:[
        {it:'vorrei', es:'querría / me gustaría'},
        {it:'devo', es:'tengo que / debo'},
        {it:'spero di', es:'espero...'},
        {it:'ho intenzione di', es:'tengo la intención de'}
      ], explain:'Estas expresiones sirven para hablar de planes con distintos grados: deseo, obligación, esperanza, intención.' },
      { id:'b1u3-3', type:'choice', kicker:'Gramática', prompt:'Completa: "Se avrò tempo, ___ italiano ogni giorno."', options:['studierò', 'studio', 'studiavo'], answer:0, explain:'Futuro semplice: "studierò" (estudiaré). Con "Se..." (si) se puede usar futuro para un plan real: "Se avrò tempo, studierò".' },
      { id:'b1u3-4', type:'fill', kicker:'Completa', prompt:'Completa: "___ imparare bene l\'italiano." (Espero aprender bien el italiano)', answer:['Spero di','spero di'], hint:'Espero...', explain:'"Spero di + infinitivo" cuando el sujeto es el mismo. "Spero di imparare..." = espero aprender...' },
      { id:'b1u3-5', type:'order', kicker:'Ordena', prompt:'Ordena: "Quiero mejorar mi pronunciación este año".', words:['migliorare','anno.','la','Voglio','questo','pronuncia','mia'], answer:['Voglio','migliorare','la','mia','pronuncia','questo','anno.'], explain:'"Migliorare" = mejorar. "Quest\'anno" = este año. Plan concreto + objetivo claro.' },
      { id:'b1u3-6', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige.', tts:"Prima devo finire il corso, poi cercherò lavoro.", options:['Primero tiene que terminar el curso, luego buscará trabajo.', 'Primero buscará trabajo, luego terminará el curso.', 'Terminó el curso y ya encontró trabajo.'], answer:0, explain:'Secuencia de planes: "Prima devo..." + "poi cercherò...". "Cercherò" = buscaré (futuro de cercare).' },
      { id:'b1u3-7', type:'choice', kicker:'Consejo', prompt:'Tu pareja quiere practicar más. Le dices:', options:['Potremmo studiare insieme ogni sera.', 'Dovevi studiare ieri.', 'Ho studiato ieri.'], answer:0, explain:'"Potremmo..." = podríamos... (condizionale) es una sugerencia amable. Muy útil para planear en pareja.' },
      { id:'b1u3-8', type:'dialogue', kicker:'Mini diálogo', prompt:'Planes para el futuro.', lines:[
        {side:'left', speaker:'A', it:"Quali sono i tuoi progetti per il futuro?", es:'¿Cuáles son tus proyectos para el futuro?'},
        {side:'right', speaker:'B', it:"Vorrei vivere in Italia e trovare un buon lavoro.", es:'Me gustaría vivir en Italia y encontrar un buen trabajo.'},
        {side:'left', speaker:'A', it:"Che bello. E cosa farai quest'anno per prepararti?", es:'Qué lindo. ¿Y qué harás este año para prepararte?'},
        {side:'right', speaker:'B', it:"Studierò italiano ogni settimana e farò più pratica.", es:'Estudiaré italiano cada semana y practicaré más.'}
      ], explain:'Diferencia útil: "vorrei" (deseo) + "farò/studierò" (plan concreto). Un buen plan mezcla ambos.' },
      { id:'b1u3-9', type:'speak', kicker:'Habla', prompt:'Di un plan real.', target:"Quest'anno studierò italiano con il mio compagno/la mia compagna.", translation:'Este año estudiaré italiano con mi compañero/compañera.', explain:'Adapta la frase a su situación real. Decir planes en voz alta ayuda a comprometerse.' },
      { id:'b1u3-10', type:'roleplay', kicker:'Pareja', prompt:'Nuestro plan para Italia', scene:'Hagan un plan realista de 3 pasos para acercarse a su objetivo de vivir en Italia.',
        turns:[
          { who:'A', say:'Qual è il nostro obiettivo quest\'anno?', hint:'Pregunta por el objetivo.' },
          { who:'B', say:'Il nostro obiettivo è ____.', hint:'Definan un objetivo.' },
          { who:'A', say:'Cosa faremo ogni settimana?', hint:'Propón una acción concreta.' },
          { who:'B', say:'Potremmo ____ e anche ____.', hint:'Propón dos acciones.' }
        ],
        explain:'Este ejercicio conecta idioma y vida real. Un buen objetivo es pequeño y constante (ej. 2 sesiones cortas + 1 conversación en pareja).' }
    ],

    'b1-u4': [
      { id:'b1u4-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige la idea principal.', tts:"Sto cercando un lavoro migliore, ma voglio anche avere più tempo libero.", options:['Busca un trabajo mejor, pero también quiere más tiempo libre.', 'Quiere trabajar más horas para ganar más.', 'Dejó su trabajo y no quiere otro.'], answer:0, explain:'"Sto cercando..." = estoy buscando... "Migliore" = mejor. "Avere più tempo libero" = tener más tiempo libre.' },
      { id:'b1u4-2', type:'match', kicker:'Empareja', prompt:'Une la palabra con su significado.', pairs:[
        {it:'il colloquio', es:'la entrevista'},
        {it:'lo stipendio', es:'el sueldo'},
        {it:'l\'orario', es:'el horario'},
        {it:'l\'esperienza', es:'la experiencia'}
      ], explain:'Vocabulario útil para hablar de trabajo en Italia. "Colloquio di lavoro" = entrevista de trabajo.' },
      { id:'b1u4-3', type:'choice', kicker:'Gramática', prompt:'Elige la forma correcta: "Se trovassi un buon lavoro, ___ in Italia."', options:['mi trasferirei', 'mi trasferisco', 'mi sono trasferito'], answer:0, explain:'Hipótesis con "se + imperfetto, condizionale": "Se trovassi..., mi trasferirei...". Es una hipótesis posible/imaginada, no un plan seguro.' },
      { id:'b1u4-4', type:'fill', kicker:'Completa', prompt:'Completa: "Se avessi più tempo, ___ di più." (estudiaría)', answer:['studerei'], hint:'Condizionale de studiare, io.', explain:'"Studerei" = estudiaría. Condizionale: vorrei, potrei, dovrei, studierei... útil para deseos e hipótesis.' },
      { id:'b1u4-5', type:'order', kicker:'Ordena', prompt:'Ordena: "Querría un trabajo con un buen horario".', words:['un','buon','con','lavoro','Vorrei','un','orario.'], answer:['Vorrei','un','lavoro','con','un','buon','orario.'], explain:'"Vorrei..." suaviza el deseo. Nota: aquí se usa "un buon orario" (buon antes de sustantivo masculino).' },
      { id:'b1u4-6', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y responde mentalmente: ¿qué hace?', tts:"Ho mandato il curriculum e aspetto una risposta.", options:['Envió el currículum y espera una respuesta.', 'Tiene una entrevista mañana.', 'Empezó un trabajo nuevo.'], answer:0, explain:'"Ho mandato/inviato il curriculum" = envié el CV. "Aspetto una risposta" = espero una respuesta.' },
      { id:'b1u4-7', type:'choice', kicker:'Registro', prompt:'En una entrevista, ¿qué frase es más adecuada?', options:['Sono motivato/a e imparo in fretta.', 'Dammi questo lavoro, dai.', 'Non so fare niente.'], answer:0, explain:'En entrevistas conviene ser claro y positivo, sin exagerar: "Sono motivato/a", "imparo in fretta", "ho esperienza in...".' },
      { id:'b1u4-8', type:'dialogue', kicker:'Mini diálogo', prompt:'Hablando de trabajo.', lines:[
        {side:'left', speaker:'A', it:"Che tipo di lavoro ti piacerebbe fare?", es:'¿Qué tipo de trabajo te gustaría hacer?'},
        {side:'right', speaker:'B', it:"Mi piacerebbe lavorare in un ambiente tranquillo.", es:'Me gustaría trabajar en un ambiente tranquilo.'},
        {side:'left', speaker:'A', it:"E cosa è importante per te?", es:'¿Y qué es importante para ti?'},
        {side:'right', speaker:'B', it:"Per me è importante l'orario e anche lo stipendio.", es:'Para mí son importantes el horario y también el sueldo.'}
      ], explain:'Para hablar de preferencias laborales: "Mi piacerebbe...", "Per me è importante...".' },
      { id:'b1u4-9', type:'speak', kicker:'Habla', prompt:'Di qué trabajo te gustaría.', target:"Mi piacerebbe trovare un buon lavoro in Italia.", translation:'Me gustaría encontrar un buen trabajo en Italia.', explain:'Puedes cambiar "un buon lavoro" por algo más específico: in un ristorante, in un ufficio, come insegnante...' },
      { id:'b1u4-10', type:'roleplay', kicker:'Pareja', prompt:'Plan profesional', scene:'Hablen de qué trabajo les gustaría tener en Italia y qué necesitan para lograrlo.',
        turns:[
          { who:'A', say:"Che lavoro ti piacerebbe fare in Italia?", hint:'Pregunta.' },
          { who:'B', say:"Mi piacerebbe ____. E tu?", hint:'Responde con un deseo.' },
          { who:'A', say:"Io vorrei ____. Cosa dobbiamo migliorare?", hint:'Responde y pregunta qué mejorar.' },
          { who:'B', say:"Dobbiamo migliorare il nostro italiano e ____. ", hint:'Propón una acción.' }
        ],
        explain:'Conectar el idioma con un objetivo laboral real aumenta la motivación. Sean concretos.' }
    ],

    'b1-u5': [
      { id:'b1u5-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha la noticia y elige el resumen.', tts:"Secondo le notizie, domani ci sarà uno sciopero dei treni.", options:['Mañana habrá una huelga de trenes.', 'Mañana habrá un nuevo tren.', 'Mañana no habrá noticias.'], answer:0, explain:'"Sciopero" = huelga. "Secondo le notizie" = según las noticias. Resumir significa decir lo esencial.' },
      { id:'b1u5-2', type:'match', kicker:'Empareja', prompt:'Une la palabra con su significado.', pairs:[
        {it:'le notizie', es:'las noticias'},
        {it:'il giornale', es:'el periódico'},
        {it:'l\'intervista', es:'la entrevista'},
        {it:'la pubblicità', es:'la publicidad'}
      ], explain:'Vocabulario básico de medios. "Notizia" es una noticia concreta; "notizie" en general.' },
      { id:'b1u5-3', type:'choice', kicker:'Comprensión', prompt:'Al resumir una noticia, lo más útil es decir...', options:['la idea principal y un dato importante.', 'todas las palabras exactas.', 'solo tu opinión.'], answer:0, explain:'Un buen resumen B1: idea principal + 1-2 datos clave. No hace falta repetir todo ni dar solo opinión.' },
      { id:'b1u5-4', type:'order', kicker:'Ordena', prompt:'Ordena el resumen: "Han dicho que mañana lloverá".', words:['che','detto','pioverà.','Hanno','domani'], answer:['Hanno','detto','che','domani','pioverà.'], explain:'"Hanno detto che..." = han dicho que... Es una forma simple de discurso referido (reportar lo que alguien dijo).' },
      { id:'b1u5-5', type:'fill', kicker:'Completa', prompt:'Completa: "Ho letto ___ notizia interessante." (una)', answer:['una'], hint:'Artículo femenino singular.', explain:'"Notizia" es femenino: una notizia. "Ho letto..." = leí/he leído.' },
      { id:'b1u5-6', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige la opinión.', tts:"Penso che questa notizia sia importante, ma non so se è completa.", options:['Piensa que es importante, pero no sabe si está completa.', 'Piensa que no es importante.', 'Está seguro de que es falsa.'], answer:0, explain:'Opinar sobre una noticia: "Penso che..." + duda prudente "non so se...". Es útil no afirmar de más.' },
      { id:'b1u5-7', type:'choice', kicker:'Fuente', prompt:'Antes de compartir una noticia, es mejor...', options:['verificar la fuente.', 'compartirla rápido.', 'leer solo el título.'], answer:0, explain:'Comprensión crítica (también en italiano): "verificare la fonte" = verificar la fuente. Útil para conversaciones reales.' },
      { id:'b1u5-8', type:'dialogue', kicker:'Mini diálogo', prompt:'Comentando una noticia.', lines:[
        {side:'left', speaker:'A', it:"Hai letto questa notizia?", es:'¿Leíste esta noticia?'},
        {side:'right', speaker:'B', it:"Sì, dice che ci sarà uno sciopero domani.", es:'Sí, dice que mañana habrá una huelga.'},
        {side:'left', speaker:'A', it:"Davvero? Allora dobbiamo cambiare programma.", es:'¿En serio? Entonces tenemos que cambiar el plan.'},
        {side:'right', speaker:'B', it:"Sì, controlliamo gli orari.", es:'Sí, revisemos los horarios.'}
      ], explain:'Reportar + reaccionar + decidir: una secuencia natural en la vida real.' },
      { id:'b1u5-9', type:'speak', kicker:'Habla', prompt:'Resume en una frase.', target:"Ho letto che domani ci sarà uno sciopero.", translation:'Leí que mañana habrá una huelga.', explain:'Frase modelo para reportar información: "Ho letto che..." / "Ho sentito che..." / "Hanno detto che...".' },
      { id:'b1u5-10', type:'roleplay', kicker:'Pareja', prompt:'Noticia útil', scene:'Uno cuenta una noticia corta (real o inventada). El otro la resume y da una opinión.',
        turns:[
          { who:'A', say:"Hai sentito questa notizia? Dicono che ____.", hint:'Cuenta una noticia corta.' },
          { who:'B', say:"Quindi, in breve, ____.", hint:'Resume lo esencial.' },
          { who:'A', say:"Cosa ne pensi?", hint:'Pide opinión.' },
          { who:'B', say:"Secondo me ____.", hint:'Da una opinión breve.' }
        ],
        explain:'Este ejercicio entrena escucha activa y resumen, útil para B1 y para la vida real.' }
    ],

    'b1-u6': [
      { id:'b1u6-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige qué siente.', tts:"Mi sono arrabbiato perché non mi hai ascoltato.", options:['Está enojado porque no lo escucharon.', 'Está contento porque hablaron mucho.', 'Está cansado porque trabajó mucho.'], answer:0, explain:'"Arrabbiato/a" = enojado/a. "Mi sono arrabbiato" (passato prossimo reflexivo). Expresar emociones con calma es importante.' },
      { id:'b1u6-2', type:'match', kicker:'Empareja', prompt:'Une la emoción con su significado.', pairs:[
        {it:'felice', es:'feliz'},
        {it:'nervoso/a', es:'nervioso/a'},
        {it:'deluso/a', es:'decepcionado/a'},
        {it:'preoccupato/a', es:'preocupado/a'}
      ], explain:'Vocabulario emocional para conversaciones reales en pareja. Los adjetivos cambian por género: nervoso/nervosa.' },
      { id:'b1u6-3', type:'choice', kicker:'Comunicación', prompt:'Quieres resolver un malentendido con respeto. ¿Qué dices?', options:['Mi dispiace, possiamo parlarne?', 'È sempre colpa tua.', 'Non voglio parlare mai.'], answer:0, explain:'"Mi dispiace" (lo siento) y "Possiamo parlarne?" (¿podemos hablarlo?) abren el diálogo. Acusar cierra la conversación.' },
      { id:'b1u6-4', type:'fill', kicker:'Completa', prompt:'Completa: "Quando dici così, mi ___ triste." (me siento)', answer:['sento'], hint:'Verbo sentirsi, io.', explain:'"Sentirsi" = sentirse. "Mi sento triste/stanco/felice". Hablar de cómo te sientes es más claro que acusar.' },
      { id:'b1u6-5', type:'order', kicker:'Ordena', prompt:'Ordena: "No quería hacerte daño".', words:['male.','farti','volevo','Non'], answer:['Non','volevo','farti','male.'], explain:'"Non volevo farti male" = no quería hacerte daño. "Farti" = fare + ti. Frase útil para reparar un malentendido.' },
      { id:'b1u6-6', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige la mejor respuesta.', tts:"Scusa, hai ragione. Possiamo riprovare?", options:['Disculpa, tienes razón. ¿Podemos intentarlo de nuevo?', 'No me importa.', 'Es tu problema.'], answer:0, explain:'"Hai ragione" = tienes razón. "Possiamo riprovare?" = ¿podemos intentarlo de nuevo? Reparar es una habilidad comunicativa.' },
      { id:'b1u6-7', type:'choice', kicker:'Subjuntivo útil', prompt:'Completa: "È importante che noi ___ con calma."', options:['parliamo', 'parliate bene ieri', 'parlato'], answer:0, explain:'"È importante che..." va seguido de subjuntivo. Aquí usamos una forma práctica de reconocimiento: "parliamo" (presente). No hace falta dominar todo el subjuntivo ahora, pero sí reconocer esta estructura.' },
      { id:'b1u6-8', type:'dialogue', kicker:'Mini diálogo', prompt:'Un malentendido en pareja.', lines:[
        {side:'left', speaker:'A', it:"Mi sono sentito/a ignorato/a ieri.", es:'Ayer me sentí ignorado/a.'},
        {side:'right', speaker:'B', it:"Mi dispiace, non era mia intenzione.", es:'Lo siento, no era mi intención.'},
        {side:'left', speaker:'A', it:"Possiamo parlarne con calma?", es:'¿Podemos hablarlo con calma?'},
        {side:'right', speaker:'B', it:"Certo. È importante che ci ascoltiamo.", es:'Claro. Es importante que nos escuchemos.'}
      ], explain:'Estructura útil: expresar sentimiento + disculpa + propuesta + acuerdo. Más eficaz que acusar.' },
      { id:'b1u6-9', type:'speak', kicker:'Habla', prompt:'Expresa un sentimiento con respeto.', target:"Mi sento un po' nervoso, ma voglio parlarne con te.", translation:'Me siento un poco nervioso, pero quiero hablarlo contigo.', explain:'"Parlarne" = hablar de eso. Esta frase es suave y honesta; funciona bien en pareja.' },
      { id:'b1u6-10', type:'roleplay', kicker:'Pareja', prompt:'Resolver un malentendido', scene:'Inventen un malentendido pequeño (o usen uno real leve) y practiquen resolverlo en italiano.',
        turns:[
          { who:'A', say:"Quando è successo ____, mi sono sentito/a ____.", hint:'Describe la situación y tu emoción.' },
          { who:'B', say:"Mi dispiace. Non volevo ____. ", hint:'Pide disculpas y aclara intención.' },
          { who:'A', say:"Grazie. Possiamo ____ la prossima volta?", hint:'Propón una mejora.' },
          { who:'B', say:"Sì, sono d'accordo.", hint:'Acepta el acuerdo.' }
        ],
        explain:'Practicar esto en italiano puede sentirse raro, pero es muy útil: lenguaje real + relación real.' }
    ],

    'b1-u7': [
      { id:'b1u7-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha el consejo.', tts:"Se fossi in te, studierei un po' ogni giorno.", options:['Si fuera tú, estudiaría un poco cada día.', 'Si fuera tú, no estudiaría nunca.', 'Estudiaste mucho ayer.'], answer:0, explain:'"Se fossi in te..." = si yo fuera tú... (hipótesis/consejo). "Studierei" = estudiaría. Condizionale para consejos suaves.' },
      { id:'b1u7-2', type:'match', kicker:'Empareja', prompt:'Une la expresión con su uso.', pairs:[
        {it:'Dovresti...', es:'Deberías... (consejo)'},
        {it:'Potresti...', es:'Podrías... (sugerencia suave)'},
        {it:'Se fossi in te...', es:'Si yo fuera tú...'},
        {it:'Prova a...', es:'Intenta...'}
      ], explain:'Hay varias formas de aconsejar. "Potresti" es más suave que "dovresti".' },
      { id:'b1u7-3', type:'choice', kicker:'Gramática', prompt:'Completa: "Se avessi più soldi, ___ un viaggio."', options:['farei', 'faccio', 'ho fatto'], answer:0, explain:'Hipótesis irreal/posible: se + imperfetto congiuntivo ("avessi") + condizionale ("farei"). En B1 basta reconocer y usar modelos comunes.' },
      { id:'b1u7-4', type:'fill', kicker:'Completa', prompt:'Completa: "___ provare a parlare più lentamente." (Podrías)', answer:['Potresti'], hint:'Consejo suave.', explain:'"Potresti + infinito" = podrías... Sugerencia amable y útil en conversaciones.' },
      { id:'b1u7-5', type:'order', kicker:'Ordena', prompt:'Ordena el consejo: "Deberías descansar un poco".', words:['un','Dovresti','riposarti','po\'.'], answer:['Dovresti','riposarti','un','po\'.'], explain:'"Dovresti riposarti" = deberías descansar. "Un po\'" = un poco.' },
      { id:'b1u7-6', type:'listen_choice', kicker:'Escucha', prompt:'Escucha el problema y el consejo.', tts:"Sono stanco. — Dovresti dormire di più.", options:['Está cansado y le aconsejan dormir más.', 'Está enfermo y le aconsejan ir al médico.', 'Tiene hambre y le aconsejan comer.'], answer:0, explain:'Problema + consejo. "Dormire di più" = dormir más.' },
      { id:'b1u7-7', type:'choice', kicker:'Empatía', prompt:'Tu pareja dice "Sono nervoso per l\'esame". La mejor respuesta es:', options:['Capisco. Potresti fare una pausa e ripassare poco a poco.', 'Non è un problema, dai.', 'Studia e basta.'], answer:0, explain:'Primero empatía ("Capisco"), luego consejo concreto y suave. Esto es comunicación real, no solo gramática.' },
      { id:'b1u7-8', type:'dialogue', kicker:'Mini diálogo', prompt:'Pedir consejo.', lines:[
        {side:'left', speaker:'A', it:"Ho paura di parlare italiano con altre persone.", es:'Tengo miedo de hablar italiano con otras personas.'},
        {side:'right', speaker:'B', it:"Capisco. Se fossi in te, inizierei con frasi semplici.", es:'Entiendo. Si yo fuera tú, empezaría con frases simples.'},
        {side:'left', speaker:'A', it:"Buona idea. Potremmo praticare insieme.", es:'Buena idea. Podríamos practicar juntos.'},
        {side:'right', speaker:'B', it:"Certo! Prova a dirmi qualcosa adesso.", es:'¡Claro! Intenta decirme algo ahora.'}
      ], explain:'Consejo + aceptación + acción concreta. Perfecto para usar en pareja.' },
      { id:'b1u7-9', type:'speak', kicker:'Habla', prompt:'Da un consejo.', target:"Se fossi in te, parlerei italiano ogni giorno.", translation:'Si yo fuera tú, hablaría italiano cada día.', explain:'Modelo útil de hipótesis/consejo. Puedes cambiar la acción: studierei, ascolterei, guarderei un film...' },
      { id:'b1u7-10', type:'roleplay', kicker:'Pareja', prompt:'Consejos reales', scene:'Cada uno cuenta un problema pequeño (idioma, trabajo, rutina) y el otro da un consejo amable.',
        turns:[
          { who:'A', say:"Ultimamente ho questo problema: ____.", hint:'Cuenta un problema real.' },
          { who:'B', say:"Capisco. Se fossi in te, ____.", hint:'Da un consejo.' },
          { who:'A', say:"Grazie, è un buon consiglio. Potrei anche ____.", hint:'Acepta y añade una idea.' },
          { who:'B', say:"Perfetto. Proviamo insieme!", hint:'Cierra con apoyo.' }
        ],
        explain:'Pidan y den consejos reales sobre su aprendizaje de italiano. Así practican y mejoran su plan.' }
    ],

    'b1-u8': [
      { id:'b1u8-1', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige el problema.', tts:"Scusi, il mio volo è stato cancellato.", options:['Su vuelo fue cancelado.', 'Su vuelo llegó temprano.', 'Perdió la maleta en casa.'], answer:0, explain:'"Volo" = vuelo. "È stato cancellato" = fue cancelado. Frase clave para imprevistos de viaje.' },
      { id:'b1u8-2', type:'match', kicker:'Empareja', prompt:'Une la palabra con su significado.', pairs:[
        {it:'il ritardo', es:'el retraso'},
        {it:'la valigia', es:'la maleta'},
        {it:'il rimborso', es:'el reembolso'},
        {it:'il reclamo', es:'la reclamación/queja formal'}
      ], explain:'Vocabulario para resolver problemas de viaje. "Fare un reclamo" = hacer una reclamación.' },
      { id:'b1u8-3', type:'choice', kicker:'Gramática', prompt:'"Quando sono arrivato, il treno ___ già partito." (ya había salido)', options:['era', 'è', 'sarà'], answer:0, explain:'"Era già partito" introduce el trapassato prossimo (había + participio). Se usa para una acción anterior a otra acción pasada. Aquí solo reconocimiento básico.' },
      { id:'b1u8-4', type:'fill', kicker:'Completa', prompt:'Completa: "Vorrei fare un ___." (una reclamación)', answer:['reclamo'], hint:'Queja formal.', explain:'"Fare un reclamo" = presentar una queja/reclamación. Útil en aeropuertos, hoteles o tiendas.' },
      { id:'b1u8-5', type:'order', kicker:'Ordena', prompt:'Ordena: "Mi maleta no ha llegado".', words:['arrivata.','non','La','è','mia','valigia'], answer:['La','mia','valigia','non','è','arrivata.'], explain:'"Non è arrivata" = no ha llegado. Con "essere" el participio concuerda: arrivata (femenino).' },
      { id:'b1u8-6', type:'listen_choice', kicker:'Escucha', prompt:'Escucha y elige la solución.', tts:"Possiamo offrirle un altro volo domani mattina.", options:['Le ofrecen otro vuelo mañana por la mañana.', 'Le ofrecen un hotel en la playa.', 'Le ofrecen un reembolso inmediato en efectivo.'], answer:0, explain:'"Offrirle" = ofrecerle (formal). "Un altro volo" = otro vuelo. En problemas, escucha la solución propuesta.' },
      { id:'b1u8-7', type:'choice', kicker:'Reacción', prompt:'Quieres pedir una solución con educación. ¿Qué dices?', options:['C\'è un\'altra soluzione, per favore?', 'È inaccettabile, basta!', 'Non parlo.'], answer:0, explain:'Mantener la calma y pedir opciones ayuda: "C\'è un\'altra soluzione?" = ¿Hay otra solución? Puedes ser firme sin ser agresivo.' },
      { id:'b1u8-8', type:'dialogue', kicker:'Mini diálogo', prompt:'Un problema en el aeropuerto.', lines:[
        {side:'left', speaker:'Passeggero', it:"Scusi, il mio volo è in ritardo?", es:'Disculpe, ¿mi vuelo está retrasado?'},
        {side:'right', speaker:'Agente', it:"Sì, c'è un ritardo di due ore.", es:'Sí, hay un retraso de dos horas.'},
        {side:'left', speaker:'Passeggero', it:"Capisco. C'è un'alternativa?", es:'Entiendo. ¿Hay una alternativa?'},
        {side:'right', speaker:'Agente', it:"Possiamo offrirle un altro volo stasera.", es:'Podemos ofrecerle otro vuelo esta noche.'}
      ], explain:'Estructura útil: preguntar + entender + pedir alternativa. Mantén frases claras y cortas.' },
      { id:'b1u8-9', type:'speak', kicker:'Habla', prompt:'Explica un problema de viaje.', target:"Scusi, la mia valigia non è arrivata.", translation:'Disculpe, mi maleta no ha llegado.', explain:'Frase muy práctica. Cambia "valigia" por "volo/prenotazione" según el problema.' },
      { id:'b1u8-10', type:'roleplay', kicker:'Cierre B1 en pareja', prompt:'Imprevisto en Italia', scene:'Simulen un problema real (vuelo, hotel, maleta). Uno es cliente, otro empleado. Luego cambien.',
        turns:[
          { who:'A', say:"Scusi, c'è un problema: ____.", hint:'Explica el problema.' },
          { who:'B', say:"Mi dispiace. Può spiegarmi cosa è successo?", hint:'Pide detalles.' },
          { who:'A', say:"È successo quando ____. C'è una soluzione?", hint:'Da contexto y pide solución.' },
          { who:'B', say:"Sì, possiamo ____. Va bene?", hint:'Ofrece una solución.' }
        ],
        explain:'¡Cierre de B1! Ya pueden manejar más situaciones reales: opinar, contar, planear, aconsejar y resolver problemas. El siguiente paso (B2) requiere mucha práctica real fuera de la app.' }
    ]
  };
  // ---------- SRS (SM-2 simplified) ----------
  function ensureCard(profile, cardId, front, back) {
    if (!profile.srs[cardId]) {
      profile.srs[cardId] = {
        id: cardId, front, back,
        due: todayKey(),
        interval: 0, // days
        ease: 2.5,
        reps: 0,
        lapses: 0,
        lastGrade: null
      };
    }
    return profile.srs[cardId];
  }

  function gradeCard(card, grade) {
    // grade: 0=again, 3=hard, 4=good, 5=easy
    const now = new Date();
    if (grade < 3) {
      card.reps = 0;
      card.interval = 0;
      card.lapses = (card.lapses || 0) + 1;
      card.ease = Math.max(1.3, (card.ease || 2.5) - 0.2);
      // due today (review soon)
      card.due = todayKey();
    } else {
      if (card.reps === 0) card.interval = 1;
      else if (card.reps === 1) card.interval = 3;
      else card.interval = Math.round(card.interval * card.ease);
      card.reps += 1;
      // ease adjustment
      const delta = 0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02);
      card.ease = Math.max(1.3, (card.ease || 2.5) + delta);
      const due = new Date(now);
      due.setDate(due.getDate() + card.interval);
      card.due = due.getFullYear() + '-' + String(due.getMonth() + 1).padStart(2, '0') + '-' + String(due.getDate()).padStart(2, '0');
    }
    card.lastGrade = grade;
    card.lastReviewed = now.toISOString();
  }

  function getDueCards(profile, limit = 10) {
    const t = todayKey();
    return Object.values(profile.srs)
      .filter(c => c.due <= t)
      .sort((a, b) => (a.due > b.due ? 1 : -1))
      .slice(0, limit);
  }

  function seedSrsFromUnit(profile, unitId) {
    const exs = EXERCISES[unitId] || [];
    exs.forEach(ex => {
      // Create a card for key items (vocab/phrases)
      if (ex.type === 'listen_choice' || ex.type === 'choice' || ex.type === 'fill') {
        const front = ex.tts ? `Escucha/recuerda: "${ex.tts}"` : ex.prompt;
        let back = '';
        if (typeof ex.answer === 'number' && ex.options) back = ex.options[ex.answer];
        else if (Array.isArray(ex.answer)) back = ex.answer.join(' ');
        if (back) ensureCard(profile, `${unitId}::${ex.id}`, front, back);
      }
      if (ex.type === 'match' && ex.pairs) {
        ex.pairs.forEach((p, i) => {
          ensureCard(profile, `${unitId}::${ex.id}::${i}`, p.it, p.es);
        });
      }
      if (ex.type === 'order') {
        ensureCard(profile, `${unitId}::${ex.id}`, ex.prompt, ex.answer.join(' '));
      }
    });
  }
  // ---------- App state ----------
  let currentView = 'home';
  let currentLesson = null; // { unitId, index, answers, correct, total, hearts, startedAt, queue }
  let speechRecognition = null;
  let currentAudioUtterance = null;

  function getUnit(unitId) { return UNITS.find(u => u.id === unitId); }
  function getUnitExercises(unitId) { return EXERCISES[unitId] || []; }

  function getProfileUnitProgress(profile, unitId) {
    const exs = getUnitExercises(unitId);
    const total = exs.length || 0;
    const p = profile.unitProgress[unitId] || { completed: false, score: 0, stepsDone: 0, totalSteps: total, correct: 0 };
    return { ...p, totalSteps: total };
  }

  function isUnitUnlocked(profile, unitId) {
    const unit = getUnit(unitId);
    if (!unit || !unit.available) return false;
    // Find previous available unit in same level order
    const available = UNITS.filter(u => u.available);
    const idx = available.findIndex(u => u.id === unitId);
    if (idx <= 0) return true;
    const prev = available[idx - 1];
    const prevP = profile.unitProgress[prev.id];
    return !!(prevP && prevP.completed);
  }

  function getNextUnit(profile) {
    const available = UNITS.filter(u => u.available);
    for (const u of available) {
      const p = profile.unitProgress[u.id];
      if (!p || !p.completed) return u;
    }
    return available[available.length - 1] || available[0];
  }

  function getLevelProgress(profile, level) {
    const units = UNITS.filter(u => u.level === level && u.available);
    if (units.length === 0) return { done: 0, total: UNITS.filter(u => u.level === level).length, available: 0, pct: 0 };
    const done = units.filter(u => profile.unitProgress[u.id] && profile.unitProgress[u.id].completed).length;
    return { done, total: UNITS.filter(u => u.level === level).length, available: units.length, pct: Math.round((done / units.length) * 100) };
  }
  // ---------- Audio (TTS) ----------
  function canSpeak() { return 'speechSynthesis' in window; }
  function speakText(text, lang = 'it-IT') {
    if (!state.settings.audioEnabled) { showToast('El audio está desactivado en Ajustes.'); return; }
    if (!canSpeak()) { showToast('Tu navegador no tiene voz disponible. Usa la transcripción.'); return; }
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang;
      u.rate = 0.9;
      // Try to pick an Italian voice
      const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
      const itVoice = voices.find(v => /it[-_]/i.test(v.lang)) || voices.find(v => /ital/i.test(v.name));
      if (itVoice) u.voice = itVoice;
      currentAudioUtterance = u;
      window.speechSynthesis.speak(u);
    } catch (e) {
      console.warn('TTS error', e);
      showToast('No se pudo reproducir el audio.');
    }
  }

  // ---------- Speech recognition (STT) ----------
  function getSpeechRecognition() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    return SR;
  }
  function canRecognizeSpeech() { return !!getSpeechRecognition(); }

  function startRecognition(onResult, onError, onEnd) {
    const SR = getSpeechRecognition();
    if (!SR) { onError && onError('not-supported'); return null; }
    if (!state.settings.speechEnabled) { onError && onError('disabled'); return null; }
    try {
      const rec = new SR();
      rec.lang = 'it-IT';
      rec.interimResults = false;
      rec.maxAlternatives = 3;
      rec.onresult = (e) => {
        const results = [];
        for (let i = 0; i < e.results.length; i++) {
          for (let j = 0; j < e.results[i].length; j++) {
            results.push(e.results[i][j].transcript);
          }
        }
        onResult && onResult(results);
      };
      rec.onerror = (e) => { onError && onError(e.error || 'error'); };
      rec.onend = () => { onEnd && onEnd(); };
      rec.start();
      return rec;
    } catch (e) {
      onError && onError('error');
      return null;
    }
  }

  function scoreSpeech(expected, transcripts) {
    const exp = normalize(expected);
    if (!exp) return { ok: true, best: transcripts[0] || '' };
    let bestScore = 0;
    let best = transcripts[0] || '';
    transcripts.forEach(t => {
      const n = normalize(t);
      if (!n) return;
      // simple token overlap
      const expTokens = exp.split(' ').filter(Boolean);
      const gotTokens = n.split(' ').filter(Boolean);
      const setExp = new Set(expTokens);
      let hits = 0;
      gotTokens.forEach(tok => { if (setExp.has(tok)) hits++; });
      const score = hits / Math.max(expTokens.length, 1);
      const exact = n === exp ? 1 : 0;
      const final = Math.max(score, exact);
      if (final > bestScore) { bestScore = final; best = t; }
    });
    return { ok: bestScore >= 0.6, score: bestScore, best };
  }
  // ---------- UI helpers ----------
  function showToast(msg) {
    let el = $('#toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.style.position = 'fixed';
      el.style.left = '50%';
      el.style.bottom = 'calc(88px + env(safe-area-inset-bottom))';
      el.style.transform = 'translateX(-50%)';
      el.style.background = '#1F2A2E';
      el.style.color = '#fff';
      el.style.padding = '12px 16px';
      el.style.borderRadius = '12px';
      el.style.fontSize = '0.86rem';
      el.style.fontWeight = '600';
      el.style.boxShadow = '0 8px 20px rgba(0,0,0,0.18)';
      el.style.zIndex = '200';
      el.style.maxWidth = 'min(560px, calc(100vw - 40px))';
      el.style.textAlign = 'center';
      el.style.opacity = '0';
      el.style.transition = 'opacity 180ms ease';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.opacity = '1';
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.opacity = '0'; }, 2600);
  }

  function openModal(title, html) {
    $('#modalTitle').textContent = title;
    $('#modalContent').innerHTML = html;
    $('#modalOverlay').hidden = false;
    $('#modalOverlay').setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    $('#modalCloseBtn').focus();
  }
  function closeModal() {
    $('#modalOverlay').hidden = true;
    $('#modalOverlay').setAttribute('aria-hidden', 'true');
    if ($('#setupOverlay').hidden && $('#lessonOverlay').hidden) document.body.style.overflow = '';
  }

  function formatMinutes(min) {
    const h = Math.floor(min / 60);
    const m = min % 60;
    if (h <= 0) return `${m} min`;
    if (m === 0) return `${h} h`;
    return `${h} h ${m} min`;
  }
  // ---------- Rendering ----------
  function setView(view, opts = {}) {
    currentView = view;
    $$('.view').forEach(v => { v.hidden = v.dataset.view !== view; });
    $$('.nav-btn[data-nav]').forEach(btn => {
      const active = btn.dataset.nav === view;
      btn.classList.toggle('nav-active', active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    const titles = { home: 'Hoy', route: 'Ruta', couple: 'Pareja', profile: 'Perfil' };
    $('#topbarTitle').textContent = titles[view] || 'Passo a Passo';
    $('#topbarEyebrow').textContent = view === 'home' ? 'Passo a Passo' : 'Passo a Passo';
    $('#backBtn').hidden = true;
    if (!opts.preserveScroll) window.scrollTo({ top: 0, behavior: 'auto' });
    render();
  }

  function render() {
    if (!ensureProfiles()) {
      showSetup(true);
      return;
    }
    applySettings();
    renderTopbar();
    renderHome();
    renderRoute();
    renderCouple();
    renderProfile();
  }

  function renderTopbar() {
    const p = activeProfile();
    $('#profilePillName').textContent = p.name;
    const av = $('#avatarPill');
    av.textContent = initial(p.name);
    av.className = 'avatar ' + (p.color === 'b' ? 'avatar-b' : '');
  }

  function initial(name) {
    return (name || '?').trim().charAt(0).toUpperCase() || '?';
  }

  function renderHome() {
    const p = activeProfile();
    const next = getNextUnit(p);
    const due = getDueCards(p, 20);
    const up = getProfileUnitProgress(p, next.id);
    const pct = up.totalSteps > 0 ? Math.round((up.stepsDone / up.totalSteps) * 100) : 0;

    $('#greetingKicker').textContent = greeting();
    $('#greetingTitle').textContent = `${p.name}, un paso pequeño, juntos.`;
    $('#greetingText').textContent = due.length > 0
      ? `Tienes ${due.length} repaso${due.length === 1 ? '' : 's'} pendiente${due.length === 1 ? '' : 's'}. Unos minutos hoy valen más que una sesión larga de vez en cuando.`
      : 'Tu sesión de hoy mezcla algo nuevo y una práctica para usar italiano entre ustedes.';

    $('#statStreak').textContent = String(p.streak || 0);
    const coupleMinutes = getCoupleMinutesThisWeek();
    const goal = state.settings.weeklyGoalHours || 4;
    $('#statCoupleGoal').textContent = (coupleMinutes / 60).toFixed(1).replace(/\.0$/, '');
    $('#statCoupleGoal').nextElementSibling.textContent = `/${goal} h`;
    $('#statDue').textContent = String(due.length);

    $('#continueKicker').textContent = (up.stepsDone > 0 && !up.completed) ? 'Continúa' : 'Siguiente paso';
    $('#continueTitle').textContent = `${next.level} · ${next.num}: ${next.title}`;
    $('#continueText').textContent = next.desc;
    $('#continueProgress').style.width = pct + '%';
    $('#continueProgressLabel').textContent = up.completed ? 'Completada · puedes repasar' : `${pct}% completada`;
    $('#continueBtn').textContent = up.completed ? 'Repasar' : (up.stepsDone > 0 ? 'Continuar' : 'Empezar');
    $('#continueBtn').onclick = () => startLesson(next.id);

    $('#reviewTileText').textContent = due.length > 0
      ? `${due.length} tarjeta${due.length === 1 ? '' : 's'} lista${due.length === 1 ? '' : 's'} para repasar ahora.`
      : 'No hay repasos pendientes. Al completar lecciones aparecerán aquí.';
    $('#reviewTile').onclick = () => startReview();

    $('#coupleTile').onclick = () => { setView('couple'); showCoupleActivity('turnos'); };

    renderCoupleSummary($('#coupleSummaryHome'));
  }

  function greeting() {
    const h = new Date().getHours();
    if (h < 13) return 'Buongiorno';
    if (h < 19) return 'Buon pomeriggio';
    return 'Buonasera';
  }

  function getCoupleMinutesThisWeek() {
    // sum of both profiles + couple sessions logged (avoid double count by using couple.minutesThisWeek as source of truth for "together")
    return state.couple.minutesThisWeek || 0;
  }
  function renderCoupleSummary(container) {
    const pA = state.profiles[0];
    const pB = state.profiles[1];
    const coupleMinutes = getCoupleMinutesThisWeek();
    const goalMin = (state.settings.weeklyGoalHours || 4) * 60;
    const pct = clamp(Math.round((coupleMinutes / goalMin) * 100), 0, 100);
    const goalLabel = formatMinutes(goalMin);

    const personCard = (p) => {
      if (!p) return '';
      const next = getNextUnit(p);
      const done = UNITS.filter(u => u.available && p.unitProgress[u.id] && p.unitProgress[u.id].completed).length;
      const avail = UNITS.filter(u => u.available).length;
      return `
        <div class="couple-person">
          <span class="avatar ${p.color === 'b' ? 'avatar-b' : ''}" aria-hidden="true">${escapeHtml(initial(p.name))}</span>
          <div class="couple-person-body">
            <p class="couple-person-name">${escapeHtml(p.name)}</p>
            <p class="couple-person-meta">Siguiente: ${escapeHtml(next.level + ' · ' + next.num + ' ' + next.title)}</p>
            <div class="couple-person-stats">
              <span class="mini-stat"><strong>${done}/${avail}</strong> unidades</span>
              <span class="mini-stat"><strong>${p.streak || 0}</strong> días de racha</span>
              <span class="mini-stat"><strong>${p.level || 'A1'}</strong> nivel inicial</span>
            </div>
          </div>
        </div>`;
    };

    container.innerHTML = `
      ${personCard(pA)}
      ${personCard(pB || null)}
      <div class="couple-together">
        <p class="couple-together-title">Meta semanal juntos</p>
        <p class="couple-together-text">La meta es un aproximado para mantener el hábito. Lo importante es la constancia, no la perfección.</p>
        <div class="couple-together-row">
          <span class="couple-together-label">Esta semana</span>
          <span class="couple-together-value">${formatMinutes(coupleMinutes)} de ${goalLabel}</span>
        </div>
        <div class="progress-line" aria-label="Progreso de meta semanal">
          <div class="progress-line-fill" style="width:${pct}%"></div>
        </div>
      </div>`;
  }
  // ---------- Route ----------
  let selectedLevel = 'A1';
  function renderRoute() {
    const p = activeProfile();
    $$('.chip[data-level]').forEach(ch => {
      const active = ch.dataset.level === selectedLevel;
      ch.classList.toggle('chip-active', active);
      ch.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    const lvl = LEVELS[selectedLevel];
    const prog = getLevelProgress(p, selectedLevel);
    const availableCount = UNITS.filter(u => u.level === selectedLevel && u.available).length;
    const totalCount = UNITS.filter(u => u.level === selectedLevel).length;
    $('#levelBanner').innerHTML = `
      <p class="level-banner-title">${escapeHtml(lvl.name)} · ${escapeHtml(lvl.title)}</p>
      <p class="level-banner-text">${escapeHtml(lvl.desc)}</p>
      <p class="level-banner-meta">${escapeHtml(lvl.hours)} · En esta versión: ${availableCount} de ${totalCount} unidades disponibles.</p>
    `;

    const units = UNITS.filter(u => u.level === selectedLevel);
    $('#unitList').innerHTML = units.map(u => {
      const up = getProfileUnitProgress(p, u.id);
      const unlocked = isUnitUnlocked(p, u.id);
      const done = !!up.completed;
      const active = unlocked && !done;
      const locked = !u.available || !unlocked;
      const statusClass = done ? 'is-done' : (active && u.available ? 'is-active' : (locked ? 'is-locked' : ''));
      const badge = !u.available ? '<span class="unit-badge locked">Próximamente</span>'
        : done ? '<span class="unit-badge done">Completada</span>'
        : active ? '<span class="unit-badge active">Disponible</span>'
        : '<span class="unit-badge locked">Bloqueada</span>';
      const pct = up.totalSteps > 0 ? Math.round((up.stepsDone / up.totalSteps) * 100) : 0;
      const progressHtml = u.available ? `
        <div class="unit-progress">
          <div class="progress-line" aria-hidden="true"><div class="progress-line-fill" style="width:${done ? 100 : pct}%"></div></div>
          <span class="unit-progress-label">${done ? '100%' : pct + '%'}</span>
        </div>` : '';
      const meta = `<span>${escapeHtml(u.grammar)}</span><span>${escapeHtml(u.time)}</span>`;
      const btnDisabled = !u.available ? 'disabled' : (locked ? 'disabled' : '');
      const aria = !u.available ? `Unidad ${u.num} ${u.title}. Próximamente.` : (locked ? `Unidad ${u.num} ${u.title}. Bloqueada.` : `Abrir unidad ${u.num} ${u.title}`);
      return `
        <button class="unit-card ${statusClass}" data-unit-id="${u.id}" ${btnDisabled} aria-label="${escapeHtml(aria)}">
          <div class="unit-num">${done ? '✓' : escapeHtml(u.num.replace('U',''))}</div>
          <div class="unit-body">
            <div class="unit-top">
              <p class="unit-title">${escapeHtml(u.num)} · ${escapeHtml(u.title)}</p>
              ${badge}
            </div>
            <p class="unit-desc">${escapeHtml(u.desc)}</p>
            <div class="unit-meta">${meta}</div>
            ${progressHtml}
          </div>
        </button>`;
    }).join('');

    $$('.unit-card[data-unit-id]', $('#unitList')).forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.unitId;
        const unit = getUnit(id);
        if (!unit || !unit.available) return;
        if (!isUnitUnlocked(p, id)) { showToast('Completa la unidad anterior para desbloquear esta.'); return; }
        startLesson(id);
      });
    });
  }
  // ---------- Couple ----------
  function renderCouple() {
    renderCoupleSummary($('#coupleSummaryCouple'));
  }

  function showCoupleActivity(kind) {
    $$('.activity-card[data-couple-activity]').forEach(c => c.classList.toggle('selected', c.dataset.coupleActivity === kind));
    const host = $('#coupleActivityHost');
    const pA = state.profiles[0];
    const pB = state.profiles[1] || { name: 'Persona B' };
    const next = getNextUnit(activeProfile());
    const unit = next;

    const activities = {
      turnos: {
        kicker: 'Por turnos',
        title: 'Ronda rápida',
        text: `Usen frases de la unidad ${unit.num} (${unit.title}). Uno responde, el otro observa y ayuda. Luego cambian.`,
        html: `
          <div class="turn-block">
            <p class="turn-label">Turno de ${escapeHtml(pA.name)}</p>
            <p class="turn-prompt">Di en italiano: “Hola, me llamo ${escapeHtml(pA.name)}.”</p>
            <p class="turn-hint">Modelo: <em>Ciao, mi chiamo ${escapeHtml(pA.name)}.</em></p>
            <div class="turn-answer" id="turnAns1">Respuesta modelo: <strong>Ciao, mi chiamo ${escapeHtml(pA.name)}.</strong></div>
          </div>
          <div class="turn-block">
            <p class="turn-label">Turno de ${escapeHtml(pB.name)}</p>
            <p class="turn-prompt">Pregunta: “¿Cómo estás?” y responde con “Bien, gracias”.</p>
            <p class="turn-hint">Modelo: <em>Come stai? — Bene, grazie.</em></p>
            <div class="turn-answer" id="turnAns2">Respuesta modelo: <strong>Come stai? Bene, grazie.</strong></div>
          </div>
          <div class="turn-block">
            <p class="turn-label">Juntos</p>
            <p class="turn-prompt">Cierren con una frase útil para la vida real: “Más despacio, por favor”.</p>
            <p class="turn-hint">Modelo: <em>Più piano, per favore.</em></p>
            <div class="turn-answer" id="turnAns3">Respuesta modelo: <strong>Più piano, per favore.</strong></div>
          </div>
          <div class="activity-actions">
            <button class="btn btn-secondary" id="showAnswersBtn">Mostrar modelos</button>
            <button class="btn btn-primary" id="markCoupleDoneBtn">Marcar como hecha (+10 min)</button>
          </div>`
      },
      roleplay: {
        kicker: 'Role-play',
        title: 'Escena cotidiana',
        text: 'Hagan la escena dos veces. La primera vez pueden leer; la segunda, intenten sin mirar.',
        html: `
          <div class="turn-block">
            <p class="turn-label">Situación</p>
            <p class="turn-prompt">Se encuentran en la cocina por la mañana. Coordinan el día en italiano.</p>
            <p class="turn-hint">Objetivo: usar saludo + pregunta + respuesta corta.</p>
          </div>
          <div class="turn-block">
            <p class="turn-label">Papel A — ${escapeHtml(pA.name)}</p>
            <p class="turn-prompt">“Buongiorno! Che cosa fai oggi?”</p>
            <p class="turn-hint">Buenos días. ¿Qué haces hoy?</p>
          </div>
          <div class="turn-block">
            <p class="turn-label">Papel B — ${escapeHtml(pB.name)}</p>
            <p class="turn-prompt">“Oggi lavoro/studio. E tu? A che ora ceniamo?”</p>
            <p class="turn-hint">Hoy trabajo/estudio. ¿Y tú? ¿A qué hora cenamos?</p>
          </div>
          <div class="turn-block">
            <p class="turn-label">Intercambio</p>
            <p class="turn-prompt">Ahora cambien de papel y repitan con datos reales.</p>
            <p class="turn-hint">Consejo: usen una frase real de su día. Eso hace que el idioma se quede.</p>
          </div>
          <div class="activity-actions">
            <button class="btn btn-primary" id="markCoupleDoneBtn">Marcar como hecha (+10 min)</button>
          </div>`
      },
      lectura: {
        kicker: 'Lectura en voz alta',
        title: 'Lee y corrige con cariño',
        text: 'Uno lee en voz alta. El otro escucha y marca: ¿se entendió? ¿qué palabra fue difícil?',
        html: `
          <div class="turn-block">
            <p class="turn-label">Texto para leer</p>
            <p class="turn-prompt" style="font-family:var(--font-serif); font-size:1.2rem;">Ciao! Mi chiamo ${escapeHtml(pA.name)}. Oggi studio italiano. La sera ceniamo insieme.</p>
            <p class="turn-hint">Traducción: ¡Hola! Me llamo ${escapeHtml(pA.name)}. Hoy estudio italiano. Por la noche cenamos juntos.</p>
          </div>
          <div class="turn-block">
            <p class="turn-label">Quien escucha</p>
            <p class="turn-prompt">Marca mentalmente: 1) ¿Entendí la idea general? 2) ¿Qué palabra sonó rara? 3) Repite la frase juntos.</p>
            <p class="turn-hint">La corrección mutua funciona mejor cuando es concreta y amable: “Creo que aquí es <em>ceniamo</em>”.</p>
          </div>
          <div class="activity-actions">
            <button class="btn btn-secondary" id="ttsReadBtn">Escuchar texto</button>
            <button class="btn btn-primary" id="markCoupleDoneBtn">Marcar como hecha (+10 min)</button>
          </div>`
      },
      mision: {
        kicker: 'Misión del día',
        title: 'Usarlo en la vida real',
        text: 'La misión más importante: usar italiano fuera de la app, aunque sea una frase.',
        html: `
          <div class="turn-block">
            <p class="turn-label">Misión de hoy</p>
            <p class="mission-phrase">A che ora ceniamo?</p>
            <p class="mission-translation">¿A qué hora cenamos?</p>
            <p class="turn-hint">Úsenla hoy en casa o por mensaje. No hace falta que toda la conversación sea en italiano: una frase real ya cuenta.</p>
          </div>
          <div class="turn-block">
            <p class="turn-label">Variantes</p>
            <p class="turn-prompt">“Che cosa fai oggi?” / “Oggi studio italiano.” / “Più piano, per favore.”</p>
            <p class="turn-hint">Elijan una y úsenla al menos una vez hoy.</p>
          </div>
          <div class="activity-actions">
            <button class="btn btn-secondary" id="ttsMissionBtn">Escuchar misión</button>
            <button class="btn btn-primary" id="markCoupleDoneBtn">La usamos (+10 min)</button>
          </div>`
      }
    };

    const a = activities[kind] || activities.turnos;
    host.innerHTML = `
      <div class="activity-panel">
        <p class="activity-panel-kicker">${a.kicker}</p>
        <h3 class="activity-panel-title">${a.title}</h3>
        <p class="activity-panel-text">${a.text}</p>
        ${a.html}
      </div>`;

    const showBtn = $('#showAnswersBtn');
    if (showBtn) showBtn.addEventListener('click', () => {
      $$('.turn-answer', host).forEach(el => el.classList.add('show'));
    });
    const ttsRead = $('#ttsReadBtn');
    if (ttsRead) ttsRead.addEventListener('click', () => speakText(`Ciao! Mi chiamo ${pA.name}. Oggi studio italiano. La sera ceniamo insieme.`));
    const ttsMission = $('#ttsMissionBtn');
    if (ttsMission) ttsMission.addEventListener('click', () => speakText('A che ora ceniamo?'));
    const doneBtn = $('#markCoupleDoneBtn');
    if (doneBtn) doneBtn.addEventListener('click', () => {
      logCoupleMinutes(10, kind);
      showToast('Actividad de pareja registrada. +10 min');
      renderHome();
      renderCouple();
    });
  }

  function logCoupleMinutes(minutes, kind) {
    const wk = getWeekKey();
    if (state.couple.weekKey !== wk) { state.couple.weekKey = wk; state.couple.minutesThisWeek = 0; }
    state.couple.minutesThisWeek += minutes;
    state.couple.sessions.push({ date: new Date().toISOString(), minutes, kind });
    // also credit active profile study time lightly
    const p = activeProfile();
    if (p) { p.minutesTotal = (p.minutesTotal || 0) + minutes; p.minutesThisWeek = (p.minutesThisWeek || 0) + minutes; touchStreak(p); }
    saveState();
  }
  // ---------- Profile / settings ----------
  function renderProfile() {
    const p = activeProfile();
    $('#profileAvatarBig').textContent = initial(p.name);
    $('#profileAvatarBig').className = 'avatar avatar-lg ' + (p.color === 'b' ? 'avatar-b' : '');
    $('#profileNameBig').textContent = p.name;
    $('#profileSubBig').textContent = `Nivel inicial: ${p.level || 'A1'} · ${formatMinutes(p.minutesTotal || 0)} estudiados`;

    $('#profileSwitcher').innerHTML = state.profiles.map(pr => `
      <button class="profile-option ${pr.id === p.id ? 'active' : ''}" data-switch-profile="${pr.id}">
        <span class="avatar ${pr.color === 'b' ? 'avatar-b' : ''}" aria-hidden="true">${escapeHtml(initial(pr.name))}</span>
        <span>
          <span class="profile-option-name">${escapeHtml(pr.name)}</span>
          <span class="profile-option-meta">Nivel inicial ${escapeHtml(pr.level || 'A1')}</span>
        </span>
        <span class="profile-option-check" aria-hidden="true">${pr.id === p.id ? '✓' : ''}</span>
      </button>`).join('');

    $$('#profileSwitcher [data-switch-profile]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeProfileId = btn.dataset.switchProfile;
        saveState();
        render();
        showToast(`Perfil activo: ${activeProfile().name}`);
      });
    });

    // settings controls
    $$('.segmented-btn[data-font]').forEach(btn => btn.classList.toggle('active', btn.dataset.font === state.settings.fontSize));
    $('#toggleAudio').checked = !!state.settings.audioEnabled;
    $('#toggleSpeech').checked = !!state.settings.speechEnabled;
    $('#goalValue').textContent = `${state.settings.weeklyGoalHours} h`;
  }

  function applySettings() {
    document.body.classList.remove('font-small', 'font-medium', 'font-large');
    document.body.classList.add('font-' + (state.settings.fontSize || 'medium'));
  }
  // ---------- Setup ----------
  function showSetup(force) {
    const overlay = $('#setupOverlay');
    overlay.hidden = false;
    overlay.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    // Prefill if editing
    const pA = state.profiles[0];
    const pB = state.profiles[1];
    $('#nameA').value = pA ? pA.name : '';
    $('#nameB').value = pB ? pB.name : '';
    $('#levelA').value = pA ? pA.level : 'A1';
    $('#levelB').value = pB ? pB.level : 'A2';
    $('#weeklyGoal').value = String(state.settings.weeklyGoalHours || 4);
    $('#setupError').textContent = '';
    $('#setupTitle').textContent = (pA && pB && !force) ? 'Editar perfiles' : 'Empecemos con sus nombres';
    setTimeout(() => $('#nameA').focus(), 50);
  }
  function hideSetup() {
    $('#setupOverlay').hidden = true;
    $('#setupOverlay').setAttribute('aria-hidden', 'true');
    if ($('#lessonOverlay').hidden && $('#modalOverlay').hidden) document.body.style.overflow = '';
  }

  function saveSetup() {
    const nameA = $('#nameA').value.trim();
    const nameB = $('#nameB').value.trim();
    const levelA = $('#levelA').value;
    const levelB = $('#levelB').value;
    const goal = parseInt($('#weeklyGoal').value, 10) || 4;
    if (!nameA || !nameB) { $('#setupError').textContent = 'Escribe los dos nombres para continuar.'; return; }
    if (nameA.toLowerCase() === nameB.toLowerCase()) { $('#setupError').textContent = 'Usa nombres distintos para diferenciar los perfiles.'; return; }

    if (state.profiles.length >= 2) {
      state.profiles[0].name = nameA; state.profiles[0].level = levelA;
      state.profiles[1].name = nameB; state.profiles[1].level = levelB;
    } else {
      const pA = migrateProfile({ id: uid(), name: nameA, level: levelA, color: 'a' });
      const pB = migrateProfile({ id: uid(), name: nameB, level: levelB, color: 'b' });
      state.profiles = [pA, pB];
      state.activeProfileId = pA.id;
    }
    state.settings.weeklyGoalHours = goal;
    saveState();
    hideSetup();
    render();
    showToast('Perfiles guardados.');
  }
  // ---------- Lesson engine ----------
  function startLesson(unitId) {
    const unit = getUnit(unitId);
    const p = activeProfile();
    if (!unit || !unit.available) { showToast('Esta unidad todavía no está disponible.'); return; }
    if (!isUnitUnlocked(p, unitId)) { showToast('Completa la unidad anterior para desbloquear esta.'); return; }

    const exs = getUnitExercises(unitId);
    if (exs.length === 0) { showToast('Esta unidad no tiene ejercicios todavía.'); return; }

    seedSrsFromUnit(p, unitId);
    currentLesson = {
      unitId,
      index: 0,
      correct: 0,
      wrong: 0,
      total: exs.length,
      hearts: 3,
      startedAt: Date.now(),
      answered: false,
      selected: null,
      matchState: null,
      orderState: [],
      speakingResult: null
    };
    $('#lessonOverlay').hidden = false;
    $('#lessonOverlay').setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    renderLesson();
  }

  function closeLesson(confirmExit) {
    if (confirmExit && currentLesson && currentLesson.index < currentLesson.total) {
      // Simple confirm via modal-like behavior
      if (!window.confirm('¿Salir de la lección? Tu progreso en esta sesión se guardará parcialmente.')) return;
    }
    const wasReview = currentLesson && currentLesson.isReview;
    currentLesson = null;
    if (wasReview) cleanupVirtualReview();
    $('#lessonOverlay').hidden = true;
    $('#lessonOverlay').setAttribute('aria-hidden', 'true');
    $('#feedbackSheet').hidden = true;
    document.body.style.overflow = '';
    stopSpeech();
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    render();
  }

  function renderLesson() {
    const L = currentLesson;
    if (!L) return;
    const unit = getUnit(L.unitId);
    const exs = getUnitExercises(L.unitId);
    const ex = exs[L.index];
    if (!ex) { finishLesson(); return; }

    $('#lessonUnitKicker').textContent = `${unit.level} · Unidad ${unit.num}`;
    $('#lessonTitle').textContent = unit.title;
    $('#lessonProgressLabel').textContent = `${L.index + 1} / ${L.total}`;
    $('#lessonProgressFill').style.width = `${Math.round(((L.index) / L.total) * 100)}%`;
    $('#lessonHearts').innerHTML = `<span aria-label="Intentos: ${L.hearts}">${'●'.repeat(L.hearts)}${'○'.repeat(Math.max(0,3-L.hearts))}</span>`;

    L.answered = false;
    L.selected = null;
    L.orderState = [];
    L.matchState = ex.type === 'match' ? makeMatchState(ex) : null;
    L.speakingResult = null;
    $('#feedbackSheet').hidden = true;
    $('#feedbackSheet').className = 'feedback-sheet';
    $('#lessonCheckBtn').disabled = false;
    $('#lessonCheckBtn').textContent = ex.type === 'dialogue' || ex.type === 'roleplay' ? 'Continuar' : 'Comprobar';
    $('#lessonCheckBtn').style.display = '';

    const content = $('#lessonContent');
    content.innerHTML = renderExercise(ex, L);
    bindExercise(ex, L);

    // For dialogue/roleplay, "check" just continues
  }

  function makeMatchState(ex) {
    const left = ex.pairs.map((p, i) => ({ id: i, text: p.it, side: 'left' }));
    const right = shuffle(ex.pairs.map((p, i) => ({ id: i, text: p.es, side: 'right' })));
    return { left, right, selectedLeft: null, selectedRight: null, matched: [], wrongFlash: null };
  }
  function renderExercise(ex) {
    const kicker = `<p class="ex-kicker">${escapeHtml(ex.kicker || 'Ejercicio')}</p>`;
    const prompt = `<p class="ex-prompt">${escapeHtml(ex.prompt || '')}</p>`;

    if (ex.type === 'listen_choice') {
      return `
        ${kicker}
        ${prompt}
        <div class="ex-audio-row">
          <button class="audio-btn" id="playAudioBtn" type="button" aria-label="Escuchar">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15 9a3 3 0 0 1 0 6"/><path d="M19 5a8 8 0 0 1 0 14"/></svg>
            Escuchar
          </button>
          <span class="audio-note">Puedes escucharlo varias veces.</span>
        </div>
        <div class="tip-card"><p class="tip-label">Transcripción</p><p class="tip-text"><em>${escapeHtml(ex.tts)}</em></p></div>
        <div class="options" id="optionsList">
          ${ex.options.map((opt, i) => `<button class="option-btn" data-option="${i}"><span class="opt-label">${String.fromCharCode(65+i)}.</span>${escapeHtml(opt)}</button>`).join('')}
        </div>`;
    }

    if (ex.type === 'choice') {
      return `
        ${kicker}
        ${prompt}
        ${ex.text ? `<div class="tip-card"><p class="tip-text">${escapeHtml(ex.text)}</p></div>` : ''}
        <div class="options" id="optionsList">
          ${ex.options.map((opt, i) => `<button class="option-btn" data-option="${i}"><span class="opt-label">${String.fromCharCode(65+i)}.</span>${escapeHtml(opt)}</button>`).join('')}
        </div>`;
    }

    if (ex.type === 'match') {
      return `
        ${kicker}
        ${prompt}
        <p class="ex-sub">Toca una palabra en italiano y luego su significado.</p>
        <div class="match-grid" id="matchGrid">
          <div class="match-col" id="matchLeft"></div>
          <div class="match-col" id="matchRight"></div>
        </div>`;
    }

    if (ex.type === 'order') {
      return `
        ${kicker}
        ${prompt}
        <p class="ex-sub">Toca las palabras en el orden correcto.</p>
        <div class="answer-area" id="answerArea"><span class="answer-placeholder">Tu respuesta aparecerá aquí…</span></div>
        <div class="word-bank" id="wordBank">
          ${shuffle(ex.words).map((w, i) => `<button class="word-chip" data-word="${escapeHtml(w)}" data-wi="${i}">${escapeHtml(w)}</button>`).join('')}
        </div>`;
    }

    if (ex.type === 'fill') {
      return `
        ${kicker}
        ${prompt}
        ${ex.hint ? `<p class="ex-sub">Pista: ${escapeHtml(ex.hint)}</p>` : ''}
        <input class="input-answer" id="fillInput" type="text" placeholder="Escribe la palabra..." autocomplete="off" autocapitalize="off" spellcheck="false">`;
    }

    if (ex.type === 'speak') {
      const canRec = canRecognizeSpeech() && state.settings.speechEnabled;
      return `
        ${kicker}
        ${prompt}
        <div class="speak-box">
          <p class="speak-target">${escapeHtml(ex.target)}</p>
          <p class="speak-translation">${escapeHtml(ex.translation)}</p>
          <div class="mic-row">
            <button class="audio-btn" id="playModelBtn" type="button">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15 9a3 3 0 0 1 0 6"/></svg>
              Escuchar modelo
            </button>
            ${canRec ? `<button class="mic-btn" id="micBtn" type="button">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>
              Hablar
            </button>` : ''}
          </div>
          <p class="speech-result" id="speechResult">${canRec ? 'Pulsa "Hablar" y di la frase. Si no funciona, usa la autoevaluación.' : 'El reconocimiento de voz no está disponible aquí. Escucha el modelo, repítelo y marca cómo te fue.'}</p>
          <div class="self-check">
            <button class="btn btn-secondary" id="selfOkBtn" type="button">La dije bien</button>
            <button class="btn btn-secondary" id="selfAgainBtn" type="button">Necesito repetir</button>
          </div>
        </div>
        <div class="tip-card"><p class="tip-label">Consejo</p><p class="tip-text">${escapeHtml(ex.explain || 'Escucha, repite y fíjate en el ritmo.')}</p></div>`;
    }

    if (ex.type === 'dialogue') {
      return `
        ${kicker}
        ${prompt}
        <div class="dialogue">
          ${ex.lines.map(line => `
            <div class="dialogue-line ${line.side === 'right' ? 'right' : 'left'}">
              <p class="dialogue-speaker">${escapeHtml(line.speaker)}</p>
              <p class="dialogue-it">${escapeHtml(line.it)}</p>
              <p class="dialogue-es">${escapeHtml(line.es)}</p>
            </div>`).join('')}
        </div>
        <div class="ex-audio-row">
          <button class="audio-btn" id="playDialogueBtn" type="button">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15 9a3 3 0 0 1 0 6"/></svg>
            Escuchar diálogo
          </button>
        </div>
        <div class="tip-card"><p class="tip-label">Nota</p><p class="tip-text">${escapeHtml(ex.explain || '')}</p></div>`;
    }

    if (ex.type === 'roleplay') {
      return `
        ${kicker}
        ${prompt}
        <p class="ex-sub">${escapeHtml(ex.scene || '')}</p>
        ${ex.turns.map(t => `
          <div class="turn-block">
            <p class="turn-label">Turno ${escapeHtml(t.who)}</p>
            <p class="turn-prompt">${escapeHtml(t.say)}</p>
            <p class="turn-hint">${escapeHtml(t.hint)}</p>
          </div>`).join('')}
        <div class="tip-card"><p class="tip-label">Cómo hacerlo</p><p class="tip-text">${escapeHtml(ex.explain || 'Háganlo una vez leyendo y otra vez intentando recordar.')}</p></div>`;
    }

    return `<p class="ex-sub">Ejercicio no disponible.</p>`;
  }
  function bindExercise(ex, L) {
    // Audio buttons
    const playBtn = $('#playAudioBtn');
    if (playBtn) playBtn.addEventListener('click', () => { speakText(ex.tts); playBtn.classList.add('playing'); setTimeout(()=>playBtn.classList.remove('playing'), 600); });
    const playModel = $('#playModelBtn');
    if (playModel) playModel.addEventListener('click', () => speakText(ex.target.replace(/_+/g, '...')));
    const playDialogue = $('#playDialogueBtn');
    if (playDialogue) playDialogue.addEventListener('click', () => {
      const text = ex.lines.map(l => l.it).join('. ');
      speakText(text);
    });

    // Choice / listen_choice
    $$('#optionsList .option-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        if (L.answered) return;
        $$('#optionsList .option-btn').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        L.selected = parseInt(btn.dataset.option, 10);
      });
    });

    // Match
    if (ex.type === 'match' && L.matchState) {
      renderMatch(L);
    }

    // Order
    $$('#wordBank .word-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        if (L.answered) return;
        const word = btn.dataset.word;
        const wi = btn.dataset.wi;
        // toggle
        const existing = L.orderState.findIndex(x => x.wi === wi);
        if (existing >= 0) {
          L.orderState.splice(existing, 1);
          btn.classList.remove('used');
        } else {
          L.orderState.push({ wi, word });
          btn.classList.add('used');
        }
        renderOrderAnswer(L);
      });
    });

    // Fill
    const fill = $('#fillInput');
    if (fill) {
      fill.addEventListener('input', () => { L.selected = fill.value; });
      fill.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); checkAnswer(); } });
    }

    // Speak
    const micBtn = $('#micBtn');
    if (micBtn) micBtn.addEventListener('click', () => toggleSpeechRecognition(ex));
    const selfOk = $('#selfOkBtn');
    if (selfOk) selfOk.addEventListener('click', () => { L.speakingResult = { ok: true, self: true }; markSpeakSelf(true); });
    const selfAgain = $('#selfAgainBtn');
    if (selfAgain) selfAgain.addEventListener('click', () => { L.speakingResult = { ok: false, self: true }; markSpeakSelf(false); });
  }

  function renderMatch(L) {
    const ms = L.matchState;
    const left = $('#matchLeft');
    const right = $('#matchRight');
    if (!left || !right) return;
    left.innerHTML = ms.left.map(item => {
      const matched = ms.matched.includes(item.id);
      const selected = ms.selectedLeft === item.id;
      return `<button class="match-btn ${matched ? 'matched' : ''} ${selected ? 'selected' : ''}" data-match-left="${item.id}" ${matched ? 'disabled' : ''}>${escapeHtml(item.text)}</button>`;
    }).join('');
    right.innerHTML = ms.right.map(item => {
      const matched = ms.matched.includes(item.id);
      const selected = ms.selectedRight === item.id;
      const wrong = ms.wrongFlash && ms.wrongFlash.right === item.id;
      return `<button class="match-btn ${matched ? 'matched' : ''} ${selected ? 'selected' : ''} ${wrong ? 'wrong-flash' : ''}" data-match-right="${item.id}" ${matched ? 'disabled' : ''}>${escapeHtml(item.text)}</button>`;
    }).join('');

    $$('#matchLeft .match-btn').forEach(btn => btn.addEventListener('click', () => {
      if (L.answered) return;
      ms.selectedLeft = parseInt(btn.dataset.matchLeft, 10);
      ms.wrongFlash = null;
      tryMatch(L);
      renderMatch(L);
    }));
    $$('#matchRight .match-btn').forEach(btn => btn.addEventListener('click', () => {
      if (L.answered) return;
      ms.selectedRight = parseInt(btn.dataset.matchRight, 10);
      ms.wrongFlash = null;
      tryMatch(L);
      renderMatch(L);
    }));
  }

  function tryMatch(L) {
    const ms = L.matchState;
    if (ms.selectedLeft === null || ms.selectedRight === null) return;
    if (ms.selectedLeft === ms.selectedRight) {
      ms.matched.push(ms.selectedLeft);
      ms.selectedLeft = null;
      ms.selectedRight = null;
      // if all matched, auto-mark correct
      if (ms.matched.length === ms.left.length) {
        L.selected = 'matched';
      }
    } else {
      ms.wrongFlash = { left: ms.selectedLeft, right: ms.selectedRight };
      const l = ms.selectedLeft; const r = ms.selectedRight;
      ms.selectedLeft = null; ms.selectedRight = null;
      // clear flash after a moment
      setTimeout(() => { if (L.matchState && L.matchState.wrongFlash && L.matchState.wrongFlash.left === l && L.matchState.wrongFlash.right === r) { L.matchState.wrongFlash = null; renderMatch(L); } }, 450);
    }
  }

  function renderOrderAnswer(L) {
    const area = $('#answerArea');
    if (!area) return;
    if (L.orderState.length === 0) {
      area.innerHTML = '<span class="answer-placeholder">Tu respuesta aparecerá aquí…</span>';
      return;
    }
    area.innerHTML = L.orderState.map((x, idx) => `<button type="button" class="answer-chip" data-remove-order="${idx}">${escapeHtml(x.word)}</button>`).join('');
    $$('#answerArea [data-remove-order]').forEach(btn => btn.addEventListener('click', () => {
      if (L.answered) return;
      const idx = parseInt(btn.dataset.removeOrder, 10);
      const removed = L.orderState.splice(idx, 1)[0];
      if (removed) {
        const bankBtn = $(`#wordBank .word-chip[data-wi="${removed.wi}"]`);
        if (bankBtn) bankBtn.classList.remove('used');
      }
      renderOrderAnswer(L);
    }));
  }
  function checkAnswer() {
    const L = currentLesson;
    if (!L || L.answered) return;
    const ex = getUnitExercises(L.unitId)[L.index];
    if (!ex) return;

    // Dialogue/roleplay: just continue
    if (ex.type === 'dialogue' || ex.type === 'roleplay') {
      L.answered = true;
      L.correct += 1;
      awardSrsForExercise(L, ex, true);
      showFeedback(true, ex.explain || 'Bien. Sigue con el siguiente paso.');
      return;
    }

    let ok = false;
    let userAnswer = '';

    if (ex.type === 'listen_choice' || ex.type === 'choice') {
      if (L.selected === null || L.selected === undefined) { showToast('Elige una opción antes de comprobar.'); return; }
      ok = L.selected === ex.answer;
      userAnswer = ex.options[L.selected];
      // mark options
      $$('#optionsList .option-btn').forEach(btn => {
        const i = parseInt(btn.dataset.option, 10);
        btn.disabled = true;
        if (i === ex.answer) btn.classList.add('correct');
        if (i === L.selected && i !== ex.answer) btn.classList.add('wrong');
      });
    }

    if (ex.type === 'match') {
      const ms = L.matchState;
      if (!ms || ms.matched.length !== ms.left.length) { showToast('Empareja todas las palabras para continuar.'); return; }
      ok = true;
      userAnswer = 'Emparejado';
    }

    if (ex.type === 'order') {
      if (L.orderState.length === 0) { showToast('Ordena las palabras primero.'); return; }
      const attempt = L.orderState.map(x => x.word).join(' ').trim();
      const target = ex.answer.join(' ').trim();
      ok = normalize(attempt) === normalize(target);
      userAnswer = attempt;
      // also accept without final punctuation differences
      if (!ok) {
        const clean = (s) => normalize(s).replace(/[.!?]/g, '').trim();
        ok = clean(attempt) === clean(target);
      }
    }

    if (ex.type === 'fill') {
      const val = ($('#fillInput') ? $('#fillInput').value : '').trim();
      if (!val) { showToast('Escribe tu respuesta.'); return; }
      userAnswer = val;
      const accepted = Array.isArray(ex.answer) ? ex.answer : [ex.answer];
      ok = accepted.some(a => normalize(a) === normalize(val));
      $('#fillInput').disabled = true;
    }

    if (ex.type === 'speak') {
      // If they used self-check or speech result, accept it
      if (L.speakingResult) {
        ok = !!L.speakingResult.ok;
        userAnswer = L.speakingResult.best || (ok ? 'Autoevaluación: bien' : 'Autoevaluación: repetir');
      } else {
        // no explicit result: encourage self-check
        showToast('Escucha el modelo y marca cómo te fue, o usa el micrófono.');
        return;
      }
    }

    L.answered = true;
    if (ok) L.correct += 1;
    else L.wrong += 1;

    awardSrsForExercise(L, ex, ok);
    saveLessonProgress(L, false);

    const baseExplain = ex.explain || '';
    let extra = '';
    if (!ok) {
      if (ex.type === 'listen_choice' || ex.type === 'choice') {
        extra = `Respuesta correcta: <strong>${escapeHtml(ex.options[ex.answer])}</strong>. `;
      } else if (ex.type === 'order') {
        extra = `Orden correcto: <strong>${escapeHtml(ex.answer.join(' '))}</strong>. `;
      } else if (ex.type === 'fill') {
        const ans = Array.isArray(ex.answer) ? ex.answer[0] : ex.answer;
        extra = `Respuesta correcta: <strong>${escapeHtml(ans)}</strong>. `;
      } else if (ex.type === 'speak') {
        extra = 'No pasa nada: escuchar y repetir varias veces es parte del aprendizaje. ';
      }
    }
    showFeedback(ok, extra + escapeHtml(baseExplain));
  }

  function awardSrsForExercise(L, ex, ok) {
    const p = activeProfile();
    const grade = ok ? 4 : 1;
    // Find matching cards
    const prefix = `${L.unitId}::${ex.id}`;
    const keys = Object.keys(p.srs).filter(k => k === prefix || k.startsWith(prefix + '::'));
    keys.forEach(k => gradeCard(p.srs[k], grade));
    // if no card exists (dialogue/roleplay/speak), create a light one
    if (keys.length === 0 && (ex.type === 'speak' || ex.type === 'dialogue' || ex.type === 'roleplay')) {
      const front = ex.target || ex.prompt;
      const back = ex.translation || (ex.lines ? ex.lines.map(l=>l.it).join(' / ') : 'Práctica oral');
      const card = ensureCard(p, prefix, front, back);
      gradeCard(card, ok ? 4 : 2);
    }
    saveState();
  }
  function showFeedback(ok, html) {
    const sheet = $('#feedbackSheet');
    sheet.hidden = false;
    sheet.classList.toggle('ok', ok);
    sheet.classList.toggle('no', !ok);
    $('#feedbackTitle').textContent = ok ? '¡Bien!' : 'Casi';
    $('#feedbackTitle').className = 'feedback-title ' + (ok ? 'ok' : 'no');
    $('#feedbackText').innerHTML = html;
    $('#lessonCheckBtn').style.display = 'none';
    $('#feedbackNextBtn').focus();
  }

  function nextStep() {
    const L = currentLesson;
    if (!L) return;
    const exs = getUnitExercises(L.unitId);
    // If not answered, treat check as action
    if (!L.answered) { checkAnswer(); return; }
    L.index += 1;
    if (L.index >= exs.length) {
      finishLesson();
    } else {
      renderLesson();
      $('#lessonOverlay .overlay-sheet').scrollTop = 0;
    }
  }

  function saveLessonProgress(L, completed) {
    const p = activeProfile();
    const unit = getUnit(L.unitId);
    const total = getUnitExercises(L.unitId).length;
    const prev = p.unitProgress[L.unitId] || { completed: false, score: 0, stepsDone: 0, totalSteps: total, correct: 0 };
    const stepsDone = completed ? total : Math.max(prev.stepsDone || 0, L.index + (L.answered ? 1 : 0));
    const correct = Math.max(prev.correct || 0, L.correct);
    const score = total > 0 ? Math.round((Math.max(correct, L.correct) / total) * 100) : 0;
    p.unitProgress[L.unitId] = {
      completed: completed || prev.completed,
      score: Math.max(prev.score || 0, score),
      stepsDone,
      totalSteps: total,
      correct: Math.max(correct, L.correct),
      completedAt: completed ? new Date().toISOString() : prev.completedAt || null
    };
    // study time estimate: 2 min per exercise
    if (completed) {
      const minutes = Math.max(5, Math.round(total * 2));
      p.minutesTotal = (p.minutesTotal || 0) + minutes;
      p.minutesThisWeek = (p.minutesThisWeek || 0) + minutes;
      const wk = getWeekKey();
      if (state.couple.weekKey !== wk) { state.couple.weekKey = wk; state.couple.minutesThisWeek = 0; }
      state.couple.minutesThisWeek = (state.couple.minutesThisWeek || 0) + Math.round(minutes / 2); // shared estimate
      touchStreak(p);
    }
    saveState();
  }

  function touchStreak(profile) {
    const today = todayKey();
    if (profile.lastStudyDate === today) return;
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yKey = yesterday.getFullYear() + '-' + String(yesterday.getMonth()+1).padStart(2,'0') + '-' + String(yesterday.getDate()).padStart(2,'0');
    if (profile.lastStudyDate === yKey) profile.streak = (profile.streak || 0) + 1;
    else profile.streak = 1;
    profile.lastStudyDate = today;
  }

  function finishLesson() {
    const L = currentLesson;
    if (!L) return;
    const unit = getUnit(L.unitId);
    const exs = getUnitExercises(L.unitId);
    const total = exs.length;
    const score = Math.round((L.correct / total) * 100);
    const passed = score >= 70;
    saveLessonProgress(L, passed);

    $('#lessonProgressFill').style.width = '100%';
    $('#lessonProgressLabel').textContent = `${total} / ${total}`;
    $('#lessonCheckBtn').style.display = 'none';
    $('#feedbackSheet').hidden = true;

    const p = activeProfile();
    const next = getNextUnit(p);
    const nextMsg = passed
      ? (next && next.id !== L.unitId ? `Siguiente paso: ${next.level} · ${next.num} ${next.title}.` : 'Has completado las unidades disponibles en esta versión.')
      : 'Puedes repetir la unidad para afianzarla. No hay prisa: repetir también es aprender.';

    $('#lessonContent').innerHTML = `
      <div class="completion">
        <div class="completion-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
        </div>
        <h3 class="completion-title">${passed ? 'Unidad completada' : 'Buen intento'}</h3>
        <p class="completion-text">${passed ? `Completaste <strong>${escapeHtml(unit.num)} · ${escapeHtml(unit.title)}</strong>. ${escapeHtml(nextMsg)}` : `Tu puntuación fue ${score}%. ${escapeHtml(nextMsg)}`}</p>
        <div class="completion-stats">
          <div class="completion-stat"><p class="completion-stat-value">${score}%</p><p class="completion-stat-label">Puntuación</p></div>
          <div class="completion-stat"><p class="completion-stat-value">${L.correct}/${total}</p><p class="completion-stat-label">Correctas</p></div>
        </div>
        <div class="tip-card" style="text-align:left; margin-bottom:16px;">
          <p class="tip-label">Misión para la vida real</p>
          <p class="tip-text">Hoy usa una frase de esta unidad con ${escapeHtml(otherProfile() ? otherProfile().name : 'tu pareja')}: una sola frase real vale mucho.</p>
        </div>
        <button class="btn btn-primary btn-full" id="completionCloseBtn">Volver a Hoy</button>
        ${!passed ? '<button class="btn btn-secondary btn-full" id="completionRetryBtn" style="margin-top:10px;">Repetir unidad</button>' : ''}
      </div>`;

    $('#completionCloseBtn').addEventListener('click', () => { closeLesson(false); setView('home'); });
    const retry = $('#completionRetryBtn');
    if (retry) retry.addEventListener('click', () => { const id = L.unitId; closeLesson(false); startLesson(id); });
  }
  // ---------- Speech UI ----------
  function stopSpeech() {
    try { if (speechRecognition) { speechRecognition.onresult = null; speechRecognition.onerror = null; speechRecognition.onend = null; speechRecognition.abort(); } } catch (e) {}
    speechRecognition = null;
    const mic = $('#micBtn');
    if (mic) { mic.classList.remove('recording'); mic.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg> Hablar'; }
  }

  function toggleSpeechRecognition(ex) {
    const mic = $('#micBtn');
    const resultEl = $('#speechResult');
    if (speechRecognition) { stopSpeech(); if (resultEl) resultEl.textContent = 'Micrófono detenido.'; return; }
    if (!canRecognizeSpeech()) { if (resultEl) resultEl.textContent = 'El reconocimiento de voz no está disponible en este navegador. Usa la autoevaluación.'; return; }
    if (!state.settings.speechEnabled) { if (resultEl) resultEl.textContent = 'El reconocimiento de voz está desactivado en Ajustes.'; return; }

    if (mic) { mic.classList.add('recording'); mic.textContent = 'Escuchando...'; }
    if (resultEl) { resultEl.textContent = 'Escuchando… habla ahora.'; resultEl.className = 'speech-result'; }

    speechRecognition = startRecognition((transcripts) => {
      const best = transcripts[0] || '';
      const target = ex.target.replace(/_+/g, '').trim();
      const score = scoreSpeech(target, transcripts);
      currentLesson && (currentLesson.speakingResult = { ok: score.ok, best, score: score.score, self: false });
      if (resultEl) {
        resultEl.textContent = best ? `Te escuché: “${best}”. ${score.ok ? '¡Suena muy bien!' : 'Está cerca. Escucha el modelo y prueba otra vez.'}` : 'No pude entender. Intenta otra vez o usa la autoevaluación.';
        resultEl.className = 'speech-result ' + (score.ok ? 'ok' : 'no');
      }
    }, (err) => {
      if (resultEl) {
        if (err === 'not-allowed' || err === 'service-not-allowed') resultEl.textContent = 'No se dio permiso al micrófono. Puedes usar la autoevaluación.';
        else if (err === 'not-supported') resultEl.textContent = 'Este navegador no soporta reconocimiento de voz. Usa la autoevaluación.';
        else if (err === 'disabled') resultEl.textContent = 'Reconocimiento desactivado en Ajustes.';
        else resultEl.textContent = 'No se pudo usar el micrófono. Puedes repetir o marcar tu autoevaluación.';
        resultEl.className = 'speech-result no';
      }
      stopSpeech();
    }, () => {
      stopSpeech();
    });
  }

  function markSpeakSelf(ok) {
    const resultEl = $('#speechResult');
    if (resultEl) {
      resultEl.textContent = ok ? 'Marcado como “la dije bien”. ¡Buen trabajo!' : 'Marcado como “necesito repetir”. Escucha el modelo y vuelve a intentarlo.';
      resultEl.className = 'speech-result ' + (ok ? 'ok' : 'no');
    }
  }
  // ---------- Review (SRS quick session) ----------
  function startReview() {
    const p = activeProfile();
    const due = getDueCards(p, 8);
    if (due.length === 0) {
      showToast('No tienes repasos pendientes ahora. Completa una lección para generar tarjetas.');
      return;
    }
    // Build a temporary review "unit"
    const reviewExercises = due.map((card, i) => ({
      id: 'rev-' + i,
      type: 'choice',
      kicker: 'Repaso espaciado',
      prompt: `¿Qué significa o cómo se dice: “${card.front}”?`,
      options: buildReviewOptions(card, p),
      answer: 0, // will set after building
      explain: `Respuesta: ${card.back}`,
      _cardId: card.id,
      _cardBack: card.back
    })).map(ex => {
      // place correct answer at random position
      const correct = ex._cardBack;
      const opts = ex.options.filter(o => normalize(o) !== normalize(correct));
      const shuffled = shuffle(opts).slice(0, 3);
      const insertAt = Math.floor(Math.random() * (shuffled.length + 1));
      shuffled.splice(insertAt, 0, correct);
      ex.options = shuffled;
      ex.answer = insertAt;
      return ex;
    });

    // Inject as a virtual unit
    const virtualId = '__review__';
    EXERCISES[virtualId] = reviewExercises;
    UNITS.push({ id: virtualId, level: 'A1', num: 'R', title: 'Repaso rápido', desc: 'Repasos pendientes', goal: '', grammar:'', vocab:'', time:'5 min', available:true, exercises:[], _virtual:true });
    currentLesson = {
      unitId: virtualId,
      index: 0,
      correct: 0,
      wrong: 0,
      total: reviewExercises.length,
      hearts: 3,
      startedAt: Date.now(),
      answered: false,
      selected: null,
      matchState: null,
      orderState: [],
      speakingResult: null,
      isReview: true
    };
    $('#lessonOverlay').hidden = false;
    $('#lessonOverlay').setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    renderLesson();
  }

  function buildReviewOptions(card, profile) {
    const all = Object.values(profile.srs).filter(c => c.id !== card.id).map(c => c.back);
    const pool = all.length >= 3 ? all : ['Ciao', 'Grazie', 'Buongiorno', 'Per favore', 'Mi chiamo...', 'Sono di...', 'Non capisco', 'Più piano'];
    return shuffle(pool).slice(0, 3).concat([card.back]);
  }

  // Patch finishLesson to clean virtual review
  const _origFinishLesson = finishLesson;
  // We'll handle cleanup inside finishLesson by checking _virtual
  // Cleanup virtual review unit when finishing/closing
  function cleanupVirtualReview() {
    const vid = '__review__';
    delete EXERCISES[vid];
    const idx = UNITS.findIndex(u => u.id === vid);
    if (idx >= 0) UNITS.splice(idx, 1);
  }

  // Wrap finishLesson to handle review
  const _finishLessonBase = finishLesson;
  finishLesson = function() {
    const L = currentLesson;
    if (L && L.isReview) {
      // Grade SRS cards based on answers
      const p = activeProfile();
      const exs = EXERCISES[L.unitId] || [];
      exs.forEach((ex, i) => {
        // cards were graded during checkAnswer via awardSrsForExercise; but our review exercises don't match card prefix.
        // handle manually:
        if (ex._cardId && p.srs[ex._cardId]) {
          // already graded? we graded by prefix in awardSrsForExercise which won't match. So grade here.
        }
      });
      // show review completion
      const total = exs.length;
      const score = Math.round((L.correct / total) * 100);
      p.reviewsDone = (p.reviewsDone || 0) + 1;
      touchStreak(p);
      p.minutesTotal = (p.minutesTotal || 0) + 5;
      p.minutesThisWeek = (p.minutesThisWeek || 0) + 5;
      state.couple.minutesThisWeek = (state.couple.minutesThisWeek || 0) + 3;
      saveState();

      $('#lessonProgressFill').style.width = '100%';
      $('#lessonProgressLabel').textContent = `${total} / ${total}`;
      $('#lessonCheckBtn').style.display = 'none';
      $('#feedbackSheet').hidden = true;
      $('#lessonContent').innerHTML = `
        <div class="completion">
          <div class="completion-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
          </div>
          <h3 class="completion-title">Repaso completado</h3>
          <p class="completion-text">Repasaste ${total} tarjeta${total===1?'':'s'}. La repetición espaciada hace que lo que aprendes se quede de verdad.</p>
          <div class="completion-stats">
            <div class="completion-stat"><p class="completion-stat-value">${score}%</p><p class="completion-stat-label">Puntuación</p></div>
            <div class="completion-stat"><p class="completion-stat-value">${L.correct}/${total}</p><p class="completion-stat-label">Correctas</p></div>
          </div>
          <button class="btn btn-primary btn-full" id="completionCloseBtn">Volver a Hoy</button>
        </div>`;
      $('#completionCloseBtn').addEventListener('click', () => { cleanupVirtualReview(); closeLesson(false); setView('home'); });
      return;
    }
    _finishLessonBase();
  };

  // Grade review SRS cards properly after check.
  const _checkAnswerBase = checkAnswer;
  checkAnswer = function() {
    const L = currentLesson;
    const ex = L ? (getUnitExercises(L.unitId) || [])[L.index] : null;
    if (L) L._prevCorrect = L.correct;
    _checkAnswerBase();
    if (L && L.isReview && ex && ex._cardId && L.answered) {
      const p = activeProfile();
      const card = p.srs[ex._cardId];
      if (card) {
        let ok = false;
        if (ex.type === 'choice' || ex.type === 'listen_choice') ok = (L.selected === ex.answer);
        else ok = (L.correct > (L._prevCorrect || 0));
        gradeCard(card, ok ? 4 : 1);
        saveState();
      }
    }
  };

  // ---------- Export / Import ----------
  function exportProgress() {
    const data = JSON.stringify(state, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const date = todayKey();
    a.href = url;
    a.download = `passo-a-passo-progreso-${date}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setDataStatus('Progreso exportado correctamente.', 'success');
  }

  function importProgress(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || !Array.isArray(parsed.profiles)) throw new Error('Formato no válido');
        if (!window.confirm('Esto reemplazará el progreso actual en este dispositivo. ¿Quieres continuar?')) return;
        state = migrateState(parsed);
        saveState();
        render();
        setDataStatus('Progreso importado correctamente.', 'success');
        showToast('Progreso importado.');
      } catch (e) {
        console.error(e);
        setDataStatus('No se pudo importar el archivo. Revisa que sea un respaldo de Passo a Passo.', 'error');
      }
    };
    reader.readAsText(file);
  }

  function setDataStatus(msg, type) {
    const el = $('#dataStatus');
    el.textContent = msg;
    el.className = 'data-status ' + (type || '');
  }
  function exportMyProfile() {
    const p = activeProfile();
    const packet = {
      type: 'passoapasso_profile',
      version: 1,
      exportedAt: new Date().toISOString(),
      profile: p,
      couple: { minutesThisWeek: state.couple.minutesThisWeek, weekKey: state.couple.weekKey }
    };
    const data = JSON.stringify(packet, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `passo-a-passo-${slug(p.name)}-${todayKey()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
    setDataStatus(`Perfil de ${p.name} exportado. Envíalo a tu pareja para que vea tu progreso.`, 'success');
  }

  function slug(s) { return String(s||'perfil').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,20) || 'perfil'; }

  function importPartnerProfile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed) throw new Error('Formato no válido');
        // Accept either full state or single-profile packet
        if (parsed.type === 'passoapasso_profile' && parsed.profile) {
          mergePartnerProfile(parsed.profile, parsed.couple);
          return;
        }
        if (Array.isArray(parsed.profiles)) {
          // full backup: merge the profile that is NOT the active one
          const incoming = migrateState(parsed);
          const myId = state.activeProfileId;
          const myName = activeProfile().name.toLowerCase();
          // find profile that looks like partner
          let partnerIncoming = incoming.profiles.find(p => p.id !== myId && p.name.toLowerCase() !== myName);
          if (!partnerIncoming) partnerIncoming = incoming.profiles.find(p => p.name.toLowerCase() !== myName);
          if (!partnerIncoming) partnerIncoming = incoming.profiles[1] || incoming.profiles[0];
          if (partnerIncoming) {
            mergePartnerProfile(partnerIncoming, incoming.couple);
          } else {
            throw new Error('No se encontró perfil de pareja');
          }
          return;
        }
        throw new Error('Formato no reconocido');
      } catch (e) {
        console.error(e);
        setDataStatus('No se pudo importar. Usa un archivo exportado desde Passo a Passo.', 'error');
      }
    };
    reader.readAsText(file);
  }

  function mergePartnerProfile(incomingProfile, incomingCouple) {
    if (!incomingProfile || !incomingProfile.name) { setDataStatus('Archivo no válido.', 'error'); return; }
    const p = migrateProfile(incomingProfile);
    // Find existing partner slot
    const active = activeProfile();
    let partnerIdx = state.profiles.findIndex(x => x.id !== active.id);
    if (partnerIdx === -1) {
      // shouldn't happen
      p.color = 'b'; state.profiles.push(p); partnerIdx = state.profiles.length - 1;
    } else {
      // Keep local id/color but update data
      const local = state.profiles[partnerIdx];
      p.id = local.id;
      p.color = local.color;
      // Merge: keep the most advanced progress per unit
      const mergedProgress = { ...local.unitProgress };
      Object.keys(p.unitProgress || {}).forEach(k => {
        const a = mergedProgress[k] || {};
        const b = p.unitProgress[k] || {};
        mergedProgress[k] = {
          completed: !!(a.completed || b.completed),
          score: Math.max(a.score||0, b.score||0),
          stepsDone: Math.max(a.stepsDone||0, b.stepsDone||0),
          totalSteps: Math.max(a.totalSteps||0, b.totalSteps||0),
          correct: Math.max(a.correct||0, b.correct||0),
          completedAt: a.completedAt || b.completedAt || null
        };
      });
      p.unitProgress = mergedProgress;
      // merge SRS: keep most recent reviewed / highest reps
      const mergedSrs = { ...local.srs };
      Object.keys(p.srs || {}).forEach(k => {
        const a = mergedSrs[k];
        const b = p.srs[k];
        if (!a) { mergedSrs[k] = b; return; }
        const aTime = a.lastReviewed ? new Date(a.lastReviewed).getTime() : 0;
        const bTime = b.lastReviewed ? new Date(b.lastReviewed).getTime() : 0;
        mergedSrs[k] = (bTime >= aTime) ? { ...a, ...b } : a;
      });
      p.srs = mergedSrs;
      p.streak = Math.max(local.streak||0, p.streak||0);
      p.minutesTotal = Math.max(local.minutesTotal||0, p.minutesTotal||0);
      p.reviewsDone = Math.max(local.reviewsDone||0, p.reviewsDone||0);
      state.profiles[partnerIdx] = p;
    }
    // Merge couple minutes: take max for current week (avoid double count)
    if (incomingCouple && incomingCouple.weekKey === getWeekKey()) {
      state.couple.minutesThisWeek = Math.max(state.couple.minutesThisWeek || 0, incomingCouple.minutesThisWeek || 0);
    }
    saveState();
    render();
    setDataStatus(`Progreso de ${p.name} actualizado en este dispositivo.`, 'success');
    showToast(`Progreso de ${p.name} actualizado.`);
  }
  // ---------- Event wiring ----------
  function bindEvents() {
    // Nav
    $$('.nav-btn[data-nav]').forEach(btn => btn.addEventListener('click', () => setView(btn.dataset.nav)));
    $('#backBtn').addEventListener('click', () => setView('home'));

    // Profile pill
    $('#profilePill').addEventListener('click', () => {
      // quick switch
      if (state.profiles.length < 2) { showSetup(false); return; }
      const other = otherProfile();
      if (other) {
        state.activeProfileId = other.id;
        saveState();
        render();
        showToast(`Perfil activo: ${other.name}`);
      }
    });

    // Route filter
    $$('.chip[data-level]').forEach(ch => ch.addEventListener('click', () => { selectedLevel = ch.dataset.level; renderRoute(); }));

    // Couple activity cards
    $$('.activity-card[data-couple-activity]').forEach(btn => btn.addEventListener('click', () => showCoupleActivity(btn.dataset.coupleActivity)));

    // Setup
    $('#setupSaveBtn').addEventListener('click', saveSetup);
    $('#editProfilesBtn').addEventListener('click', () => showSetup(false));

    // Lesson controls
    $('#lessonCloseBtn').addEventListener('click', () => closeLesson(true));
    $('#lessonCheckBtn').addEventListener('click', () => {
      const L = currentLesson;
      if (!L) return;
      const ex = (getUnitExercises(L.unitId) || [])[L.index];
      if (!ex) return;
      if (ex.type === 'dialogue' || ex.type === 'roleplay') {
        // mark as done and advance
        L.answered = true;
        L.correct += 1;
        awardSrsForExercise(L, ex, true);
        saveLessonProgress(L, false);
        nextStep();
        return;
      }
      checkAnswer();
    });
    $('#feedbackNextBtn').addEventListener('click', nextStep);

    // Modal
    $('#modalCloseBtn').addEventListener('click', closeModal);
    $('#modalOverlay').addEventListener('click', (e) => { if (e.target === $('#modalOverlay')) closeModal(); });

    // Settings
    $$('.segmented-btn[data-font]').forEach(btn => btn.addEventListener('click', () => {
      state.settings.fontSize = btn.dataset.font;
      saveState(); applySettings(); renderProfile();
    }));
    $('#toggleAudio').addEventListener('change', (e) => { state.settings.audioEnabled = e.target.checked; saveState(); if (!e.target.checked && window.speechSynthesis) window.speechSynthesis.cancel(); });
    $('#toggleSpeech').addEventListener('change', (e) => { state.settings.speechEnabled = e.target.checked; saveState(); });
    $('#goalMinus').addEventListener('click', () => { state.settings.weeklyGoalHours = clamp((state.settings.weeklyGoalHours||4) - 1, 1, 14); saveState(); renderProfile(); renderHome(); renderCouple(); });
    $('#goalPlus').addEventListener('click', () => { state.settings.weeklyGoalHours = clamp((state.settings.weeklyGoalHours||4) + 1, 1, 14); saveState(); renderProfile(); renderHome(); renderCouple(); });

    // Data
    $('#exportBtn').addEventListener('click', exportMyProfile);
    $('#importInput').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; importPartnerProfile(f); e.target.value = ''; });

    // Escape closes modal
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!$('#modalOverlay').hidden) closeModal();
        else if (!$('#lessonOverlay').hidden) closeLesson(true);
      }
    });
  }
  // ---------- Service worker ----------
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    // Only register when served over http(s) (not file://)
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('SW no registrado:', err);
      });
    });
  }

  // ---------- Install prompt ----------
  let deferredInstallPrompt = null;
  function isIos() {
    return /iphone|ipad|ipod/i.test(window.navigator.userAgent || '');
  }
  function isInStandaloneMode() {
    return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  }
  function setupInstallPrompt() {
    const btn = document.getElementById('installBtn');
    const text = document.getElementById('installText');
    const isiOS = isIos();
    const isSafari = /^((?!chrome|android|crios|fxios|edgios).)*safari/i.test(window.navigator.userAgent || '');
    if (isInStandaloneMode()) {
      if (text) text.textContent = 'La app ya está instalada en este dispositivo. Funciona sin conexión después de la primera carga.';
      if (btn) btn.hidden = true;
      return;
    }
    if (isiOS) {
      if (text) {
        text.innerHTML = 'En <strong>iPhone/iPad (Safari)</strong>: toca el botón <strong>Compartir</strong> (el cuadrado con flecha hacia arriba) y luego baja hasta <strong>“Agregar a pantalla de inicio”</strong>. Después ábrela desde el ícono nuevo. <br><br>Importante: en iPhone la instalación solo funciona desde <strong>Safari</strong> y cuando la app está publicada en una dirección web (HTTPS) o en localhost. Si la abriste desde un archivo, primero publícala (GitHub Pages/Cloudflare Pages) o sírvela en local.';
      }
      if (btn) btn.hidden = true;
    } else {
      if (text) {
        text.innerHTML = 'En <strong>Android (Chrome)</strong>: abre el menú ⋮ y toca <strong>“Instalar app”</strong> o <strong>“Agregar a pantalla principal”</strong>. <br><br>Si abriste la app como archivo local (file://), la instalación/offline no se activará: publícala en GitHub Pages/Cloudflare Pages o ábrela en localhost.';
      }
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (btn && !isIos()) btn.hidden = false;
    });
    if (btn) {
      btn.addEventListener('click', async () => {
        if (isIos()) {
          showToast('En iPhone: usa Compartir → “Agregar a pantalla de inicio”.');
          return;
        }
        if (!deferredInstallPrompt) {
          showToast('Usa el menú del navegador: “Instalar app” o “Agregar a pantalla principal”.');
          return;
        }
        deferredInstallPrompt.prompt();
        try { await deferredInstallPrompt.userChoice; } catch (e) {}
        deferredInstallPrompt = null;
        btn.hidden = true;
      });
    }
    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      if (btn) btn.hidden = true;
      if (text) text.textContent = 'App instalada. Ya puedes abrirla desde la pantalla de inicio.';
      showToast('Passo a Passo instalada.');
    });
  }

  // ---------- Init ----------
  function showFatalError(err) {
    try {
      var box = document.getElementById('fatalError');
      if (!box) {
        box = document.createElement('div');
        box.id = 'fatalError';
        box.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;background:#fff3f3;color:#7a1f1f;border:1px solid #f0caca;padding:12px 14px;border-radius:12px;font:14px/1.4 -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.12);';
        document.body.appendChild(box);
      }
      var msg = (err && (err.message || err.toString())) ? (err.message || err.toString()) : 'Error desconocido';
      box.textContent = 'Hubo un problema al cargar la app. Prueba recargar. Detalle: ' + msg;
      box.hidden = false;
    } catch (e) {}
  }

  function init() {
    try {
      if (isInStandaloneMode()) document.documentElement.classList.add('standalone');
      bindEvents();
      setupInstallPrompt();
      if (!ensureProfiles()) {
        showSetup(true);
      } else {
        render();
      }
      // Preload voices (some browsers load async)
      if (window.speechSynthesis) {
        window.speechSynthesis.getVoices();
        window.speechSynthesis.onvoiceschanged = function() { try { window.speechSynthesis.getVoices(); } catch(e){} };
      }
      registerSW();
    } catch (err) {
      console.error('Error al iniciar Passo a Passo', err);
      showFatalError(err);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

})();
