'use strict';
const path = require('path');
const express = require('express');
const { crearStore } = require('./store');
const { procesarEvento, responderChat, clasificarPorReglas, validarDatosAbiertos, CATEGORIAS, RESIDUOS } = require('./logica');
const ia = require('./ia');
const { generarReporte } = require('./reporte');
const objetos = require('./objetos');
const instancia = require('./instancia');

const PORT = Number(process.env.PORT || 8080);
const ADMIN_KEY = process.env.ADMIN_KEY || '';
const REVISION = process.env.K_REVISION || 'local';
const VERSION = require('../package.json').version;
const inicio = Date.now();
const store = crearStore();
let piura = null;          // datos abiertos en caché (se refrescan cada 5 min desde la BD)
let piuraLeido = 0;
let listo = false;

// Logs en JSON: Cloud Logging toma 'severity' y 'message' y deja el resto en jsonPayload.
const SEVERIDAD = { info: 'INFO', warn: 'WARNING', error: 'ERROR' };
const log = (o) => console.log(JSON.stringify({ severity: SEVERIDAD[o.level] || 'DEFAULT', message: o.msg, replica: instancia.id(), ...o }));

async function datosAbiertos() {
  if (!piura || Date.now() - piuraLeido > 300000) {
    piura = (await store.datosAbiertos()) || piura;
    piuraLeido = Date.now();
  }
  return piura;
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);

// Encabezados de seguridad + réplica que atendió (sirve para ver el balanceo en las pruebas de carga).
app.use((req, res, next) => {
  const t0 = process.hrtime.bigint();
  res.set({
    'X-Replica': instancia.id(), 'X-Revision': REVISION,
    'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'no-referrer',
    'Strict-Transport-Security': 'max-age=31536000',
  });
  if (req.path.startsWith('/api') || req.path.startsWith('/webhook')) {
    res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' });
    if (req.method === 'OPTIONS') return res.sendStatus(204);
  }
  res.on('finish', () => {
    if (req.path.startsWith('/health')) return;
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    log({ level: res.statusCode >= 500 ? 'error' : 'info', msg: 'http', method: req.method, path: req.path, status: res.statusCode, dur_ms: Math.round(ms * 10) / 10 });
  });
  next();
});
app.use(express.json({ limit: '16kb' }));

const asincrono = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const soloAdmin = (req, res, next) => {
  if (!ADMIN_KEY || req.get('x-admin-key') !== ADMIN_KEY) return res.status(403).json({ ok: false, mensaje: 'Requiere x-admin-key' });
  next();
};

// ---------- salud (sondas de Container Apps) ----------
app.get('/health/live', (req, res) => res.json({ ok: true }));
app.get('/health/ready', asincrono(async (req, res) => {
  if (!listo) return res.status(503).json({ ok: false, mensaje: 'iniciando' });
  await store.ping();
  res.json({ ok: true, store: store.tipo });
}));

app.get('/api/info', (req, res) => res.json({
  servicio: 'reciclaje-api', version: VERSION, replica: instancia.id(), revision: REVISION, store: store.tipo,
  bucket: objetos.habilitado(), ia: ia.uso(), uptime_s: Math.round((Date.now() - inicio) / 1000), region: process.env.REGION || 'local',
}));

app.get('/api/catalogo', (req, res) => res.json({
  categorias: CATEGORIAS,
  residuos: Object.fromEntries(Object.entries(RESIDUOS).map(([id, r]) => [id, { nombre: r.nombre, categoria: r.cat }])),
}));

// ---------- eventos desde Unity (mismo contrato que usaba el prototipo local con n8n) ----------
const manejarEvento = asincrono(async (req, res) => {
  const b = req.body || {};
  const { registro, claves, respuesta } = procesarEvento(b, await datosAbiertos());
  // Si el estudiante se equivoca, la IA genera una retroalimentación personalizada que se ve en el panel del VR.
  if (respuesta.tipo === 'clasificacion' && !respuesta.correcto && ia.habilitada()) {
    const residuo = RESIDUOS[registro.residuo_id];
    const retro = await retroalimentacion(residuo, registro.residuo_id, registro.contenedor);
    if (retro) { respuesta.explicacion_base = respuesta.explicacion; respuesta.explicacion = retro; respuesta.retro_ia = true; claves.push('ia:retro'); }
  }
  const resumen = await store.registrarEvento(registro, claves);
  respuesta.stats = resumen.stats;
  res.status(respuesta.ok ? 200 : 400).json(respuesta);
});

