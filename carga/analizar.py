#!/usr/bin/env python3
"""Resume la salida JSON de k6 (--out json=archivo) en tablas y gráficos para el informe.

Uso: python3 carga/analizar.py resultados/carga.json [--titulo "Prueba de carga"] [--salida resultados/carga]
Genera <salida>.png (RPS, latencia, errores, instancias y usuarios en el tiempo) y <salida>_resumen.json.
"""
import argparse, json, math, statistics
from collections import defaultdict
from datetime import datetime

def percentil(v, p):
    if not v: return 0.0
    v = sorted(v); k = (len(v) - 1) * p / 100; f = math.floor(k); c = min(f + 1, len(v) - 1)
    return v[f] + (v[c] - v[f]) * (k - f)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('archivo'); ap.add_argument('--titulo', default='Prueba k6'); ap.add_argument('--salida')
    ap.add_argument('--ventana', type=int, default=10, help='segundos por intervalo')
    a = ap.parse_args()
    salida = a.salida or a.archivo.rsplit('.', 1)[0]

    dur = defaultdict(list); fallos = defaultdict(list); inst = defaultdict(set); vus = defaultdict(list)
    todas, err_total, por_endpoint, conteo_inst, eventos_caos = [], [], defaultdict(list), defaultdict(int), []
    t0 = None
    with open(a.archivo, encoding='utf-8') as f:
        for linea in f:
            o = json.loads(linea)
            if o.get('type') != 'Point': continue
            d = o['data']; t = datetime.fromisoformat(d['time'].replace('Z', '+00:00')).timestamp()
            t0 = t if t0 is None else min(t0, t)
            tags = d.get('tags') or {}; m = o['metric']
            if tags.get('endpoint') == 'caos':
                if m == 'http_reqs': eventos_caos.append(t)
                continue
            if m == 'http_req_duration':
                dur[t].append(d['value']); todas.append(d['value']); por_endpoint[tags.get('endpoint', '-')].append(d['value'])
            elif m == 'http_req_failed':
                fallos[t].append(d['value']); err_total.append(d['value'])
            elif m == 'peticiones_por_instancia':
                i = tags.get('instancia')
                if i and i != 'sin-cabecera':   # las peticiones fallidas no traen cabecera X-Replica
                    inst[t].add(i); conteo_inst[i] += 1
            elif m == 'vus':
                vus[t].append(d['value'])

    W = a.ventana
    def cubetas(dic):
        out = defaultdict(list)
        for t, vals in dic.items():
            b = int((t - t0) // W) * W
            out[b].extend(vals if isinstance(vals, list) else list(vals))
        return out
    bd, bf, bi, bv = cubetas(dur), cubetas(fallos), cubetas(inst), cubetas(vus)
    xs = sorted(set(bd) | set(bv))
    serie = [{
        't_s': x, 'rps': round(len(bd.get(x, [])) / W, 1),
        'p50_ms': round(percentil(bd.get(x, []), 50), 1), 'p95_ms': round(percentil(bd.get(x, []), 95), 1),
        'error_pct': round(100 * statistics.mean(bf[x]), 2) if bf.get(x) else 0.0,
        'instancias': len(set(bi.get(x, []))), 'vus': max(bv.get(x, [0])),
    } for x in xs]

    total = len(todas); duracion = (xs[-1] + W) if xs else 0
    resumen = {
        'titulo': a.titulo, 'peticiones': total, 'duracion_s': duracion,
        'rps_promedio': round(total / duracion, 1) if duracion else 0,
        'rps_maximo': max((s['rps'] for s in serie), default=0),
        'latencia_ms': {'p50': round(percentil(todas, 50), 1), 'p90': round(percentil(todas, 90), 1),
                        'p95': round(percentil(todas, 95), 1), 'p99': round(percentil(todas, 99), 1),
                        'max': round(max(todas, default=0), 1)},
        'error_pct': round(100 * statistics.mean(err_total), 3) if err_total else 0.0,
        'instancias_distintas': len(conteo_inst), 'instancias_max_simultaneas': max((s['instancias'] for s in serie), default=0),
        'vus_max': max((s['vus'] for s in serie), default=0),
        'p95_por_endpoint_ms': {k: round(percentil(v, 95), 1) for k, v in sorted(por_endpoint.items())},
        'peticiones_por_instancia': dict(sorted(conteo_inst.items(), key=lambda kv: -kv[1])),
        'caos_en_s': [round(t - t0) for t in sorted(eventos_caos)],
        'serie': serie,
    }
    with open(salida + '_resumen.json', 'w', encoding='utf-8') as f:
        json.dump(resumen, f, ensure_ascii=False, indent=2)

    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    T = [s['t_s'] + W / 2 for s in serie]  # punto medio de cada intervalo
    fig, ax = plt.subplots(4, 1, figsize=(10, 9.5), sharex=True)
    ax[0].plot(T, [s['vus'] for s in serie], color='#90a4ae', label='Usuarios virtuales')
    ax0 = ax[0].twinx(); ax0.plot(T, [s['rps'] for s in serie], color='#2e7d32', label='Peticiones/s')
    ax[0].set_ylabel('Usuarios'); ax0.set_ylabel('Peticiones/s'); ax[0].set_title(a.titulo, loc='left', fontsize=12, fontweight='bold')
    ax[0].legend(loc='upper left', fontsize=8); ax0.legend(loc='upper right', fontsize=8)
    ax[1].plot(T, [s['p50_ms'] for s in serie], color='#66bb6a', label='p50')
    ax[1].plot(T, [s['p95_ms'] for s in serie], color='#1b5e20', label='p95')
    ax[1].set_ylim(0, max(900, max((s['p95_ms'] for s in serie), default=0) * 1.15)); ax[1].axhline(800, color='#c62828', ls='--', lw=1, label='Meta p95 = 800 ms'); ax[1].set_ylabel('Latencia (ms)'); ax[1].legend(fontsize=8)
    ax[2].bar(T, [s['error_pct'] for s in serie], width=W * 0.8, color='#e53935'); ax[2].set_ylabel('Errores (%)'); ax[2].set_ylim(0, max(1, max((s['error_pct'] for s in serie), default=0) * 1.2))
    ax[3].step(T, [s['instancias'] for s in serie], where='mid', color='#1565c0'); ax[3].set_ylabel('Instancias'); ax[3].set_xlabel('Tiempo desde el inicio (s)')
    ax[3].set_ylim(0, max((s['instancias'] for s in serie), default=1) + 1); ax[3].yaxis.get_major_locator().set_params(integer=True)
    for t in resumen['caos_en_s']:
        for x in ax: x.axvline(t, color='#ff6f00', ls=':', lw=1.5)
    for x in ax: x.grid(alpha=.25)
    fig.tight_layout(); fig.savefig(salida + '.png', dpi=150)
    print(json.dumps({k: v for k, v in resumen.items() if k != 'serie'}, ensure_ascii=False, indent=2))

if __name__ == '__main__':
    main()
