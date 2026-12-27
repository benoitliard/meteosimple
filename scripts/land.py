"""Affine le rivage du Québec dans public/land.json, qui vient de Natural Earth.

Source : limites des provinces de 2021, Statistique Canada (Licence ouverte de Statistique Canada).
Le fichier « numérique » couvre la terre et l'eau du Québec ; le fichier « cartographique » suit le rivage.
À lancer sur le land.json de Natural Earth : python3 scripts/land.py entree.json sortie.json (demande shapely et numpy).
"""
import json
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from shapely import make_valid
from shapely.geometry import MultiPolygon, Polygon, box, shape
from shapely.ops import unary_union

SERVICE = 'https://geo.statcan.gc.ca/geo_wa/rest/services/2021/{}/MapServer/0/query'


SEAM = 0.0003  # degré : ferme les fentes entre deux tracés voisins


def province(files, number, offset):
    query = {'where': f"PRUID='{number}'", 'outSR': 4326, 'maxAllowableOffset': offset, 'geometryPrecision': 5, 'f': 'geojson'}
    with urllib.request.urlopen(SERVICE.format(files), urllib.parse.urlencode(query).encode(), timeout=110) as answer:
        return make_valid(shape(json.load(answer)['features'][0]['geometry']))


def polygons(shapes):
    if shapes.geom_type == 'Polygon':
        return [shapes]
    return [one for part in getattr(shapes, 'geoms', []) for one in polygons(part)]


def detail(lon, lat):
    """Écart toléré, en degrés : fin où les gens habitent, plus gros au nord et sur la Côte-Nord."""
    if lat < 47.6 and lon > -76.5 or lat < 49 and -72.5 < lon < -68:
        return 0.0006
    return 0.0012 if lat < 50.4 else 0.004


def thin(ring):
    """Douglas-Peucker, avec un écart qui dépend de l'endroit : aucune couture entre deux zones."""
    points = np.asarray(ring.coords)[:, :2]
    scale = np.array([detail(*point) for point in points])
    keep = np.zeros(len(points), bool)
    far = int(np.argmax(np.hypot(*(points - points[0]).T)))
    keep[[0, far, -1]] = True
    todo = [(0, far), (far, len(points) - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        side, inner = points[b] - points[a], points[a + 1:b] - points[a]
        length = np.hypot(*side)
        away = np.abs(side[0] * inner[:, 1] - side[1] * inner[:, 0]) / length if length else np.hypot(*inner.T)
        away = away / scale[a + 1:b]
        top = int(np.argmax(away))
        if away[top] > 1:
            keep[a + 1 + top] = True
            todo += [(a, a + 1 + top), (a + 1 + top, b)]
    return points[keep]


def rounded(points):
    out = []
    for lon, lat in points:
        digits = 4 if detail(lon, lat) < 0.001 else 3
        point = [round(float(lon), digits), round(float(lat), digits)]
        if not out or out[-1] != point:
            out.append(point)
    return out


def coordinates(shapes, finer):
    result = []
    for one in polygons(shapes):
        middle = one.representative_point()
        smallest = (30 if finer else 0) * detail(middle.x, middle.y) ** 2
        if one.area < smallest:
            continue
        rings = [one.exterior, *(hole for hole in one.interiors if Polygon(hole).area > smallest)]
        rings = [rounded(thin(ring) if finer else ring.coords) for ring in rings]
        if len(rings[0]) > 3:
            result.append([ring for ring in rings if len(ring) > 3])
    return result


source, target = sys.argv[1:3]
data = json.load(open(source))
kinds = {feature['properties']['kind']: feature for feature in data['features']}
with ThreadPoolExecutor(6) as pool:  # 24 Québec, 35 Ontario, 13 Nouveau-Brunswick : l'autre rive d'une rivière compte aussi
    read = {(files, number): pool.submit(province, files, number, 0.0002)
            for files in ('Digital_boundary_files', 'Cartographic_boundary_files') for number in (24, 35, 13)}
quebec = read['Digital_boundary_files', 24].result()
near = max(polygons(quebec), key=lambda one: one.area).simplify(0.02).buffer(0.2, quad_segs=2)
whole, shore = (unary_union([read[files, 24].result(), *(read[files, number].result().intersection(near).buffer(SEAM, join_style='mitre') for number in (35, 13))])
                for files in ('Digital_boundary_files', 'Cartographic_boundary_files'))
frame = box(*shape(kinds['land']['geometry']).bounds)  # la carte d'origine peut couvrir moins que le Québec
whole, shore = whole.intersection(frame), shore.intersection(frame)
water = whole.difference(shore)
rest = [one for one in polygons(make_valid(shape(kinds['land']['geometry'])).difference(whole))
        # Restes de l'ancien rivage, plus au large que le vrai : de minces bandes collées au Québec.
        if not one.buffer(-0.04).is_empty or one.distance(whole) > 1e-6]
land = unary_union([shore, *(one.buffer(SEAM, join_style='mitre') for one in rest)])
# Un lac fermé devient une couche à part, sans ses îles : la carte dessine les lacs par-dessus la terre.
inland = [Polygon(hole).difference(land) for one in polygons(land) for hole in one.interiors if Polygon(hole).area > 1e-5]
land = MultiPolygon([Polygon(one.exterior) for one in polygons(land)])
light = whole.simplify(0.002)  # assez précis pour trier les lacs, et bien plus rapide
lakes = []
for lake in polygons(make_valid(shape(kinds['lake']['geometry']))):
    if lake.intersects(light) and lake.intersection(water).area > 0.3 * lake.intersection(light).area:
        lake = lake.difference(whole)  # ce lac est déjà découpé dans la terre, avec son vrai rivage
    lakes += polygons(lake)
kinds['land']['geometry']['coordinates'] = coordinates(land, True)
kinds['lake']['geometry']['coordinates'] = [rings for lake in lakes for rings in coordinates(lake, False)] + [rings for lake in inland for rings in coordinates(lake, True)]
with open(target, 'w') as out:
    json.dump(data, out, separators=(',', ':'))
