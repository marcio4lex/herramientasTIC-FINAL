'use strict';
// Generador del reporte diario. Lo usa el bot (Cloud Run Job programado con Cloud Scheduler) y el endpoint
// de administración. Automatiza la tarea repetitiva de compilar indicadores, redactar el resumen y publicarlo.
const { CATEGORIAS } = require('./kb');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const NOMBRE_COLOR = Object.fromEntries(Object.entries(CATEGORIAS).map(([k, c]) => [k, `${c.color} (${c.nombre})`]));

function resumenRespaldo(k) {
  const top = k.confusiones[0];
  return {
    resumen: `En las últimas ${k.horas} horas se registraron ${k.periodo.eventos} eventos con una precisión de ${k.periodo.precision} %. En total la planta acumula ${k.acumulado.aciertos} aciertos y ${k.acumulado.errores} errores (${k.acumulado.tasa_acierto} % de precisión).`,
    hallazgos: [
      `Precisión del periodo: ${k.periodo.precision} % (${k.periodo.aciertos} aciertos y ${k.periodo.errores} errores).`,
      top ? `La confusión más frecuente fue ${top.residuo} en el contenedor ${NOMBRE_COLOR[top.contenedor] || top.contenedor} (${top.veces} veces).` : 'No se registraron errores de clasificación.',
      `Consultas a ReciBot en el periodo: ${k.periodo.consultas}.`,
    ],
    recomendaciones: ['Repasar en clase los residuos más confundidos.', 'Usar el clasificador IA antes de la práctica en VR.', 'Revisar los datos de Piura para dimensionar cada contenedor.'],
    residuo_a_reforzar: top ? top.residuo : '-',
  };
}

