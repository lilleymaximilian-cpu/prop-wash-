"""Writes the project's materials. In Godot, open any file in res://materials to change how that surface looks everywhere."""
import os
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../materials'); os.makedirs(D, exist_ok=True)
def srgb(h): return ', '.join(f'{int(h[i:i + 2], 16) / 255:.4f}' for i in (0, 2, 4)) + ', 1'
def surface(name, tex, tile, tint='ffffff', **k):
    r = [('Shader', 'shaders/surface.gdshader', 's'), *[('Texture2D', f'assets/tex/{tex}_{x}.jpg', x) for x in 'cnr'], ('Texture2D', 'assets/tex/macro.png', 'm')]
    p = [('shader', 'ExtResource("s")'), ('render_priority', 0)] + [('shader_parameter/' + a, f'ExtResource("{b}")') for a, b in (('colour', 'c'), ('bumps', 'n'), ('rough_ao', 'r'), ('macro', 'm'))] + [('shader_parameter/tile', float(tile)), ('shader_parameter/tint', f'Color({srgb(tint)})')] + [('shader_parameter/' + a, str(v).lower() if isinstance(v, bool) else v) for a, v in k.items()]
    write(name, 'ShaderMaterial', r, p)
def shader(name, file, params, tex=()): write(name, 'ShaderMaterial', [('Shader', f'shaders/{file}.gdshader', 's')] + [('Texture2D', f'assets/tex/{t}', f't{i}') for i, (_, t) in enumerate(tex)], [('shader', 'ExtResource("s")')] + [(f'shader_parameter/{a}', f'ExtResource("t{i}")') for i, (a, _) in enumerate(tex)] + [(f'shader_parameter/{a}', v) for a, v in params.items()])
def plain(name, colour, rough=.5, metal=0., **k): write(name, 'StandardMaterial3D', [], [('vertex_color_use_as_albedo', 'true'), ('albedo_color', f'Color({srgb(colour)})'), ('metallic', float(metal)), ('roughness', float(rough))] + list(k.items()))
def glow(name, colour, energy, albedo='ffffff'): plain(name, albedo, .4, emission_enabled='true', emission=f'Color({srgb(colour)})', emission_energy_multiplier=float(energy))
def write(name, kind, res, props):
    open(f'{D}/{name}.tres', 'w').write(f'[gd_resource type="{kind}" format=3]\n\n' + ''.join(f'[ext_resource type="{t}" path="res://{p}" id="{i}"]\n' for t, p, i in res) + '\n[resource]\n' + f'resource_name = "{name}"\n' + ''.join(f'{a} = {b}\n' for a, b in props))

