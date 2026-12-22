"""Reproyecta (EPSG:5345 -> WGS84), calcula métricas y genera web/data.js"""
import json, os, faulthandler
faulthandler.dump_traceback_later(240, exit=True)
from pyproj import Transformer
from shapely.geometry import shape, mapping
from shapely.ops import transform, unary_union

ROOT = os.path.dirname(os.path.abspath(__file__))
GEODATA_DIR = os.path.join(ROOT, 'geodata')
tr = Transformer.from_crs(5345, 4326, always_xy=True)


def load(name):
    path = os.path.join(GEODATA_DIR, name)
    if not os.path.exists(path):
        path = os.path.join(ROOT, name)
    raw = open(path, 'rb').read()
    try:
        txt = raw.decode('utf-8')
    except UnicodeDecodeError:
        txt = raw.decode('cp1252')
    return json.loads(txt)


def fix(v):
    if isinstance(v, str) and '\ufffd' in v:
        for a, b in (('B\ufffd ', 'B° '), ('Cha\ufffdaritos', 'Chañaritos'), ('Pe\ufffda', 'Peña')):
            v = v.replace(a, b)
    return v


def feats(name, drop=('path',)):
    out = []
    for f in load(name)['features']:
        geom = f.get('geometry')
        if not geom:
            continue
        g = shape(geom)
        if g.is_empty:
            continue
        p = {k: fix(v) for k, v in f['properties'].items() if k not in drop}
        out.append((g, p))
    return out


actual = feats('recorridos_actuales.geojson')
sect = feats('sectores.geojson')
a1 = feats('RecorridosLineaAsector1.geojson')
b2 = feats('LB_SECTOR2.geojson')
c3 = feats('LC_SECTOR3.geojson')
d4 = feats('LD_SECTOR4.geojson')
e = feats('LE_SECTOR5act.geojson')
f6 = feats('LF_SECTOR6.geojson')
paradas_a_raw = feats('ParadasLineaAsector1.geojson')
paradas_b_raw = feats('ParadasLineaB.geojson')
paradas_c_raw = feats('ParadasLineaC.geojson')
paradas_d_raw = feats('ParadasLineaD.geojson')
paradas_e_raw = feats('paradasLineaE.geojson')
paradas_f_raw = feats('ParadasLineaF.geojson')

RAMAL_TO_KEY = {
    'san ramon': 'A-1',
    'colombres-costanera': 'A-2',
    'b obispo piedrabuena': 'A-3',
    'el molino': 'A-4',
    'el bosque/lola mora': 'B-5',
    'el bosque-lola mora': 'B-5',
    'kennedy': 'B-6',
    'b municipal': 'B-7',
    'municipal': 'B-7',
    'mitre': 'B-8',
    'oeste x dean funes/aget': 'C-9',
    'oeste x dean funes-aget': 'C-9',
    'oeste x 25/o connor': 'C-10',
    'oeste x 25-oconnor': 'C-10',
    'b san martin x poviña': 'C-11',
    'san martin por poviña': 'C-11',
    'agrimensor': 'C-12',
    'smata-san miguel': 'D-13',
    'smata-manantial sur': 'D-14',
    'roca-universidad': 'D-15',
    'roca universidad': 'D-15',
    'manantial sur': 'E-1',
    'san alberto': 'E-2',
    'b teran': 'E-3',
    'b 11 de marzo': 'E-4',
    'mercofrut-autopista': 'F-1',
    'villa amalia-san cayetano': 'F-2',
    'villa angelina': 'F-3',
}

def process_paradas(raw_list, default_linea, default_sector):
    out = []
    for g, p in raw_list:
        g_wgs = transform(tr.transform, g)
        lon, lat = round(g_wgs.x, 6), round(g_wgs.y, 6)
        norm_ramal = (p.get('Ramal') or '').lower().replace('°', '').strip()
        route_key = RAMAL_TO_KEY.get(norm_ramal, '')
        seq_raw = p.get('Secuencia', 0)
        try:
            seq = int(float(seq_raw))
        except (ValueError, TypeError):
            seq = 0
        raw_id = p.get('id', '')
        try:
            clean_id = str(int(float(raw_id)))
        except (ValueError, TypeError):
            clean_id = str(raw_id)
        p_clean = {
            **p,
            "id": clean_id,
            "Linea": p.get("Linea") or default_linea,
            "sector": default_sector,
            "Secuencia": seq,
            "route_key": route_key,
            "lat": lat,
            "lon": lon,
        }
        out.append((p_clean, {"type": "Point", "coordinates": [lon, lat]}))
    return out

