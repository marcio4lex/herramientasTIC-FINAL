'use strict';
// Capa de datos. Con DATABASE_URL (o PGHOST) usa PostgreSQL; sin eso guarda en memoria (solo para pruebas locales).
// El estado vive en la base de datos, así cualquier réplica del contenedor puede atender cualquier petición.
const instancia = require('./instancia');

const CONTENEDORES = ['aprovechable', 'organico', 'no_aprovechable', 'peligroso'];

function armarStats(mapa) {
  const v = (k) => Number(mapa[k] || 0);
  const aciertos = v('aciertos'), errores = v('errores');
  const total = aciertos + errores;
  return {
    stats: {
      recogidos: v('recogidos'), aciertos, errores, consultas: v('consultas'),
      tasa_acierto: total ? Math.round((aciertos / total) * 1000) / 10 : 0,
    },
    pruebas: v('pruebas'),
    rechazados: v('rechazados'),
    por_contenedor: Object.fromEntries(CONTENEDORES.map((c) => [c, { ok: v('ok:' + c), err: v('err:' + c) }])),
    ia: { clasificaciones: v('ia:clasificar'), chat: v('ia:chat'), retroalimentaciones: v('ia:retro'), reportes: v('ia:reporte'), respaldo_reglas: v('ia:respaldo') },
  };
}

// ---------------- memoria ----------------
class MemoriaStore {
  constructor() { this.tipo = 'memoria'; this.c = {}; this.eventos = []; this.chat = []; this.abiertos = null; }
  async iniciar() {}
  async ping() { return true; }
  _sumar(claves) { for (const k of claves) this.c[k] = (this.c[k] || 0) + 1; }
  async registrarEvento(e, claves) {
    this.eventos.unshift({ ...e, ts: new Date().toISOString(), replica: instancia.id() });
    if (this.eventos.length > 500) this.eventos.length = 500;
    this._sumar(claves);
    return armarStats(this.c);
  }
  async registrarChat(ch, claves) {
    this.chat.unshift({ ...ch, ts: new Date().toISOString(), replica: instancia.id() });
    if (this.chat.length > 200) this.chat.length = 200;
    this._sumar(claves);
    return armarStats(this.c);
  }
  async resumen() { return armarStats(this.c); }
  async ultimosEventos(n) { return this.eventos.slice(0, n); }
  async ultimasConsultas(n) { return this.chat.slice(0, n); }
  async datosAbiertos() { return this.abiertos; }
  async guardarDatosAbiertos(d) { this.abiertos = d; }
  async sumar(claves) { this._sumar(claves); }
  async cacheIA(clave) { return (this.cache || {})[clave] || null; }
  async guardarCacheIA(clave, texto) { (this.cache = this.cache || {})[clave] = texto; }
  async confusiones(n) {
    const m = {};
    for (const e of this.eventos) if (e.resultado === 'error') { const k = e.residuo + '|' + e.contenedor; m[k] = (m[k] || 0) + 1; }
    return Object.entries(m).map(([k, v]) => ({ residuo: k.split('|')[0], contenedor: k.split('|')[1], veces: v })).sort((a, b) => b.veces - a.veces).slice(0, n);
  }
  async periodo(horas) {
    const desde = Date.now() - horas * 3600000;
    const ev = this.eventos.filter((e) => new Date(e.ts).getTime() >= desde);
    const c = (f) => ev.filter(f).length;
    const porPlat = {};
    for (const e of ev) porPlat[e.plataforma || '-'] = (porPlat[e.plataforma || '-'] || 0) + 1;
    return { eventos: ev.length, aciertos: c((e) => e.resultado === 'acierto'), errores: c((e) => e.resultado === 'error'),
      recogidos: c((e) => e.resultado === 'recogido'), consultas: c((e) => e.resultado === 'consulta') + this.chat.filter((x) => new Date(x.ts).getTime() >= desde).length, por_plataforma: porPlat };
  }
  async eventosDesde(horas) { const d = Date.now() - horas * 3600000; return this.eventos.filter((e) => new Date(e.ts).getTime() >= d); }
  async guardarReporte(r) { this.reportes = this.reportes || []; const id = this.reportes.length + 1; this.reportes.unshift({ id, ...r, creado: new Date().toISOString() }); return id; }
  async listarReportes(n) { return (this.reportes || []).slice(0, n).map(({ html, ...x }) => x); }
  async obtenerReporte(id) { return (this.reportes || []).find((x) => x.id === Number(id)) || null; }
  async cerrar() {}
}

