'use strict';
// Bot de reportes (RPA). Se ejecuta como Cloud Run Job; Cloud Scheduler lo lanza todos los días a las 07:00 (hora de Lima).
// También se puede correr a mano: node src/bot/reporte.js
const { crearStore } = require('../store');
const objetos = require('../objetos');
const ia = require('../ia');
const { generarReporte } = require('../reporte');

(async () => {
  const store = crearStore();
  const t0 = Date.now();
  try {
    await store.iniciar();
    const piura = await store.datosAbiertos();
    const horas = Number(process.env.REPORTE_HORAS || 24);
    const r = await generarReporte({ store, objetos, ia, piura, horas, origen: process.env.CLOUD_RUN_JOB ? 'Cloud Scheduler' : 'ejecución manual' });
    console.log(JSON.stringify({ severity: 'INFO', message: 'reporte_generado', msg: 'reporte_generado', ...r, ms: Date.now() - t0 }));
    await store.cerrar();
    process.exit(0);
  } catch (e) {
    console.error(JSON.stringify({ severity: 'ERROR', message: 'reporte_fallido', msg: 'reporte_fallido', error: e.message }));
    await store.cerrar().catch(() => {});
    process.exit(1); // Cloud Run Job reintenta según max_retries
  }
})();
