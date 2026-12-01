'use strict';
// Pruebas de la API con el almacenamiento en memoria: node --test test/
const test = require('node:test');
const assert = require('node:assert');
const { app } = require('../src/server');

let base, srv;
test.before(() => new Promise((ok) => { srv = app.listen(0, () => { base = `http://127.0.0.1:${srv.address().port}`; ok(); }); }));
test.after(() => srv.close());
const post = (p, b) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });

test('clasificación correcta suma un acierto', async () => {
  const r = await post('/api/eventos', { evento: 'clasificar', residuo_id: 'pila', contenedor: 'peligroso', plataforma: 'VR' });
  const d = await r.json();
  assert.equal(r.status, 200);
  assert.equal(d.correcto, true);
  assert.equal(d.contenedor_correcto, 'peligroso');
  assert.equal(d.stats.aciertos, 1);
});

test('clasificación incorrecta indica el contenedor correcto', async () => {
  const d = await (await post('/webhook/reciclaje-evento', { evento: 'clasificar', residuo_id: 'fluorescente', contenedor: 'no_aprovechable' })).json();
  assert.equal(d.correcto, false);
  assert.match(d.titulo, /no va al negro/);
  assert.equal(d.stats.errores, 1);
});

test('evento desconocido devuelve 400', async () => {
  const r = await post('/api/eventos', { evento: 'clasificar', residuo_id: 'no_existe', contenedor: 'verde' });
  assert.equal(r.status, 400);
});

test('JSON mal formado devuelve 400', async () => {
  const r = await fetch(base + '/api/eventos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{malo' });
  assert.equal(r.status, 400);
});

test('chatbot reconoce la pila', async () => {
  const d = await (await post('/api/chat', { chatInput: '¿Dónde boto una pila?' })).json();
  assert.match(d.output, /ROJO/);
});

test('endpoints de administración están protegidos', async () => {
  const r = await post('/api/admin/caos', {});
  assert.equal(r.status, 403);
});

test('dashboard JSON trae estadísticas y réplica', async () => {
  const r = await fetch(base + '/api/dashboard');
  const d = await r.json();
  assert.ok(r.headers.get('x-replica'));
  assert.equal(d.stats.consultas, 1);
  assert.ok(Array.isArray(d.ultimos_eventos));
});

test('clasificador sin IA usa el modo básico', async () => {
  const d = await (await post('/api/ia/clasificar', { descripcion: 'una pila vieja' })).json();
  assert.equal(d.categoria, 'peligroso');
  assert.equal(d.modelo, 'reglas');
});

test('clasificador valida la longitud', async () => {
  const r = await post('/api/ia/clasificar', { descripcion: 'x' });
  assert.equal(r.status, 400);
});

test('reportes se listan y el generador está protegido', async () => {
  const r = await fetch(base + '/api/reportes');
  assert.equal(r.status, 200);
  assert.equal((await post('/api/admin/reportes', {})).status, 403);
});