// ---------------- PostgreSQL ----------------
class PgStore {
  constructor() {
    const { Pool } = require('pg');
    // Cloud SQL firma su certificado con una CA propia de la instancia: se valida contra esa CA (PGSSL_CA)
    // y se omite el nombre de host porque la conexión es por IP privada.
    let ssl = false;
    if (process.env.PGSSLMODE !== 'disable') {
      ssl = process.env.PGSSL_CA
        ? { ca: process.env.PGSSL_CA, rejectUnauthorized: true, checkServerIdentity: () => undefined }
        : { rejectUnauthorized: process.env.PGSSL_REJECT_UNAUTHORIZED !== 'false' };
    }
    this.tipo = 'postgresql';
    this.pool = new Pool({
      connectionString: process.env.DATABASE_URL || undefined, // si no hay URL, usa PGHOST, PGUSER, PGPASSWORD, PGDATABASE
      ssl,
      max: Number(process.env.PG_POOL_MAX || 10),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
      statement_timeout: 5000,
    });
    this.pool.on('error', (err) => console.error(JSON.stringify({ level: 'error', msg: 'pg_pool', error: err.message })));
  }

  async iniciar() {
    const cli = await this.pool.connect();
    try {
      // Varias réplicas arrancan a la vez: el candado evita que dos creen las tablas al mismo tiempo.
      await cli.query('SELECT pg_advisory_lock(912058)');
      await cli.query(`
        CREATE TABLE IF NOT EXISTS eventos (
          id bigserial PRIMARY KEY, ts timestamptz NOT NULL DEFAULT now(),
          sesion text, plataforma text, escena text, evento text NOT NULL,
          residuo_id text, residuo text, contenedor text, resultado text, replica text);
        CREATE INDEX IF NOT EXISTS eventos_ts_idx ON eventos (ts DESC);
        CREATE TABLE IF NOT EXISTS chat (
          id bigserial PRIMARY KEY, ts timestamptz NOT NULL DEFAULT now(),
          sesion text, pregunta text, reconocido text, replica text);
        CREATE INDEX IF NOT EXISTS chat_ts_idx ON chat (ts DESC);
        CREATE TABLE IF NOT EXISTS contadores (clave text PRIMARY KEY, valor bigint NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS datos_abiertos (id int PRIMARY KEY, contenido jsonb NOT NULL, cargado timestamptz NOT NULL DEFAULT now());
        CREATE TABLE IF NOT EXISTS ia_cache (clave text PRIMARY KEY, texto text NOT NULL, creado timestamptz NOT NULL DEFAULT now());
        CREATE TABLE IF NOT EXISTS reportes (
          id bigserial PRIMARY KEY, creado timestamptz NOT NULL DEFAULT now(), fecha date NOT NULL,
          objeto text, origen text, resumen jsonb, html text);
      `);
    } finally {
      await cli.query('SELECT pg_advisory_unlock(912058)').catch(() => {});
      cli.release();
    }
  }

  async ping() { await this.pool.query('SELECT 1'); return true; }

  async leerContadores() {
    const r = await this.pool.query('SELECT clave, valor FROM contadores');
    return Object.fromEntries(r.rows.map((x) => [x.clave, Number(x.valor)]));
  }

  // Un solo statement: inserta el evento y suma los contadores de forma atómica.
  async registrarEvento(e, claves) {
    await this.pool.query(
      `WITH ins AS (
         INSERT INTO eventos (sesion, plataforma, escena, evento, residuo_id, residuo, contenedor, resultado, replica)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9))
       INSERT INTO contadores (clave, valor)
       SELECT k, 1 FROM unnest($10::text[]) AS k ORDER BY k
       ON CONFLICT (clave) DO UPDATE SET valor = contadores.valor + 1`,
      [e.sesion, e.plataforma, e.escena, e.evento, e.residuo_id, e.residuo, e.contenedor, e.resultado, instancia.id(), [...claves].sort()],
    );
    return armarStats(await this.leerContadores());
  }

  async registrarChat(ch, claves) {
    await this.pool.query(
      `WITH ins AS (INSERT INTO chat (sesion, pregunta, reconocido, replica) VALUES ($1,$2,$3,$4))
       INSERT INTO contadores (clave, valor)
       SELECT k, 1 FROM unnest($5::text[]) AS k ORDER BY k
       ON CONFLICT (clave) DO UPDATE SET valor = contadores.valor + 1`,
      [ch.sesion, ch.pregunta, ch.reconocido, instancia.id(), [...claves].sort()],
    );
    return armarStats(await this.leerContadores());
  }

  async resumen() { return armarStats(await this.leerContadores()); }

  async ultimosEventos(n) {
    const r = await this.pool.query(
      'SELECT ts, sesion, plataforma, evento, residuo, contenedor, resultado, replica FROM eventos ORDER BY ts DESC LIMIT $1', [n]);
    return r.rows;
  }

