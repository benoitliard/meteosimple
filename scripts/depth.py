"""Écrit public/profondeur.json, la profondeur du Saint-Laurent, de Montréal au golfe.

Source : grille GEBCO 2026, domaine public, https://doi.org/10.5285/4f68d5c7-45eb-f999-e063-7086abc036fa, lue chez CEDA.
Une case vaut 1/240 de degré : environ 460 m du nord au sud, 310 m d'est en ouest.
Une fois par an : python3 scripts/depth.py [grille.dods] (demande numpy et scipy, 22 Mo à lire sans fichier).
"""
import json
import sys
import urllib.request
from pathlib import Path

import numpy as np
from scipy import ndimage

GRID = ('https://dap.ceda.ac.uk/thredds/dodsC/bodc/gebco/global/gebco_2026/ice_surface_elevation/netcdf/GEBCO_2026.nc.dods'
        '?elevation.elevation%5B32400:1:33959%5D%5B25296:1:28799%5D')
WEST, NORTH, CELLS = -74.6, 51.5, 240
TOP, BOTTOM = 50.4, 45.2  # même cadre dans public/depth.js
STEPS = [(20, 1), (60, 2), (200, 5), (600, 20)]  # jusqu'à (m), pas (m) : mêmes valeurs dans public/depth.js
RIVER = (48.65, -68.6)  # un point de l'estuaire : l'eau qui le touche va du port de Montréal au golfe
REACH = 3  # cases ajoutées au bord : la carte les coupe au vrai rivage


def read():
    if len(sys.argv) > 1:
        return Path(sys.argv[1]).read_bytes()
    with urllib.request.urlopen(GRID, timeout=110) as answer:
        return answer.read()


def place(lat, lon):
    return int((NORTH - lat) * CELLS), int((lon - WEST) * CELLS)


data = read()
start = data.index(b'Data:\n') + 14  # après l'en-tête, deux fois la longueur
depth = -np.frombuffer(data[start:], '>i4').reshape(1560, 3504)[::-1].astype(int)

# Pointes isolées, deux fois plus creuses que tout ce qui les entoure : des erreurs de la grille.
around = ndimage.median_filter(depth, 9)
wrong = (depth > 100) & (around > 0) & (depth > 2.2 * around) & (depth - around > 200)
depth = np.where(wrong, around, depth)

wet = depth > 0
for lat, lon in [(47, -60.75), (45.65, -61.6)]:  # l'Atlantique : à l'est du Cap-Breton, et au sud du détroit de Canso
    row, column = place(lat, lon)
    wet[row:, column:] = False
parts, _ = ndimage.label(wet, np.ones((3, 3)))
keep = wet & (parts == parts[place(*RIVER)])  # en amont, la grille donne 66 m près de Salaberry : faux

far, (rows, columns) = ndimage.distance_transform_edt(~keep, return_indices=True)
depth = np.where(far <= REACH, depth[rows, columns], 0)
first, last = round((NORTH - TOP) * CELLS), round((NORTH - BOTTOM) * CELLS)
if depth[:first].any() or keep[last:].any():
    raise SystemExit('le cadre coupe le fleuve')
depth = depth[first:last]

marks = [0]
for limit, step in STEPS:
    marks += range(marks[-1] + step, limit + 1, step)
marks = np.array(marks)
levels = np.where(depth > 0, np.abs(depth[..., None] - marks[1:]).argmin(-1) + 1, 0)

# Écart avec la case de gauche, un caractère par case ; « ! » et deux caractères : autant de cases sans écart.
steps = np.hstack([levels[:, :1], np.diff(levels)]) % len(marks)
lines = []
for line in steps.tolist():
    text, run = '', 0
    for step in [*line, None]:
        if step == 0:
            run += 1
            continue
        text += '#' * run if run < 4 else f'!{chr(35 + run // 88)}{chr(35 + run % 88)}'
        text += '' if step is None else chr(35 + step)
        run = 0
    lines.append(text)
path = Path(__file__).parent.parent / 'public' / 'profondeur.json'
path.write_text(json.dumps({'rows': lines}, separators=(',', ':')) + '\n')
print(f'{int(keep.sum())} cases d’eau, {int(wrong.sum())} pointes corrigées, {len(marks)} paliers, {depth.max()} m au plus creux, {path.stat().st_size // 1024} Ko')
