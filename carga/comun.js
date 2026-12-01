// Funciones compartidas por las pruebas de k6.
import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

export const BASE = (__ENV.URL || 'http://localhost:8080').replace(/\/$/, '');
// Cuenta qué instancia atendió cada petición (cabecera X-Replica) para evidenciar el autoescalado.
export const porInstancia = new Counter('peticiones_por_instancia');

const RESIDUOS = {
  botella_pet: 'aprovechable', lata_aluminio: 'aprovechable', periodico: 'aprovechable', carton: 'aprovechable',
  cascara_platano: 'organico', restos_comida: 'organico', pila: 'peligroso', fluorescente: 'peligroso',
  papel_higienico: 'no_aprovechable', panal: 'no_aprovechable',
};
const IDS = Object.keys(RESIDUOS);
const CONT = ['aprovechable', 'organico', 'no_aprovechable', 'peligroso'];
const PREGUNTAS = ['¿dónde boto una pila?', '¿qué va en el marrón?', 'datos de Piura', 'botella de plástico', 'cómo vamos'];
const JSON_HDR = { headers: { 'Content-Type': 'application/json' } };

function registrar(res, nombre) {
  porInstancia.add(1, { instancia: res.headers['X-Replica'] || 'sin-cabecera' });
  check(res, { [`${nombre} 2xx`]: (r) => r.status >= 200 && r.status < 300 });
}

// Simula a un usuario de la planta: recoge, clasifica (acierta el 70 %), mira el dashboard o pregunta al chat.
export function usuarioPlanta() {
  const dado = Math.random();
  const id = IDS[Math.floor(Math.random() * IDS.length)];
  const sesion = `k6-${__VU}`;
  if (dado < 0.3) {
    registrar(http.post(`${BASE}/api/eventos`, JSON.stringify({ evento: 'recoger', residuo_id: id, plataforma: 'K6', sesion }), { ...JSON_HDR, tags: { endpoint: 'eventos' } }), 'recoger');
  } else if (dado < 0.6) {
    const cont = Math.random() < 0.7 ? RESIDUOS[id] : CONT[Math.floor(Math.random() * 4)];
    registrar(http.post(`${BASE}/api/eventos`, JSON.stringify({ evento: 'clasificar', residuo_id: id, contenedor: cont, plataforma: 'K6', sesion }), { ...JSON_HDR, tags: { endpoint: 'eventos' } }), 'clasificar');
  } else if (dado < 0.8) {
    registrar(http.get(`${BASE}/api/dashboard`, { tags: { endpoint: 'dashboard' } }), 'dashboard');
  } else if (dado < 0.9) {
    const p = PREGUNTAS[Math.floor(Math.random() * PREGUNTAS.length)];
    registrar(http.post(`${BASE}/api/chat`, JSON.stringify({ chatInput: p, sessionId: sesion }), { ...JSON_HDR, tags: { endpoint: 'chat' } }), 'chat');
  } else {
    registrar(http.get(`${BASE}/`, { tags: { endpoint: 'pagina' } }), 'pagina');
  }
}