# Ground
surface('asphalt', 'asphalt', 4, dirt=.35, ground=True); surface('paving', 'paving', 3.6, 'f6e4ca', ground=True, saturation=.9, dirt=.3); surface('paving_buff', 'paving', 3.6, 'f3dfc2', ground=True, saturation=1.0, dirt=.3)
surface('setts', 'setts', 2, ground=True, dirt=.3); surface('kerb', 'concrete', 4, 'f0eeea', ground=True, dirt=.35); surface('grass', 'grass', 3, dirt=.4, rough_scale=1.0); surface('timber', 'timber', 2.4, dirt=.2); surface('timber_grey', 'timber', 2.4, 'd8dce0', saturation=.35, dirt=.2)
surface('ground', 'concrete', 4, 'c8c4ba', ground=True, dirt=.4); surface('quaywall', 'ashlar', 3.6, '8f8b80', saturation=.6, dirt=.7)
# Walls
surface('sandstone', 'ashlar', 3.6, dirt=.35); surface('sandstone_pale', 'ashlar', 3.6, 'fffaf2', saturation=.65, dirt=.25); surface('sandstone_red', 'ashlar', 3.6, 'c98f7c', saturation=.85, dirt=.25); surface('sandstone_old', 'ashlar', 3.6, 'b5ada0', saturation=.8, dirt=.6)
surface('brick', 'brick', 1.8, dirt=.3); surface('brick_dark', 'brick', 1.8, 'a08c86', saturation=.8, dirt=.35); surface('brick_orange', 'brick', 1.8, 'ffd8b8', dirt=.25); surface('buff', 'buff', 1.8, dirt=.3); surface('buff_pale', 'buff', 1.8, 'fffaf0', saturation=.48, dirt=.25)
surface('render_white', 'render', 3, dirt=.22); surface('render_cream', 'render', 3, 'fff0d2', dirt=.25); surface('concrete', 'concrete', 4, dirt=.35); surface('concrete_pale', 'concrete', 4, 'fffdf8', dirt=.25)
surface('panel_white', 'panel', 3, dirt=.15); surface('panel_grey', 'panel', 3, '8f969c', dirt=.15, metal=.3); surface('panel_dark', 'panel', 3, '45494e', dirt=.12, metal=.3); surface('panel_silver', 'panel', 3, 'd8dce0', metal=.85, dirt=.12); surface('panel_teal', 'panel', 3, '5f8f8c', dirt=.12, metal=.2); surface('panel_copper', 'panel', 3, 'c07a50', dirt=.2, metal=.6)
surface('slate', 'slate', 3, dirt=.3); surface('zinc', 'zinc', 4, metal=.6, dirt=.2); surface('zinc_dark', 'zinc', 4, '80868c', metal=.6, dirt=.2); surface('roofing', 'concrete', 4, '8a8a8a', dirt=.4)
surface('honey', 'ashlar', 3.6, 'fff0dc', saturation=.86, dirt=.34); surface('honey_pale', 'ashlar', 3.6, 'fffaee', saturation=.62, dirt=.25); surface('sandstone_pink', 'ashlar', 3.6, 'dcb6a4', saturation=.6, dirt=.3); surface('courts_stone', 'ashlar', 3.6, 'a87a6a', saturation=.62, dirt=.35); surface('granite', 'ashlar', 3.6, 'd6d0c6', saturation=.45, dirt=.45)
surface('buff_cream', 'buff', 1.8, 'fff4e0', saturation=.55, dirt=.2); surface('brick_red2', 'brick', 1.8, 'c89a8c', saturation=.9, dirt=.25); surface('panel_red', 'panel', 3, '8a2323', dirt=.2, metal=.2); surface('timber_dark', 'timber', 2.4, '5b4c44', saturation=.6, dirt=.3); surface('shell', 'panel', 6, '9fb0c0', metal=.9, rough_scale=.75, dirt=.10); surface('verdigris', 'zinc', 4, '5f9a82', metal=.35, dirt=.25)
# Steel and paint
surface('steel', 'zinc', 4, 'd8dadc', metal=.9, rough_scale=.8, dirt=.1); surface('steel_white', 'render', 3, 'ffffff', rough_scale=.55, dirt=.1); surface('tyne_green', 'render', 3, '3f7673', rough_scale=.65, dirt=.35)
for n, c, r in (('alu_dark', '26292c', .45), ('alu_grey', '6f7579', .4), ('alu_white', 'e6e7e6', .45), ('iron', '17191b', .5), ('black', '0c0d0e', .6), ('gloss_black', '0b0c0e', .28), ('rubber', '121213', .85), ('paint_red', 'a81c1c', .35), ('paint_blue', '1c3f78', .35), ('paint_teal', '17595a', .4), ('paint_yellow', 'e0aa14', .5), ('white', 'e8e8e6', .5), ('sign_blue', '0f4ea2', .4)): plain(n, c, r)
plain('line_white', 'd9d9d4', .7, render_priority=1); plain('line_yellow', 'd2a21e', .7, render_priority=1)
plain('gold', 'd9a441', .3, .9); plain('bark', '4c4238', .95)
# Glass
shader('glass', 'glass', dict(mirror=.20, lit=.42)); shader('glass_office', 'glass', dict(mirror=.34, lit=.6, depth=7.0, tint='Color(0.74, 0.85, 0.87, 1)')); shader('glass_shop', 'glass', dict(mirror=.10, lit=.9, depth=6.0, shop='true')); shader('glass_dark', 'glass', dict(mirror=.45, lit=.3, tint='Color(0.5, 0.58, 0.62, 1)'))
write('clear', 'StandardMaterial3D', [], [('transparency', 1), ('cull_mode', 2), ('albedo_color', 'Color(0.75, 0.9, 0.88, 0.16)'), ('metallic', .2), ('roughness', .04)])
shader('water', 'water', {}, [('ripples', 'ripples.png')]); shader('leaves', 'leaves', {}, [('leaves', 'leaves.png')])
# Lights. The lamp heads are brightened at night by the game.
glow('lamp', 'fff0d8', .6); glow('sign_white', 'ffffff', .8); glow('sign_warm', 'ffc878', 1.0); glow('sign_red', 'ff2a20', 1.0, 'ff6a5a'); plain('palm', '4f7a2c', .6, cull_mode=2); glow('fairy', 'fff2d0', .2); glow('sign_aqua', '4fd8ff', 1.0, 'a0e8ff')
print(len(os.listdir(D)), 'materials')
# Car
write('car_paint', 'StandardMaterial3D', [], [('albedo_color', f'Color({srgb("cfd3d6")})'), ('metallic', .15), ('roughness', .32), ('clearcoat_enabled', 'true'), ('clearcoat', 1.0), ('clearcoat_roughness', .03)])
plain('car_glass', '0b0e11', .03, .6); plain('car_black', '08090a', .15); plain('car_carbon', '121315', .45, .2); plain('car_rim', '2a2c2f', .3, .85); plain('car_caliper', 'd8a010', .4); glow('car_drl', 'f2f7ff', 2.5); glow('car_tail', 'ff1a10', .6, '7a0808'); glow('car_marker', 'ff8a14', .3, 'ff8a14')
write('hatch_paint', 'StandardMaterial3D', [], [('albedo_color', f'Color({srgb("8a9096")})'), ('metallic', .1), ('roughness', .35), ('clearcoat_enabled', 'true'), ('clearcoat', .9), ('clearcoat_roughness', .05)]); glow('traffic_tail', 'ff2014', .5, '8a0c0a')
glow('signal_red', 'ff2010', 3, 'ff3020'); glow('signal_amber', 'ff9a10', 2.5, 'ffa020'); glow('signal_green', '20ff70', 2.5, '40ff90'); plain('signal_off', '141414', .5)
