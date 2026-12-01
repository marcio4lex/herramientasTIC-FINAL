// Prueba de resiliencia: carga constante y, a los 90 s y a los 180 s, se tumba una instancia a propósito
// (POST /api/admin/caos). Se mide cuántas peticiones fallan y cuánto tarda el servicio en estabilizarse.
// Uso: k6 run -e URL=https://... -e ADMIN_KEY=... --out json=resultados/resiliencia.json carga/prueba_resiliencia.js
import http from 'k6/http';
import { sleep } from 'k6';
import { usuarioPlanta, BASE } from './comun.js';

const F = Number(__ENV.ESCALA || 1);
const d = (s) => `${Math.max(5, Math.round(s * F))}s`;

export const options = {
  scenarios: {
    trafico: { executor: 'constant-vus', vus: 60, duration: d(300), exec: 'trafico' },
    caos: { executor: 'shared-iterations', vus: 1, iterations: 2, startTime: d(90), exec: 'caos', maxDuration: d(200) },
  },
  thresholds: {
    'http_req_failed{scenario:trafico}': ['rate<0.02'],
  },
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
};

export function trafico() {
  usuarioPlanta();
  sleep(0.5 + Math.random());
}

export function caos() {
  const r = http.post(`${BASE}/api/admin/caos`, '{}', {
    headers: { 'Content-Type': 'application/json', 'x-admin-key': __ENV.ADMIN_KEY || '' },
    tags: { endpoint: 'caos' },
  });
  console.log(`CAOS ${new Date().toISOString()} -> ${r.status} ${r.body}`);
  sleep(Math.max(5, 90 * F)); // la segunda caída llega ~90 s después
}
