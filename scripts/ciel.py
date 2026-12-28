"""Écrit public/ciel.json, la clarté artificielle du ciel la nuit, et src/ciel-villes.json, pour chaque
municipalité : [clarté au centre, km et direction du ciel « sombre » le plus proche, km et direction du « très sombre »].

Lumières : moyenne annuelle du satellite VIIRS, Earth Observation Group (Colorado School of Mines), en cases de 500 m par
T. Hengl, https://doi.org/10.5281/zenodo.17294744, CC-BY 4.0. Prendre le fichier « nightlights.average_viirs » de l'année.
Modèle : T. Hotham, https://doi.org/10.5281/zenodo.23757708, code MIT. Chaque case éclaire le ciel jusqu'à 250 km, de moins en
moins avec la distance ; EXPONENT et K y sont réglés sur 5 775 mesures de Globe at Night. Ni relief, ni météo, ni Lune.
Le fichier annonce des valeurs multipliées par 10 : comparées à celles du modèle, elles ne le sont pas.
Une fois par an : python3 scripts/ciel.py lumieres.tif (demande numpy, scipy et pillow, environ une minute).
"""
import json
import mmap
import struct
import sys
import urllib.parse
import urllib.request
import zlib
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.signal import fftconvolve

PUBLIC = Path(__file__).parent.parent / 'public'
BOX = (-81, 41.5, -56, 63)  # même cadre dans public/dark.js
COLS, ROWS = 1000, 1075
LOW, HIGH, STEPS = 5, 20000, 56  # µcd/m², échelle logarithmique
EXPONENT, K, REACH = 2.3, 20.458955071638044, 250
KM = 111.195
FINE = 120  # cases par degré, pour le calcul
DARK = (300, 87)  # µcd/m² : « sombre » et « très sombre », mêmes paliers dans public/dark.js
LAND = 'https://geo.statcan.gc.ca/geo_wa/rest/services/2021/Cartographic_boundary_files/MapServer/0/query'  # comme scripts/land.py


def tags(data):
    size = {1: 'B', 2: 'c', 3: 'H', 4: 'I', 12: 'd'}
    start = struct.unpack('<I', data[4:8])[0]
    found = {}
    for i in range(struct.unpack('<H', data[start:start + 2])[0]):
        at = start + 2 + i * 12
        tag, kind, count = struct.unpack('<HHI', data[at:at + 8])
        if kind not in size:
            continue
        form = f'<{count}{size[kind]}'
        length = struct.calcsize(form)
        where = at + 8 if length <= 4 else struct.unpack('<I', data[at + 8:at + 12])[0]
        found[tag] = struct.unpack(form, data[where:where + length])
    return found


