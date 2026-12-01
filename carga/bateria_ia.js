// Batería de prueba del clasificador IA (objetivo: acertar al menos 9 de 10).
// Uso: node carga/bateria_ia.js https://reciclaje-api-xxxx.run.app
const URL = (process.argv[2] || 'http://localhost:8080').replace(/\/$/, '');
const CASOS = [
  ['vaso de tecnopor con restos de arroz', 'no_aprovechable'],
  ['botella de gaseosa de plástico vacía', 'aprovechable'],
  ['cáscaras de huevo y restos de verduras', 'organico'],
  ['foco ahorrador quemado', 'peligroso'],
  ['caja de pizza con mucha grasa', 'no_aprovechable'],
  ['lata de atún enjuagada', 'aprovechable'],
  ['jarabe para la tos vencido', 'peligroso'],
  ['pañal usado', 'no_aprovechable'],
  ['periódico seco de ayer', 'aprovechable'],
  ['hojas secas del jardín', 'organico'],
];
(async () => {
  let ok = 0; const filas = [];
  for (const [desc, esperado] of CASOS) {
    const t0 = Date.now();
    const r = await fetch(URL + '/api/ia/clasificar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ descripcion: desc, sessionId: 'bateria-ia' }) });
    const d = await r.json(); const ms = Date.now() - t0;
    const bien = d.categoria === esperado; if (bien) ok++;
    filas.push({ descripcion: desc, esperado, obtenido: d.categoria, confianza: d.confianza, modelo: d.modelo, ms, resultado: bien ? 'OK' : 'FALLO' });
    console.log(`${bien ? '✔' : '✘'} ${desc.padEnd(42)} esperado=${esperado.padEnd(16)} obtenido=${String(d.categoria).padEnd(16)} ${ms} ms (${d.modelo})`);
  }
  const prom = Math.round(filas.reduce((a, f) => a + f.ms, 0) / filas.length);
  console.log(`\nAciertos: ${ok}/${CASOS.length} · latencia promedio ${prom} ms`);
  require('fs').mkdirSync('resultados', { recursive: true });
  require('fs').writeFileSync('resultados/bateria_ia.json', JSON.stringify({ url: URL, fecha: new Date().toISOString(), aciertos: ok, total: CASOS.length, latencia_promedio_ms: prom, casos: filas }, null, 2));
  console.log('Guardado en resultados/bateria_ia.json');
})();
