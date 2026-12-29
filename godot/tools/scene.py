"""Lists every city model, sign and tree in quayside.tscn, so each one can be moved or swapped in the Godot editor."""
import os, json, math
from lib import HERE, MODELS
SKIP = ('car_', 'solid', 'prop_', 'person_'); D = f'{HERE}/data/'
n = sorted(f[:-4] for f in os.listdir(MODELS) if f.endswith('.glb') and not f.startswith(SKIP)); props = sorted(f[:-4] for f in os.listdir(MODELS) if f.endswith('.glb') and f.startswith('prop_'))
signs, lamps = [], []
for k in ('city', 'hero', 'street', 'bridge', 'centre', 'roads'): s, l = json.load(open(D + k + '_extra.json')); signs += s; lamps += l
keep = []       # shop and doorway lights close together count as one
for l in sorted(lamps, key=lambda l: -l['range']):
    if l['range'] > 9 or -1000 < l['at'][0] < 560 and -1000 < l['at'][2] < 160 and all((l['at'][0] - k['at'][0]) ** 2 + (l['at'][2] - k['at'][2]) ** 2 > 200 for k in keep if k['range'] <= 9): keep.append(l)
lamps = keep
st = json.load(open(D + 'street_inst.json')); st['inst'] += json.load(open(D + 'centre_inst.json')); json.dump(lamps, open(f'{HERE}/../assets/lamps.json', 'w')); json.dump(st['cars'] + json.load(open(D + 'roads_cars.json')), open(f'{HERE}/../assets/parked.json', 'w'))
fonts = sorted({s['font'] for s in signs}); mats = sorted({s['mat'] for s in signs}); o = ['[gd_scene format=3]\n']
o += [f'[ext_resource type="PackedScene" path="res://assets/models/{a}.glb" id="{a}"]' for a in n + props] + [f'[ext_resource type="FontFile" path="res://assets/fonts/{f}.ttf" id="f_{f}"]' for f in fonts] + [f'[ext_resource type="Material" path="res://materials/{m}.tres" id="m_{m}"]' for m in mats] + ['']
for i, s in enumerate(signs): o.append(f'[sub_resource type="TextMesh" id="t{i}"]\nmaterial = ExtResource("m_{s["mat"]}")\ntext = "{s["text"]}"\nfont = ExtResource("f_{s["font"]}")\nfont_size = 64\npixel_size = {s["size"] / 46:.5f}\ndepth = {s["depth"]}\n')
o.append('[node name="Quayside" type="Node3D"]\n'); o += [f'[node name="{a}" parent="." instance=ExtResource("{a}")]\n' for a in n]; o += ['[node name="Signs" type="Node3D" parent="."]\n', '[node name="Trees" type="Node3D" parent="."]\n']
def tf(x, y, z, p): return 'transform = Transform3D(' + ', '.join(f'{v:.4f}' for v in (x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2], *p)) + ')\n'
for i, s in enumerate(signs): z = s['n']; x = (z[2], 0, -z[0]); o.append(f'[node name="Sign{i}" type="MeshInstance3D" parent="Signs"]\n' + tf(x, (0, 1, 0), z, s['at']) + f'mesh = SubResource("t{i}")\n')
for i, t in enumerate(st['inst']): c, d, k = math.cos(t['turn']), math.sin(t['turn']), t['scale']; o.append(f'[node name="Tree{i}" parent="Trees" instance=ExtResource("{t["model"]}")]\n' + tf((c * k, 0, -d * k), (0, k, 0), (d * k, 0, c * k), t['at']))
open(f'{HERE}/../quayside.tscn', 'w').write('\n'.join(o)); print(len(n), 'models', len(signs), 'signs', len(lamps), 'lamps')
