'use strict';
// Reglas de negocio de la planta de reciclaje. Es la misma lógica que tenían los nodos Code de n8n en el prototipo local,
// pasada a funciones puras para que la API sea stateless.
const { CATEGORIAS, RESIDUOS, quitarTildes } = require('./kb');

const corto = (v, n = 80) => String(v ?? '').slice(0, n);

function datoAbierto(piura, cat) {
  if (!piura || !piura.grupos || !piura.grupos[cat]) return '';
  return `En ${piura.ambito} (${piura.anio}) los residuos ${CATEGORIAS[cat].nombre.toLowerCase()} son el ${piura.grupos[cat].pct}% de lo que se genera en las viviendas (MINAM-SIGERSOL, datosabiertos.gob.pe, ODC-BY).`;
}

// Devuelve { registro, claves, respuesta } sin tocar la base de datos.
function procesarEvento(b, piura) {
  const evento = quitarTildes(b.evento);
  const id = quitarTildes(b.residuo_id);
  const contenedor = quitarTildes(b.contenedor);
  const residuo = RESIDUOS[id];
  const base = { sesion: corto(b.sesion), plataforma: corto(b.plataforma, 20), escena: corto(b.escena), evento: corto(evento, 20),
    residuo_id: corto(id, 40), residuo: residuo ? residuo.nombre : corto(b.residuo_nombre), contenedor: corto(contenedor, 20) };
  let r, resultado, claves;

  if (evento === 'prueba') {
    resultado = 'prueba'; claves = ['pruebas'];
    r = { ok: true, tipo: 'prueba', correcto: true, titulo: 'Conexión con la nube correcta',
      mensaje: `Sesión ${b.sesion || '-'} conectada desde ${b.plataforma || 'Unity'} (escena ${b.escena || '-'}).`,
      explicacion: 'Recoge un residuo de la mesa y llévalo al contenedor de su color.', color_hex: '#1565C0',
      contenedor_correcto: '', dato_abierto: piura ? `Datos abiertos cargados: ${piura.ambito} ${piura.anio}` : 'Datos abiertos aún no cargados' };
  } else if (evento === 'recoger' && residuo) {
    resultado = 'recogido'; claves = ['recogidos'];
    r = { ok: true, tipo: 'chatbot', correcto: true, titulo: `Recogiste: ${residuo.nombre}`,
      mensaje: 'Pista: busca el contenedor que corresponde a este residuo.',
      explicacion: residuo.exp, color_hex: '#37474F', contenedor_correcto: '', dato_abierto: '' };
  } else if (evento === 'clasificar' && residuo && CATEGORIAS[contenedor]) {
    const correcto = residuo.cat === contenedor;
    const c = CATEGORIAS[residuo.cat];
    resultado = correcto ? 'acierto' : 'error';
    claves = correcto ? ['aciertos', 'ok:' + contenedor] : ['errores', 'err:' + contenedor];
    r = { ok: true, tipo: 'clasificacion', correcto,
      titulo: correcto ? `¡Correcto! ${residuo.nombre} va al ${c.color}` : `Incorrecto: ${residuo.nombre} no va al ${CATEGORIAS[contenedor].color}`,
      mensaje: correcto ? `Contenedor ${c.nombre} (${c.color}).` : `Va al contenedor ${c.nombre} (${c.color}). El residuo volvió a la mesa, inténtalo otra vez.`,
      explicacion: residuo.exp, color_hex: correcto ? '#2E7D32' : '#C62828',
      contenedor_correcto: residuo.cat, dato_abierto: datoAbierto(piura, residuo.cat) };
  } else if (evento === 'consulta') {
    resultado = 'consulta'; claves = ['consultas'];
    if (residuo) {
      const c = CATEGORIAS[residuo.cat];
      r = { ok: true, tipo: 'chatbot', correcto: true, titulo: `ReciBot: ${residuo.nombre}`,
        mensaje: `Va al contenedor ${c.color} (${c.nombre}).`, explicacion: residuo.exp, color_hex: '#1565C0',
        contenedor_correcto: residuo.cat, dato_abierto: datoAbierto(piura, residuo.cat) };
    } else {
      r = { ok: true, tipo: 'chatbot', correcto: true, titulo: 'ReciBot - código de colores',
        mensaje: 'Verde: aprovechables. Marrón: orgánicos. Negro: no aprovechables. Rojo: peligrosos.',
        explicacion: 'Trae un residuo en la mano y te digo a dónde va. También puedes escribirme en el chat web.',
        color_hex: '#1565C0', contenedor_correcto: '', dato_abierto: datoAbierto(piura, 'organico') };
    }
  } else {
    resultado = 'rechazado'; claves = ['rechazados'];
    r = { ok: false, tipo: 'error', correcto: false, titulo: 'Evento no reconocido',
      mensaje: `evento="${corto(b.evento)}", residuo_id="${corto(b.residuo_id)}", contenedor="${corto(b.contenedor)}"`,
      explicacion: 'Revise que residuo_id exista en el catálogo (GET /api/catalogo).',
      color_hex: '#B71C1C', contenedor_correcto: '', dato_abierto: '' };
  }
  return { registro: { ...base, resultado }, claves, respuesta: r };
}

const COLORES = { verde: 'aprovechable', marron: 'organico', cafe: 'organico', negro: 'no_aprovechable', rojo: 'peligroso' };