paradas_a_items = process_paradas(paradas_a_raw, "A", 1)
paradas_b_items = process_paradas(paradas_b_raw, "B", 2)
paradas_c_items = process_paradas(paradas_c_raw, "C", 3)
paradas_d_items = process_paradas(paradas_d_raw, "D", 4)
paradas_e_items = process_paradas(paradas_e_raw, "E", 5)
paradas_f_items = process_paradas(paradas_f_raw, "F", 6)
paradas_all_items = paradas_a_items + paradas_b_items + paradas_c_items + paradas_d_items + paradas_e_items + paradas_f_items

paradas_all_items.sort(key=lambda item: (
    item[0].get('route_key', ''),
    item[0].get('Secuencia', 0),
    int(item[0]['id']) if str(item[0].get('id', '')).isdigit() else 0
))

S = {}
for g, p in sect:
    n = int(p['Name'].split()[1])
    S[n] = (g, p)


def km(g):
    return g.length / 1000


def geo(g, prec=6, simplify=2.0):
    g = g.simplify(simplify)
    g2 = transform(tr.transform, g)
    return json.loads(json.dumps(mapping(g2), default=float).replace('.', '.'))  # noqa


def round_coords(o, nd=6):
    if isinstance(o, (list, tuple)):
        return [round_coords(i, nd) for i in o]
    if isinstance(o, float):
        return round(o, nd)
    return o


def fc(items):
    return {"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": p,
         "geometry": {"type": mp["type"], "coordinates": round_coords(mp["coordinates"])}}
        for p, mp in items]}


BUF = 300
res = {}
proposals = {1: a1, 2: b2, 3: c3, 4: d4, 5: e, 6: f6}
methodology = {
    5: {"actual": 70.11, "propuesta": 56.86, "lineas": ["6", "17", "11"]},
    6: {"actual": 76.8, "propuesta": 69.29, "lineas": ["6", "11", "4", "8", "1", "10"]},
}
for n, prop in proposals.items():
    poly = S[n][0].simplify(3)
    cur_clips = []
    per_line = {}
    for g, p in actual:
        c = g.intersection(poly)
        if not c.is_empty:
            cur_clips.append(c.simplify(5))
            if c.length > 50:
                per_line.setdefault(p['Line'], 0)
                per_line[p['Line']] += c.length / 1000
    cur_clip = unary_union(cur_clips)
    prop_all = unary_union([g.simplify(5) for g, _ in prop])
    prop_in = prop_all.intersection(poly)
    area_km2 = poly.area / 1e6
    cur_buf = unary_union([c.simplify(15).buffer(BUF, quad_segs=3) for c in cur_clips])
    prop_buf_all = unary_union([g.simplify(15).buffer(BUF, quad_segs=3) for g, _ in prop])
    cb = cur_buf.intersection(poly)
    prop_in_clips = [g.intersection(poly) for g, _ in prop]
    pb = unary_union([c.simplify(15).buffer(BUF, quad_segs=3) for c in prop_in_clips if not c.is_empty]).intersection(poly)
    cov_prop = pb.area / poly.area * 100
    cov_cur = cb.area / poly.area * 100
    # % de la red actual dentro del sector a <=BUF de la propuesta
    cur_near = cur_clip.intersection(prop_buf_all).length / max(cur_clip.length, 1) * 100
    # % de la red propuesta (en el sector) que coincide con la actual
    prop_near = prop_in.intersection(cur_buf).length / max(prop_in.length, 1) * 100
    sd = S[n][1]
    sorted_lines = sorted(per_line.items(), key=lambda x: -x[1])
    metod_n = methodology.get(n) or {
        "actual": round(km(cur_clip), 2),
        "propuesta": round(km(prop_all), 2),
        "lineas": [k.replace("Linea ", "") for k, v in sorted_lines if v >= 5.0][:6],
    }
    res[n] = {
        "nombre": sd['Name'], "trx": sd['TRX_MES'], "tarj": sd['TARJ_MES'],
        "area_km2": round(area_km2, 2),
        "km_actual_clip_bruto": round(km(cur_clip), 2),
        "km_prop_total": round(sum(p['Longitud'] for _, p in prop), 2),
        "km_prop_en_sector": round(km(prop_in), 2),
        "cob_actual_pct": round(cov_cur, 1), "cob_prop_pct": round(cov_prop, 1),
        "actual_cubierta_pct": round(cur_near, 1), "prop_sobre_actual_pct": round(prop_near, 1),
        "lineas_km": {k: round(v, 2) for k, v in sorted_lines},
        "metod": metod_n,
        "recorridos": [{"Linea": p['Linea'], "Recorrido": p['Recorrido'], "Longitud": p['Longitud']} for _, p in prop],
    }
    print(n, json.dumps(res[n], ensure_ascii=False))