def lights(path, west, south, east, north):
    """Lumière moyenne, en nW/cm²/sr, par case de 1/120 de degré."""
    with open(path, 'rb') as file:
        data = mmap.mmap(file.fileno(), 0, access=mmap.ACCESS_READ)
    if data[:4] != b'II*\0':
        raise SystemExit('TIFF ordinaire attendu')
    tag = tags(data)
    if tag[258] != (16,) or tag[259][0] not in (8, 32946) or 322 not in tag or tag.get(317, (1,))[0] not in (1, 2):
        raise SystemExit(f'format imprévu : {({key: tag.get(key) for key in (258, 259, 317, 322)})}')
    width, side, tall = tag[256][0], tag[322][0], tag[323][0]
    step, (left, top) = tag[33550][0], tag[33922][3:5]
    x0, x1, y0, y1 = (round(v) for v in ((west - left) / step, (east - left) / step, (top - north) / step, (top - south) / step))
    out = np.zeros((y1 - y0, x1 - x0), np.float32)
    across = -(-width // side)
    for j in range(y0 // tall, (y1 - 1) // tall + 1):
        for i in range(x0 // side, (x1 - 1) // side + 1):
            offset, count = tag[324][j * across + i], tag[325][j * across + i]
            if not count:
                continue
            tile = np.frombuffer(zlib.decompress(data[offset:offset + count]), '<u2').reshape(tall, side)
            if tag.get(317, (1,))[0] == 2:
                tile = np.cumsum(tile, axis=1, dtype=np.uint16)
            a, b = max(y0, j * tall), min(y1, (j + 1) * tall)
            c, d = max(x0, i * side), min(x1, (i + 1) * side)
            out[a - y0:b - y0, c - x0:d - x0] = tile[a - j * tall:b - j * tall, c - i * side:d - i * side]
    out[out > 60000] = 0  # sans donnée
    if round(1 / step) != 2 * FINE:
        raise SystemExit('cases de 1/240 de degré attendues')
    return out.reshape(out.shape[0] // 2, 2, out.shape[1] // 2, 2).mean(axis=(1, 3))


def glow(light, north):
    """Clarté artificielle au zénith, en µcd/m², par bandes de latitude."""
    out = np.zeros(light.shape)
    tall = KM / FINE
    centers = north - (np.arange(light.shape[0]) + 0.5) / FINE
    source = light * tall * tall * np.cos(np.radians(centers))[:, None]
    spread = (np.arange(3) - 1) / 3
    offsets = (spread[:, None] - spread[None, :]).ravel()
    for start in range(0, light.shape[0], 60):
        end = min(start + 60, light.shape[0])
        wide = tall * np.cos(np.radians(centers[(start + end) // 2 - 1]))
        ny, nx = int(np.ceil(REACH / tall)), int(np.ceil(REACH / wide))
        y, x = np.arange(-ny, ny + 1)[:, None], np.arange(-nx, nx + 1)[None, :]
        kernel = sum((((y + a) * tall) ** 2 + ((x + b) * wide) ** 2 + 1) ** (-EXPONENT / 2) for a in offsets for b in offsets) / 81
        kernel[np.hypot(y * tall, x * wide) > REACH] = 0
        above, below = max(0, start - ny), min(light.shape[0], end + ny)
        out[start:end] = fftconvolve(source[above:below], kernel.astype(np.float32), mode='same')[start - above:end - above]
    return np.maximum(out, 0) * K


def reader(field, west, north, per_x, per_y):
    def at(lon, lat):
        x, y = np.clip((lon - west) * per_x - 0.5, 0, field.shape[1] - 1.001), np.clip((north - lat) * per_y - 0.5, 0, field.shape[0] - 1.001)
        i, j = np.floor(x).astype(int), np.floor(y).astype(int)
        return (field[j, i] * (1 - x + i) + field[j, i + 1] * (x - i)) * (1 - y + j) + (field[j + 1, i] * (1 - x + i) + field[j + 1, i + 1] * (x - i)) * (y - j)
    return at


west, south, east, north = -87, 39, -50, 65.5
bright = glow(lights(sys.argv[1], west, south, east, north), north)
at = reader(bright, west, north, FINE, FINE)
lons = BOX[0] + (np.arange(COLS) + 0.5) * (BOX[2] - BOX[0]) / COLS
lats = BOX[3] - (np.arange(ROWS) + 0.5) * (BOX[3] - BOX[1]) / ROWS
grid = at(*np.meshgrid(lons, lats))
steps = np.clip(np.round(np.log10(np.maximum(grid, LOW) / LOW) / np.log10(HIGH / LOW) * STEPS), 0, STEPS).astype(np.uint8)
(PUBLIC / 'ciel.json').write_text(json.dumps({'rows': [bytes(row + 35).decode() for row in steps]}, separators=(',', ':')))


def ground():
    """Vrai sur la terre ferme du Québec, dans les cases de la grille."""
    query = {'where': "PRUID='24'", 'outSR': 4326, 'maxAllowableOffset': 0.004, 'geometryPrecision': 3, 'f': 'geojson'}
    with urllib.request.urlopen(LAND, urllib.parse.urlencode(query).encode(), timeout=110) as answer:
        province = json.load(answer)['features'][0]['geometry']
    lakes = next(one['geometry'] for one in json.loads((PUBLIC / 'land.json').read_text())['features'] if one['properties']['kind'] == 'lake')
    image = Image.new('1', (COLS, ROWS))
    draw = ImageDraw.Draw(image)
    for shape, inside in ((province, 1), (lakes, 0)):
        for polygon in shape['coordinates'] if shape['type'] == 'MultiPolygon' else [shape['coordinates']]:
            for i, ring in enumerate(polygon):
                draw.polygon([((x - BOX[0]) / (BOX[2] - BOX[0]) * COLS, (BOX[3] - y) / (BOX[3] - BOX[1]) * ROWS) for x, y, *_ in ring], fill=inside if i == 0 else 1 - inside)
    return np.array(image)


def nearest(lon, lat, spots):
    """[km, direction] : du nord (0) au nord-ouest (7), dans le sens des aiguilles d'une montre."""
    across, up = (spots[0] - lon) * np.cos(np.radians(lat)) * KM, (spots[1] - lat) * KM
    away = np.hypot(across, up)
    i = away.argmin()
    return [max(1, round(float(away[i]))), round(float(np.degrees(np.arctan2(across[i], up[i])) % 360) / 45) % 8]


land = ground()
written = reader(steps.astype(float), BOX[0], BOX[3], COLS / (BOX[2] - BOX[0]), ROWS / (BOX[3] - BOX[1]))  # la même lecture que la carte, pour dire la même chose
spots = [(lons[np.nonzero(land & (grid < limit))[1]], lats[np.nonzero(land & (grid < limit))[0]]) for limit in DARK]
found = {}
for slug, _, _, lon, lat, *_ in json.loads((PUBLIC / 'places.json').read_text())['places']:
    here = LOW * (HIGH / LOW) ** (float(written(np.array(lon), np.array(lat))) / STEPS)
    found[slug] = [round(here, 1), *(value for limit, spot in zip(DARK, spots) for value in ([0, 0] if here < limit else nearest(lon, lat, spot)))]
(PUBLIC.parent / 'src/ciel-villes.json').write_text(json.dumps(found, separators=(',', ':')).replace('],', '],\n') + '\n')
