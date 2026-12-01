// Prueba de pico: de 10 a 300 usuarios en 30 segundos, como cuando un salón entero entra a la vez.
import { sleep } from 'k6';
import { usuarioPlanta } from './comun.js';

const F = Number(__ENV.ESCALA || 1);
const d = (s) => `${Math.max(5, Math.round(s * F))}s`;

export const options = {
  scenarios: {
    pico: {
      executor: 'ramping-vus',
      startVUs: 10,
      stages: [
        { duration: d(60), target: 10 },
        { duration: d(30), target: 300 },
        { duration: d(120), target: 300 },
        { duration: d(30), target: 10 },
        { duration: d(60), target: 10 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.02'],
    http_req_duration: ['p(95)<1500'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

export default function () {
  usuarioPlanta();
  sleep(0.5 + Math.random());
}