// Una sola llamada a la IA por combinación residuo/contenedor: el resultado se guarda en la BD (tabla ia_cache).
const retroEnCurso = new Map();
async function retroalimentacion(residuo, id, contenedor) {
  const clave = `retro:${id}:${contenedor}`;
  try {
    const guardada = await store.cacheIA(clave);
    if (guardada) return guardada;
    if (!retroEnCurso.has(clave)) {
      retroEnCurso.set(clave, ia.retroalimentacion(residuo, contenedor)
        .then(async (t) => { const texto = t.replace(/\s+/g, ' ').slice(0, 300); await store.guardarCacheIA(clave, texto); return texto; })
        .finally(() => retroEnCurso.delete(clave)));
    }
    // El simulador no espera más de 4 s; si la IA tarda, se usa la explicación fija y la próxima vez ya estará en caché.
    return await Promise.race([retroEnCurso.get(clave), new Promise((r) => setTimeout(() => r(null), 4000))]);
  } catch (e) {
    return null;
  }
}
app.post('/api/eventos', manejarEvento);
app.post('/webhook/reciclaje-evento', manejarEvento);

// ---------- chatbot ReciBot ----------
app.post('/api/chat', asincrono(async (req, res) => {
  const b = req.body || {};
  const actuales = (await store.resumen()).stats;
  const p = await datosAbiertos();
  const reglas = responderChat(b.chatInput ?? b.mensaje, p, actuales);
  let salida = reglas.respuesta, fuente = 'reglas';
  const claves = ['consultas'];
  if (ia.habilitada() && reglas.original.trim()) {
    const historial = (Array.isArray(b.historial) ? b.historial : []).slice(-6)
      .filter((h) => h && typeof h.content === 'string').map((h) => ({ role: h.role, content: h.content.slice(0, 400) }));
    try {
      salida = await ia.chat(reglas.original, historial, p, actuales);
      fuente = 'ia'; claves.push('ia:chat');
    } catch (e) { claves.push('ia:respaldo'); }  // sin IA (cuota, red o clave) ReciBot sigue respondiendo con reglas
  }
  await store.registrarChat({ sesion: String(b.sessionId || '').slice(0, 60), pregunta: reglas.original, reconocido: reglas.reconocido }, claves);
  res.json({ output: salida, text: salida, fuente });
}));

// ---------- clasificador IA de residuos en texto libre ----------
app.post('/api/ia/clasificar', asincrono(async (req, res) => {
  const descripcion = String((req.body || {}).descripcion || '').trim();
  if (descripcion.length < 2 || descripcion.length > 200) return res.status(400).json({ ok: false, mensaje: 'Describe el residuo en 2 a 200 caracteres.' });
  const p = await datosAbiertos();
  let r, claves = ['consultas'];
  try {
    if (!ia.habilitada()) throw new Error('IA no configurada');
    r = await ia.clasificar(descripcion, p);
    claves.push('ia:clasificar');
  } catch (e) {
    r = clasificarPorReglas(descripcion, p); r.aviso = 'Respuesta del modo básico (sin IA): ' + e.message;
    claves.push('ia:respaldo');
  }
  await store.registrarChat({ sesion: String((req.body || {}).sessionId || 'clasificador').slice(0, 60), pregunta: '[clasificador] ' + descripcion, reconocido: r.categoria }, claves);
  res.json({ ok: true, ...r });
}));

// ---------- reportes automáticos (bot RPA) ----------
app.get('/api/reportes', asincrono(async (req, res) => {
  const lista = await store.listarReportes(30);
  res.json(lista.map((x) => ({ id: x.id, creado: x.creado, fecha: x.fecha, origen: x.origen, objeto: x.objeto,
    resumen: x.resumen && x.resumen.resumen, fuente: x.resumen && x.resumen.fuente, url: `/reportes/${x.id}` })));
}));
app.get('/reportes/:id(\\d+)', asincrono(async (req, res) => {
  const r = await store.obtenerReporte(req.params.id);
  if (!r) return res.status(404).send('Reporte no encontrado');
  res.type('html').send(r.html);
}));
app.post('/api/admin/reportes', soloAdmin, asincrono(async (req, res) => {
  const r = await generarReporte({ store, objetos, ia, piura: await datosAbiertos(), horas: Number(req.query.horas || 24), origen: 'endpoint de administración' });
  res.json({ ok: true, ...r, url: `/reportes/${r.id}` });
}));