async function generarReporte({ store, objetos, ia, piura, horas = 24, origen = 'manual' }) {
  const ahora = new Date();
  const acumulado = await store.resumen();
  const periodo = await store.periodo(horas);
  const confusiones = await store.confusiones(5);
  const kpis = {
    horas,
    generado: ahora.toISOString(),
    periodo: { ...periodo, precision: pct(periodo.aciertos, periodo.aciertos + periodo.errores) },
    acumulado: acumulado.stats,
    por_contenedor: acumulado.por_contenedor,
    confusiones,
    datos_abiertos_piura: piura ? { anio: piura.anio, porcentajes: Object.fromEntries(Object.entries(piura.grupos).map(([g, v]) => [g, v.pct])) } : null,
  };

  let resumen, fuente = 'ia';
  try {
    if (!ia.habilitada()) throw new Error('IA no configurada');
    resumen = await ia.resumenReporte(kpis);
    if (!Array.isArray(resumen.hallazgos) || !Array.isArray(resumen.recomendaciones)) throw new Error('formato inesperado');
    // El modelo a veces devuelve viñetas vacías: se descartan y se dejan como máximo 3.
    const limpiar = (l) => l.map((t) => String(t || '').trim()).filter(Boolean).slice(0, 3);
    resumen.hallazgos = limpiar(resumen.hallazgos);
    resumen.recomendaciones = limpiar(resumen.recomendaciones);
    await store.sumar(['ia:reporte']);
  } catch (e) {
    resumen = resumenRespaldo(kpis); fuente = 'reglas (' + e.message + ')';
    await store.sumar(['ia:respaldo']);
  }

  const fechaLima = ahora.toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'full', timeStyle: 'short' });
  const filasCont = Object.entries(kpis.por_contenedor).map(([k, v]) => {
    const c = CATEGORIAS[k];
    return `<tr><td><i style="background:${c.hex}"></i>${esc(c.nombre)} (${c.color})</td><td>${v.ok}</td><td>${v.err}</td><td>${pct(v.ok, v.ok + v.err)} %</td><td>${piura ? piura.grupos[k].pct + ' %' : '-'}</td></tr>`;
  }).join('');
  const filasConf = confusiones.map((x) => `<tr><td>${esc(x.residuo)}</td><td>${esc(NOMBRE_COLOR[x.contenedor] || x.contenedor)}</td><td>${x.veces}</td></tr>`).join('') || '<tr><td colspan="3">Sin errores registrados</td></tr>';
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Reporte diario · Planta de Reciclaje VR</title><style>
body{font-family:Segoe UI,Arial,sans-serif;max-width:860px;margin:0 auto;padding:24px;color:#1d2b24}
h1{color:#1b5e20;margin:0}h2{color:#2e7d32;font-size:17px;margin-top:26px}.sub{color:#5b6b63;font-size:13px}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:16px}.k{background:#f1f8f2;border-radius:8px;padding:10px 12px}.k b{display:block;font-size:24px}.k span{font-size:11px;color:#5b6b63;text-transform:uppercase}
table{width:100%;border-collapse:collapse;font-size:13px}th,td{padding:6px 8px;border-bottom:1px solid #e0e6e2;text-align:left}th{background:#1b5e20;color:#fff}
td i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px}.ia{background:#e8f5e9;border-left:4px solid #2e7d32;padding:12px 14px;border-radius:6px}
footer{margin-top:28px;font-size:11px;color:#78909c}</style></head><body>
<h1>Reporte diario de la planta de reciclaje</h1><div class="sub">${esc(fechaLima)} · periodo: últimas ${horas} h · generado por el bot de reportes (${esc(origen)})</div>
<div class="kpis"><div class="k"><span>Eventos del periodo</span><b>${periodo.eventos}</b></div><div class="k"><span>Precisión del periodo</span><b>${kpis.periodo.precision} %</b></div>
<div class="k"><span>Aciertos acumulados</span><b>${acumulado.stats.aciertos}</b></div><div class="k"><span>Consultas del periodo</span><b>${periodo.consultas}</b></div></div>
<h2>Resumen (IA generativa)</h2><div class="ia"><p>${esc(resumen.resumen)}</p><b>Hallazgos</b><ul>${resumen.hallazgos.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
<b>Recomendaciones</b><ul>${resumen.recomendaciones.map((h) => `<li>${esc(h)}</li>`).join('')}</ul><p><b>Residuo a reforzar:</b> ${esc(resumen.residuo_a_reforzar)}</p></div>
<h2>Clasificaciones acumuladas por contenedor</h2><table><tr><th>Contenedor</th><th>Aciertos</th><th>Errores</th><th>Precisión</th><th>Peso en Piura (MINAM)</th></tr>${filasCont}</table>
<h2>Confusiones más frecuentes</h2><table><tr><th>Residuo</th><th>Lo dejaron en</th><th>Veces</th></tr>${filasConf}</table>
<footer>Fuente del resumen: ${esc(fuente)}. Datos abiertos: MINAM-SIGERSOL, licencia ODC-BY 1.0. Reporte generado automáticamente; no requiere intervención manual.</footer></body></html>`;

  const eventos = await store.eventosDesde(horas);
  const csv = ['timestamp;sesion;plataforma;evento;residuo;contenedor;resultado',
    ...eventos.map((e) => [new Date(e.ts).toISOString(), e.sesion, e.plataforma, e.evento, e.residuo, e.contenedor, e.resultado].map((v) => String(v ?? '').replace(/;/g, ',')).join(';'))].join('\n');

  const sello = ahora.toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const objeto = await objetos.guardarTexto(`reportes/reporte-${sello}.html`, html, 'text/html; charset=utf-8');
  await objetos.guardarTexto(`reportes/eventos-${sello}.csv`, '﻿' + csv, 'text/csv; charset=utf-8');
  const id = await store.guardarReporte({ fecha: ahora.toLocaleDateString('sv-SE', { timeZone: 'America/Lima' }), objeto: objeto || 'local', origen, resumen: { ...resumen, fuente, kpis }, html });
  return { id, objeto, fuente, eventos_periodo: periodo.eventos };
}

module.exports = { generarReporte };