// Chatbot por reglas: no usa modelos de pago ni claves de API.
function responderChat(textoOriginal, piura, statsActuales) {
  const original = String(textoOriginal || '').slice(0, 300);
  const t = quitarTildes(original);
  const colorPedido = Object.keys(COLORES).find((k) => new RegExp(`\\b${k}\\b`).test(t));
  let mejor = null, largo = 0;
  for (const r of Object.values(RESIDUOS)) {
    for (const s of [quitarTildes(r.nombre), ...r.sin]) {
      if (t.includes(s) && s.length > largo) { mejor = r; largo = s.length; }
    }
  }
  let respuesta;
  if (!t || /^(hola|buenas|ayuda|help|que puedes|menu)/.test(t)) {
    respuesta = 'Hola, soy ReciBot de la planta de reciclaje. Pregúntame dónde va un residuo (por ejemplo: "¿dónde boto una pila?"), qué va en un color ("¿qué va en el marrón?"), "cómo vamos" para ver las estadísticas o "datos de Piura".';
  } else if (/estadistic|como vamos|como voy|puntaje|resultado|aciertos/.test(t)) {
    const e = statsActuales;
    respuesta = `Hasta ahora en la planta: ${e.recogidos} residuos recogidos, ${e.aciertos} aciertos, ${e.errores} errores (precisión ${e.tasa_acierto}%) y ${e.consultas} consultas.`;
  } else if (/piura|minam|dato|abierto|sigersol/.test(t)) {
    respuesta = piura
      ? `Según ${piura.fuente} (${piura.ambito}, ${piura.anio}): aprovechables ${piura.grupos.aprovechable.pct}%, orgánicos ${piura.grupos.organico.pct}%, no aprovechables ${piura.grupos.no_aprovechable.pct}% y peligrosos ${piura.grupos.peligroso.pct}% de los residuos domiciliarios. Licencia ${piura.licencia}.`
      : 'Todavía no se cargaron los datos abiertos del MINAM.';
  } else if (mejor) {
    const c = CATEGORIAS[mejor.cat];
    const dato = datoAbierto(piura, mejor.cat);
    respuesta = `${mejor.nombre}: va al contenedor ${c.color.toUpperCase()} (${c.nombre}). ${mejor.exp}${dato ? ' ' + dato : ''}`;
  } else if (colorPedido) {
    const c = CATEGORIAS[COLORES[colorPedido]];
    respuesta = `El contenedor ${c.color} es para ${c.nombre.toLowerCase()}: ${c.ejemplos}.`;
  } else if (/color|tacho|contenedor|norma|ntp/.test(t)) {
    respuesta = 'Código de colores NTP 900.058:2019 (ámbito municipal): verde para aprovechables, marrón para orgánicos, negro para no aprovechables y rojo para peligrosos.';
  } else {
    respuesta = 'No reconocí ese residuo. Prueba con algo como "botella", "pila", "cáscara", "periódico", "foco" o "pañal", o escribe "ayuda".';
  }
  return { respuesta, original, reconocido: mejor ? mejor.nombre : (colorPedido || '-') };
}

function validarDatosAbiertos(b) {
  const grupos = ['aprovechable', 'organico', 'no_aprovechable', 'peligroso'];
  if (!b || !b.grupos || !grupos.every((g) => b.grupos[g] && typeof b.grupos[g].pct === 'number')) return null;
  return {
    fuente: String(b.fuente || 'MINAM - SIGERSOL'), licencia: String(b.licencia || 'ODC-BY 1.0'),
    url: String(b.url || ''), ambito: String(b.ambito || 'provincia de Piura'), anio: b.anio,
    fecha_consulta: b.fecha_consulta || null, distritos: b.distritos || null, total_t: b.total_t || null,
    grupos: Object.fromEntries(grupos.map((g) => [g, { pct: Number(b.grupos[g].pct), t: Number(b.grupos[g].t || 0) }])),
    componentes: Array.isArray(b.componentes) ? b.componentes.slice(0, 40) : [],
  };
}

// Respaldo sin IA: busca el residuo por sinónimos del catálogo.
function clasificarPorReglas(texto, piura) {
  const t = quitarTildes(texto);
  let mejor = null, largo = 0;
  for (const r of Object.values(RESIDUOS)) {
    for (const s of [quitarTildes(r.nombre), ...r.sin]) if (t.includes(s) && s.length > largo) { mejor = r; largo = s.length; }
  }
  if (!mejor) {
    return { es_residuo: false, residuo: String(texto).slice(0, 80), categoria: 'no_aplica', contenedor: '', contenedor_nombre: '', color_hex: '#607D8B',
      confianza: 0, explicacion: 'No lo encontré en el catálogo básico. Intenta describirlo con otras palabras.', preparacion: '', advertencia: '', dato_abierto: '', modelo: 'reglas' };
  }
  const c = CATEGORIAS[mejor.cat];
  return { es_residuo: true, residuo: mejor.nombre, categoria: mejor.cat, contenedor: c.color, contenedor_nombre: c.nombre, color_hex: c.hex,
    confianza: 0.6, explicacion: mejor.exp, preparacion: '', advertencia: '', dato_abierto: datoAbierto(piura, mejor.cat), modelo: 'reglas' };
}

module.exports = { clasificarPorReglas, procesarEvento, responderChat, validarDatosAbiertos, datoAbierto, CATEGORIAS, RESIDUOS };