  async ultimasConsultas(n) {
    const r = await this.pool.query('SELECT ts, sesion, pregunta, reconocido, replica FROM chat ORDER BY ts DESC LIMIT $1', [n]);
    return r.rows;
  }

  async datosAbiertos() {
    const r = await this.pool.query('SELECT contenido FROM datos_abiertos WHERE id = 1');
    return r.rows[0] ? r.rows[0].contenido : null;
  }

  async guardarDatosAbiertos(d) {
    await this.pool.query(
      `INSERT INTO datos_abiertos (id, contenido, cargado) VALUES (1, $1, now())
       ON CONFLICT (id) DO UPDATE SET contenido = EXCLUDED.contenido, cargado = now()`, [JSON.stringify(d)]);
  }

  async sumar(claves) {
    await this.pool.query(`INSERT INTO contadores (clave, valor) SELECT k, 1 FROM unnest($1::text[]) AS k ORDER BY k
      ON CONFLICT (clave) DO UPDATE SET valor = contadores.valor + 1`, [[...claves].sort()]);
  }

  async cacheIA(clave) {
    const r = await this.pool.query('SELECT texto FROM ia_cache WHERE clave = $1', [clave]);
    return r.rows[0] ? r.rows[0].texto : null;
  }

  async guardarCacheIA(clave, texto) {
    await this.pool.query('INSERT INTO ia_cache (clave, texto) VALUES ($1, $2) ON CONFLICT (clave) DO NOTHING', [clave, texto]);
  }

  // Combinaciones residuo -> contenedor equivocado más frecuentes (insumo del bot de reportes y del dashboard).
  async confusiones(n) {
    const r = await this.pool.query(`SELECT residuo, contenedor, count(*)::int AS veces FROM eventos
      WHERE resultado = 'error' GROUP BY residuo, contenedor ORDER BY veces DESC LIMIT $1`, [n]);
    return r.rows;
  }

  async periodo(horas) {
    const r = await this.pool.query(`SELECT count(*)::int AS eventos,
        count(*) FILTER (WHERE resultado = 'acierto')::int AS aciertos,
        count(*) FILTER (WHERE resultado = 'error')::int AS errores,
        count(*) FILTER (WHERE resultado = 'recogido')::int AS recogidos,
        count(*) FILTER (WHERE resultado = 'consulta')::int AS consultas_vr
      FROM eventos WHERE ts >= now() - make_interval(hours => $1)`, [horas]);
    const p = await this.pool.query(`SELECT coalesce(plataforma, '-') AS plataforma, count(*)::int AS n FROM eventos
      WHERE ts >= now() - make_interval(hours => $1) GROUP BY 1`, [horas]);
    const ch = await this.pool.query('SELECT count(*)::int AS n FROM chat WHERE ts >= now() - make_interval(hours => $1)', [horas]);
    const x = r.rows[0];
    return { eventos: x.eventos, aciertos: x.aciertos, errores: x.errores, recogidos: x.recogidos,
      consultas: x.consultas_vr + ch.rows[0].n, por_plataforma: Object.fromEntries(p.rows.map((y) => [y.plataforma, y.n])) };
  }

  async eventosDesde(horas) {
    const r = await this.pool.query(`SELECT ts, sesion, plataforma, evento, residuo, contenedor, resultado FROM eventos
      WHERE ts >= now() - make_interval(hours => $1) ORDER BY ts LIMIT 20000`, [horas]);
    return r.rows;
  }

  async guardarReporte(rep) {
    const r = await this.pool.query('INSERT INTO reportes (fecha, objeto, origen, resumen, html) VALUES ($1,$2,$3,$4,$5) RETURNING id',
      [rep.fecha, rep.objeto, rep.origen, JSON.stringify(rep.resumen), rep.html]);
    return r.rows[0].id;
  }

  async listarReportes(n) {
    const r = await this.pool.query("SELECT id, creado, to_char(fecha, 'YYYY-MM-DD') AS fecha, objeto, origen, resumen FROM reportes ORDER BY id DESC LIMIT $1", [n]);
    return r.rows;
  }

  async obtenerReporte(id) {
    const r = await this.pool.query("SELECT id, creado, to_char(fecha, 'YYYY-MM-DD') AS fecha, objeto, origen, resumen, html FROM reportes WHERE id = $1", [Number(id)]);
    return r.rows[0] || null;
  }

  async cerrar() { await this.pool.end(); }
}

function crearStore() {
  return (process.env.DATABASE_URL || process.env.PGHOST) ? new PgStore() : new MemoriaStore();
}

module.exports = { crearStore, CONTENEDORES };