def pr(g): return mapping(transform(tr.transform, g.simplify(2)))

# Zonas a más de 350m de la red propuesta en Sectores activos (1, 2, 3, 4, 5 y 6)
buf350_prop = unary_union([
    g.simplify(15).buffer(350, quad_segs=4)
    for g, _ in (a1 + b2 + c3 + d4 + e + f6)
])

uncovered_features = []
for n in (1, 2, 3, 4, 5, 6):
    poly = S[n][0]
    diff = poly.difference(buf350_prop).simplify(2)
    polys = [diff] if diff.geom_type == 'Polygon' else list(diff.geoms) if diff.geom_type == 'MultiPolygon' else []
    for p in polys:
        if p.area >= 1500:
            uncovered_features.append({
                "type": "Feature",
                "properties": {
                    "sector": n,
                    "area_m2": round(p.area, 1),
                    "area_ha": round(p.area / 10000, 2),
                    "area_km2": round(p.area / 1e6, 3),
                    "distancia": "> 350 m",
                    "descripcion": f"Área sin cobertura directa (>350m) · Sector {n}"
                },
                "geometry": pr(p)
            })

uncovered_fc = {
    "type": "FeatureCollection",
    "features": uncovered_features
}

DATA = {
    "stats": res,
    "actuales": fc([(p, pr(g)) for g, p in actual]),
    "sectores": fc([(p, pr(g)) for g, p in sect]),
    "propuesta": fc(
        [({**p, "sector": 1}, pr(g)) for g, p in a1]
        + [({**p, "sector": 2}, pr(g)) for g, p in b2]
        + [({**p, "sector": 3}, pr(g)) for g, p in c3]
        + [({**p, "sector": 4}, pr(g)) for g, p in d4]
        + [({**p, "sector": 5}, pr(g)) for g, p in e]
        + [({**p, "sector": 6}, pr(g)) for g, p in f6]
    ),
    "paradas_propuesta": fc(paradas_all_items),
    "sin_cobertura": uncovered_fc,
    "buffer": BUF,
}
os.makedirs(os.path.join(ROOT, 'web'), exist_ok=True)
with open(os.path.join(ROOT, 'web', 'data.js'), 'w', encoding='utf-8') as fh:
    fh.write('window.DATA = ' + json.dumps(DATA, ensure_ascii=False, separators=(',', ':')) + ';')
print('actuales total:', len(actual))
print('sin cobertura features (sectores 1, 2, 3, 4, 5 y 6):', len(uncovered_features))
print(
    'paradas Linea A:', len(paradas_a_items),
    'B:', len(paradas_b_items),
    'C:', len(paradas_c_items),
    'D:', len(paradas_d_items),
    'E:', len(paradas_e_items),
    'F:', len(paradas_f_items),
    'total:', len(paradas_all_items)
)
print('ok')
