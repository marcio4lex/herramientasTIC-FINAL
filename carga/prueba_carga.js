// Prueba de carga escalonada: sube hasta 150 usuarios virtuales y mantiene la carga.
// Uso: k6 run -e URL=https://... --out json=resultados/carga.json carga/prueba_carga.js
import { sleep } from 'k6';
import { usuarioPlanta } from './comun.js';

const F = Number(__ENV.ESCALA || 1); // ESCALA=0.1 acorta los tiempos para una prueba rápida
const d = (s) => `${Math.max(5, Math.round(s * F))}s`;

export const options = {
  scenarios: {
    carga: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: d(60), target: 20 },
        { duration: d(120), target: 80 },
        { duration: d(120), target: 150 },
        { duration: d(180), target: 150 },
        { duration: d(60), target: 0 },
      ],
      gracefulRampDown: '10s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],          // menos de 1 % de errores
    http_req_duration: ['p(95)<800'],        // meta de latencia p95
    'http_req_duration{endpoint:eventos}': ['p(95)<800'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

export default function () {
  usuarioPlanta();
  sleep(0.5 + Math.random());
}