// ---------- dashboard ----------
const dashboardJson = async () => {
  const r = await store.resumen();
  return {
    generado: new Date().toISOString(), atendido_por: instancia.id(), revision: REVISION,
    stats: r.stats, pruebas: r.pruebas, rechazados: r.rechazados, por_contenedor: r.por_contenedor,
    ia: { ...r.ia, modelo: ia.MODELO, habilitada: ia.habilitada() },
    confusiones: await store.confusiones(5),
    ultimo_reporte: ((u) => (u ? { id: u.id, creado: u.creado, url: `/reportes/${u.id}` } : null))((await store.listarReportes(1))[0]),
    datos_abiertos: await datosAbiertos(),
    ultimos_eventos: await store.ultimosEventos(15), ultimas_consultas_chat: await store.ultimasConsultas(8),
  };
};
app.get('/api/dashboard', asincrono(async (req, res) => res.json(await dashboardJson())));
app.get('/webhook/reciclaje-dashboard', asincrono(async (req, res) => {
  if (String(req.query.formato || '').toLowerCase() === 'json') return res.json(await dashboardJson());
  res.redirect('/');
}));

// ---------- administración (protegido) ----------
const cargarDatos = asincrono(async (req, res) => {
  const d = validarDatosAbiertos(req.body);
  if (!d) return res.status(400).json({ ok: false, mensaje: 'Se espera {fuente, licencia, ambito, anio, grupos:{aprovechable:{pct,t},...}}' });
  await store.guardarDatosAbiertos(d);
  piura = d; piuraLeido = Date.now();
  res.json({ ok: true, mensaje: `Datos abiertos cargados: ${d.ambito} ${d.anio}` });
});
app.post('/api/admin/datos-abiertos', soloAdmin, cargarDatos);
app.post('/api/admin/exportar', soloAdmin, asincrono(async (req, res) => {
  const nombre = `dashboard-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  const destino = await objetos.exportarJson(nombre, await dashboardJson());
  res.json({ ok: Boolean(destino), destino: destino || 'Cloud Storage no configurado (modo local)' });
}));
// Prueba de resiliencia: esta instancia se cae a propósito; Cloud Run la reemplaza y las demás siguen atendiendo.
app.post('/api/admin/caos', soloAdmin, (req, res) => {
  log({ level: 'warn', msg: 'caos', detalle: 'salida forzada de la instancia para la prueba de resiliencia' });
  res.status(202).json({ ok: true, replica: instancia.id(), mensaje: 'La instancia terminará en 300 ms' });
  setTimeout(() => process.exit(1), 300);
});

// ---------- páginas ----------
app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: '5m', extensions: ['html'] }));

app.use((req, res) => res.status(404).json({ ok: false, mensaje: 'Ruta no encontrada' }));
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ ok: false, mensaje: 'JSON no válido' });
  if (err.type === 'entity.too.large') return res.status(413).json({ ok: false, mensaje: 'Cuerpo demasiado grande' });
  log({ level: 'error', msg: 'error_no_controlado', path: req.path, error: err.message });
  res.status(500).json({ ok: false, mensaje: 'Error interno' });
});

async function arrancar() {
  await instancia.cargar();
  const servidor = app.listen(PORT, () => log({ level: 'info', msg: 'escuchando', port: PORT, store: store.tipo, revision: REVISION }));
  // Reintenta la conexión a la BD: al escalar, una réplica nueva puede arrancar antes de que haya conexiones libres.
  for (let intento = 1; ; intento++) {
    try {
      await store.iniciar();
      if (!(await store.datosAbiertos())) {
        let datos, origen;
        try {
          ({ datos, origen } = await objetos.leerResumenDatosAbiertos());
        } catch (e) {
          // Si el bucket aún no responde (p. ej. el permiso IAM se está propagando) se usa la copia de la imagen.
          datos = objetos.resumenLocal(); origen = 'archivo local (bucket no disponible: ' + e.message + ')';
        }
        const d = validarDatosAbiertos(datos);
        if (d) { await store.guardarDatosAbiertos(d); log({ level: 'info', msg: 'datos_abiertos_cargados', origen }); }
      }
      listo = true;
      log({ level: 'info', msg: 'listo', intento });
      break;
    } catch (e) {
      log({ level: 'error', msg: 'inicio_fallido', intento, error: e.message });
      await new Promise((r) => setTimeout(r, Math.min(30000, 2000 * intento)));
    }
  }
  const apagar = (senal) => {
    log({ level: 'info', msg: 'apagando', senal });
    listo = false;
    servidor.close(() => store.cerrar().finally(() => process.exit(0)));
    setTimeout(() => process.exit(0), 10000).unref();
  };
  process.on('SIGTERM', apagar);
  process.on('SIGINT', apagar);
}

if (require.main === module) arrancar();
module.exports = { app };
