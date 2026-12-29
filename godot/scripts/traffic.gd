extends Node3D
## Cars that drive the mapped routes, slow for whatever is in front, and stay out of your way.

const PAINTS := ["1c2023", "d8dadb", "7e858b", "24406e", "8c1d1d", "b9bdc0", "33383c", "e8e8e4", "3c5a4a", "a9672a"]
const CRUISE := 11.5
var game
var cars := []
var routes := []
var paints := {}

func _ready() -> void:
	physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
	for r in JSON.parse_string(FileAccess.get_file_as_string("res://assets/routes.json")):
		var c := Curve3D.new()
		for p in r: c.add_point(Vector3(p[0], p[1] + 0.01, p[2]))
		routes.append(c)
	for i in routes.size():
		var n := int(routes[i].get_baked_length() / 105.0)
		for k in n:
			var car: Node3D = _make(PAINTS[(i * 5 + k * 3) % PAINTS.size()], true)
			cars.append({node = car, route = i, at = 40.0 + k * 105.0, v = CRUISE, want = CRUISE * randf_range(0.85, 1.1)})
	for p in JSON.parse_string(FileAccess.get_file_as_string("res://assets/parked.json")):
		var c := _make(p.paint, false)
		c.position = Vector3(p.at[0], p.at[1], p.at[2])
		c.rotation.y = p.turn

## Clears the road round a place, so you never start on top of somebody.
func clear(p: Vector3) -> void:
	for c in cars:
		var curve: Curve3D = routes[c.route]
		while curve.sample_baked(c.at).distance_to(p) < 45.0:
			c.at = fposmod(c.at + 90.0, curve.get_baked_length() - 8.0)

func _paint(hex: String) -> Material:
	if not paints.has(hex):
		var m: StandardMaterial3D = load("res://materials/hatch_paint.tres").duplicate()
		m.albedo_color = Color(hex)
		paints[hex] = m
	return paints[hex]

func _make(hex: String, moving: bool) -> Node3D:
	var body := AnimatableBody3D.new()
	body.sync_to_physics = false
	body.collision_layer = 4      # its own layer, so cars behind you never block the camera
	var c := CollisionShape3D.new()
	c.shape = BoxShape3D.new()
	c.shape.size = Vector3(1.8, 1.3, 4.1)
	c.position.y = 0.85
	body.add_child(c)
	for lod in [["car_hatchback", 0.0, 45.0], ["car_hatchback_far", 45.0, 420.0]]:
		var s: Node3D = load("res://assets/models/%s.glb" % lod[0]).instantiate()
		body.add_child(s)
		for m in s.find_children("*", "MeshInstance3D", true, false):
			m.visibility_range_begin = lod[1]
			m.visibility_range_end = lod[2]
			for i in m.mesh.get_surface_count():
				if m.mesh.surface_get_material(i).resource_name == "hatch_paint":
					m.set_surface_override_material(i, _paint(hex))
	if moving:
		var l := SpotLight3D.new()
		l.position = Vector3(0, 0.65, -2.0)
		l.rotation_degrees.x = -6
		l.spot_range = 26.0
		l.spot_angle = 36.0
		l.light_energy = 4.0
		l.distance_fade_enabled = true
		l.distance_fade_begin = 110.0
		l.distance_fade_length = 30.0
		body.add_child(l)
		body.set_meta("light", l)
	add_child(body)
	return body

func _physics_process(dt: float) -> void:
	if game == null or game.car == null: return
	var me: Vector3 = game.car.global_position
	var dark: bool = game.MOODS[game.mood].night > 0.2
	for c in cars:
		var curve: Curve3D = routes[c.route]
		var L: float = curve.get_baked_length()
		var here: Vector3 = curve.sample_baked(c.at)
		var ahead: Vector3 = curve.sample_baked(minf(c.at + 6.0, L))
		var d: Vector3 = (ahead - here).normalized() if ahead.distance_to(here) > 0.1 else Vector3(-c.node.global_basis.z)
		var gap: float = 60.0
		for o in cars:
			if o != c and o.route == c.route and o.at > c.at: gap = minf(gap, o.at - c.at - 5.0)
		var to: Vector3 = me - here
		var f: float = to.dot(d)
		if f > 0.0 and f < 40.0 and absf(to.y) < 3.0 and (to - d * f).length() < 2.3: gap = minf(gap, f - 5.5)
		# Slow for bends.
		var far: Vector3 = curve.sample_baked(minf(c.at + 16.0, L))
		var bend: float = 1.0 - clampf((far - ahead).normalized().dot(d), 0.0, 1.0) if far.distance_to(ahead) > 0.5 else 0.0
		var want: float = minf(c.want * (1.0 - clampf(bend * 2.2, 0.0, 0.55)), maxf(0.0, (gap - 2.0) * 0.7))
		c.v = move_toward(c.v, want, dt * (6.5 if want < c.v else 2.2))
		c.at += c.v * dt
		if c.at > L - 7.0:
			c.at = 1.0
			continue
		c.node.global_transform = Transform3D(Basis.looking_at(d), here)
		c.node.get_meta("light").visible = dark
