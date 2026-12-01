'use strict';
// Cliente de IA generativa con el SDK oficial de OpenAI. Por defecto apunta a Groq, que expone una API
// compatible con OpenAI y sirve el modelo abierto de OpenAI gpt-oss-20b. Cambiando LLM_BASE_URL y LLM_MODEL
// se usa la API de OpenAI directamente sin tocar el código.
const OpenAIMod = require('openai');
const P = require('./prompts');
const { CATEGORIAS } = require('./kb');

const OpenAI = OpenAIMod.default || OpenAIMod;
const CLAVE = process.env.LLM_API_KEY || process.env.GROQ_API_KEY || process.env.OPENAI_API_KEY || '';
const MODELO = process.env.LLM_MODEL || 'openai/gpt-oss-20b';
const BASE_URL = process.env.LLM_BASE_URL || 'https://api.groq.com/openai/v1';
const LIMITE_MIN = Number(process.env.IA_LIMITE_POR_MINUTO || 25); // protege la cuota gratuita del proveedor

let cliente = null;
const uso = { llamadas: 0, fallos: 0, limitadas: 0, ms_total: 0, tokens: 0 };
let ventana = { inicio: Date.now(), n: 0 };
const cache = new Map(); // respuestas recientes (chat y clasificador) para no repetir llamadas idénticas

const habilitada = () => Boolean(CLAVE);
const log = (o) => console.log(JSON.stringify({ severity: o.ok === false ? 'WARNING' : 'INFO', message: 'ia', msg: 'ia', modelo: MODELO, ...o }));

function cuotaDisponible() {
  if (Date.now() - ventana.inicio > 60000) ventana = { inicio: Date.now(), n: 0 };
  if (ventana.n >= LIMITE_MIN) { uso.limitadas++; return false; }
  ventana.n++;
  return true;
}

// Llamada genérica. Con "esquema" pide Structured Outputs (JSON Schema estricto) y devuelve el objeto ya parseado.
async function completar({ tarea, messages, esquema, maxTokens = 400, timeoutMs = 8000, temperatura = 0.2 }) {
  if (!habilitada()) throw new Error('IA no configurada (falta LLM_API_KEY)');
  if (!cuotaDisponible()) throw new Error('límite de llamadas por minuto alcanzado');
  if (!cliente) cliente = new OpenAI({ apiKey: CLAVE, baseURL: BASE_URL, maxRetries: 1 });
  const t0 = Date.now();
  const params = {
    model: MODELO, messages, temperature: temperatura, max_completion_tokens: maxTokens,
  };
  if (/gpt-oss/.test(MODELO)) params.reasoning_effort = 'low'; // menos razonamiento interno = respuestas más rápidas
  if (esquema) params.response_format = { type: 'json_schema', json_schema: { name: tarea, strict: true, schema: esquema } };
  try {
    const r = await cliente.chat.completions.create(params, { timeout: timeoutMs });
    const ms = Date.now() - t0;
    const texto = (r.choices[0].message.content || '').trim();
    uso.llamadas++; uso.ms_total += ms; uso.tokens += (r.usage && r.usage.total_tokens) || 0;
    log({ tarea, ok: true, ms, tokens: r.usage && r.usage.total_tokens });
    if (!texto) throw new Error('respuesta vacía');
    return esquema ? JSON.parse(texto) : texto;
  } catch (e) {
    uso.fallos++;
    log({ tarea, ok: false, ms: Date.now() - t0, error: e.message });
    throw e;
  }
}

function deCache(clave, ttlMs) {
  const v = cache.get(clave);
  if (v && Date.now() - v.t < ttlMs) return v.valor;
  return null;
}
function aCache(clave, valor) {
  cache.set(clave, { t: Date.now(), valor });
  if (cache.size > 500) cache.delete(cache.keys().next().value);
}
// El panel de Unity y el chat muestran texto plano: se quitan marcas de Markdown si el modelo las usa.
const sinMarkdown = (t) => String(t).replace(/\*\*(.+?)\*\*/g, '$1').replace(/^\s*[-*•]\s+/gm, '').replace(/[*_`#]/g, '').trim();
const normal = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

// ---------- tareas ----------
async function clasificar(descripcion, piura) {
  const clave = 'c:' + normal(descripcion);
  const enCache = deCache(clave, 24 * 3600 * 1000);
  if (enCache) return { ...enCache, cache: true };
  const r = await completar({ tarea: 'clasificacion_residuo', messages: P.promptClasificador(descripcion, piura), esquema: P.ESQUEMA_CLASIFICACION, maxTokens: 500 });
  // Validación de la salida: la app no confía ciegamente en el modelo.
  const categoria = CATEGORIAS[r.categoria] ? r.categoria : 'no_aplica';
  const c = CATEGORIAS[categoria];
  const salida = {
    es_residuo: Boolean(r.es_residuo) && categoria !== 'no_aplica',
    residuo: String(r.residuo || descripcion).slice(0, 80),
    categoria,
    contenedor: c ? c.color : '',
    contenedor_nombre: c ? c.nombre : '',
    color_hex: c ? c.hex : '#607D8B',
    confianza: Math.max(0, Math.min(1, Number(r.confianza) || 0)),
    explicacion: String(r.explicacion || '').slice(0, 400),
    preparacion: String(r.preparacion || '').slice(0, 300),
    advertencia: String(r.advertencia || '').slice(0, 300),
    dato_abierto: piura && c ? `En ${piura.ambito} (${piura.anio}) los residuos ${c.nombre.toLowerCase()} son el ${piura.grupos[categoria].pct} % de lo que se genera en las viviendas.` : '',
    modelo: MODELO,
  };
  aCache(clave, salida);
  return salida;
}

async function chat(pregunta, historial, piura, stats) {
  const sinHistorial = !historial.length;
  const clave = 'h:' + normal(pregunta);
  if (sinHistorial) { const v = deCache(clave, 120000); if (v) return v; }
  const bruto = await completar({ tarea: 'recibot_chat', messages: P.promptChat(pregunta, historial, piura, stats), maxTokens: 300, temperatura: 0.3 });
  const texto = sinMarkdown(bruto);
  if (sinHistorial) aCache(clave, texto);
  return texto;
}

async function retroalimentacion(residuo, elegido) {
  return sinMarkdown(await completar({ tarea: 'retro_vr', messages: P.promptRetro(residuo, elegido), maxTokens: 160, timeoutMs: 4000, temperatura: 0.5 }));
}

async function resumenReporte(kpis) {
  return completar({ tarea: 'resumen_reporte', messages: P.promptReporte(kpis), esquema: P.ESQUEMA_REPORTE, maxTokens: 900, timeoutMs: 20000 });
}

module.exports = {
  habilitada, clasificar, chat, retroalimentacion, resumenReporte, MODELO,
  uso: () => ({ ...uso, ms_promedio: uso.llamadas ? Math.round(uso.ms_total / uso.llamadas) : 0, modelo: MODELO, habilitada: habilitada() }),
};
