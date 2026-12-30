extends Node3D
## Cars that drive the mapped routes, slow for whatever is in front, and stay out of your way.

const PAINTS := ["9aa1a6", "d8dadb", "2a2f36", "24406e", "8c1d1d", "b9bdc0", "5b6b78", "e8e8e4", "3c5a4a", "a9672a"]
const CRUISE := 11.5
var game
var cars := []
var routes := []
var paints := {}
var _tick := 0
var hits := 0
var ranges := []
var parked: Array[RigidBody3D] = []
var _reach := BoxShape3D.new()
var joins := []      # for each route: where it joins an earlier one, as [distance along this, the other route, distance along that]

func _ready() -> void:
	_reach.size = Vector3(2.0, 0.9, 4.5)
	physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
	for r in JSON.parse_string(FileAccess.get_file_as_string("res://assets/routes.json")):
		var c := Curve3D.new()
		for p in r: c.add_point(Vector3(p[0], p[1] + 0.01, p[2]))
		routes.append(c)
	for i in routes.size():
		joins.append(_joins(i))
	for i in routes.size():
		var n := int(routes[i].get_baked_length() / 105.0)
		for k in n:
			var bus: bool = n >= 5 and k % 5 == 2
			var car: Node3D = _bus("ab"[(k / 5 + i) % 2]) if bus else _make(PAINTS[(i * 5 + k * 3) % PAINTS.size()], true)
			car.visible = false
			cars.append({node = car, route = i, at = 40.0 + k * 105.0, v = CRUISE, want = CRUISE * randf_range(0.85, 1.1), gap = 60.0, soon = [Vector3.ZERO, Vector3.ZERO], half = 5.5 if bus else 2.1, loose = false, still = 0.0})
			car.set_meta("car", cars[-1])
			if bus: cars[-1].want *= 0.85
	for p in JSON.parse_string(FileAccess.get_file_as_string("res://assets/parked.json")):
		var c := _make(p.paint, false)
		c.position = Vector3(p.at[0], p.at[1], p.at[2])
		c.rotation.y = p.turn
		c.set_meta("home", c.transform)
		parked.append(c)

## Clears the road round a place, so you never start on top of somebody.
func clear(p: Vector3) -> void:
	for b in parked:      # shunted parked cars go back to their spaces
		if not b.freeze:
			_settle(b)
			b.transform = b.get_meta("home")
	for c in cars:
		if c.loose:
			if c.node.global_position.distance_to(p) < 45.0: _wreck(c, p, 1000.0, true)
			continue
		var curve: Curve3D = routes[c.route]
		while curve.sample_baked(c.at).distance_to(p) < 45.0:
			c.at = fposmod(c.at + 90.0, curve.get_baked_length() - 8.0)
			c.node.visible = false

func _paint(hex: String) -> Material:
	if not paints.has(hex):
		var m: StandardMaterial3D = load("res://materials/hatch_paint.tres").duplicate()
		m.albedo_color = Color(hex)
		paints[hex] = m
	return paints[hex]

func _bus(kind: String) -> Node3D:
	return _build([["car_bus_" + kind, 0.0, 60.0], ["car_bus_%s_far" % kind, 60.0, 420.0]], Vector3(2.5, 3.9, 10.8), "", true)

func _make(hex: String, moving: bool) -> RigidBody3D:
	return _build([["car_hatchback", 0.0, 45.0], ["car_hatchback_far", 45.0, 420.0]], Vector3(1.8, 1.3, 4.1), hex, moving)

func _build(lods: Array, size: Vector3, hex: String, moving: bool) -> RigidBody3D:
	var body := RigidBody3D.new()      # carried along its route until something hits it, then free to be shoved
	body.freeze_mode = RigidBody3D.FREEZE_MODE_KINEMATIC
	body.freeze = true
	body.mass = 11500.0 if size.z > 6.0 else 1250.0
	body.collision_mask = 5
	body.linear_damp = 0.4
	body.angular_damp = 1.0
	body.physics_material_override = PhysicsMaterial.new()
	body.physics_material_override.friction = 0.55
	body.set_meta("size", size)
	body.collision_layer = 4      # its own layer, so cars behind you never block the camera
	var c := CollisionShape3D.new()
	c.shape = BoxShape3D.new()
	c.shape.size = size
	c.position.y = 0.2 + size.y / 2.0
	body.add_child(c)
	for lod in lods:
		var s: Node3D = load("res://assets/models/%s.glb" % lod[0]).instantiate()
		body.add_child(s)
		for m in s.find_children("*", "MeshInstance3D", true, false):
			m.visibility_range_begin = lod[1]
			m.visibility_range_end = lod[2]
			if lod[1] > 0.0: m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			ranges.append([m, lod[1], lod[2]])
			for i in m.mesh.get_surface_count():
				if m.mesh.surface_get_material(i).resource_name == "hatch_paint":
					m.set_surface_override_material(i, _paint(hex))
	if moving:
		var l := SpotLight3D.new()
		l.position = Vector3(0, 0.65, 0.05 - size.z / 2.0)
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

func _joins(i: int) -> Array:
	var found := []
	var c: Curve3D = routes[i]
	for j in i:
		var o: Curve3D = routes[j]
		var apart := false
		for k in int(c.get_baked_length() / 2.0):
			var p := c.sample_baked(k * 2.0)
			var at := o.get_closest_offset(p)
			var q := o.sample_baked(at)
			var gap := p.distance_to(q)
			if gap > 5.0: apart = true
			elif gap < 2.2 and apart:
				var a := c.sample_baked(k * 2.0 + 5.0) - p
				var b := o.sample_baked(at + 5.0) - q
				if a.length() > 1.0 and b.length() > 1.0 and a.normalized().dot(b.normalized()) > 0.3:
					found.append([k * 2.0, j, at])
					apart = false
	return found

## Anything the player's car is about to run into comes loose, so the crash is shared between the two.
func _bump() -> void:
	var car: Car = game.car
	var v := car.linear_velocity
	if v.length() < 1.0: return
	var q := PhysicsShapeQueryParameters3D.new()
	q.shape = _reach
	q.transform = car.global_transform.translated_local(Vector3(0, 0.6, 0)).translated(v * 0.02)
	q.collision_mask = 4
	for h in get_world_3d().direct_space_state.intersect_shape(q, 8):
		var b: RigidBody3D = h.collider as RigidBody3D
		if b == null or not b.freeze: continue
		var c: Dictionary = b.get_meta("car") if b.has_meta("car") else {}
		var own: Vector3 = -b.global_basis.z * c.v if c else Vector3.ZERO
		var blow := (v - own).length()
		if blow < 1.5: continue
		hits += 1
		var size: Vector3 = b.get_meta("size")
		var s: CollisionShape3D = b.get_child(0)      # now it rests on its wheels
		s.shape.size.y = size.y + 0.17
		s.position.y = 0.03 + s.shape.size.y / 2.0
		b.freeze = false
		b.linear_velocity = own
		b.angular_velocity = Vector3.ZERO
		car.knock = maxf(car.knock, clampf(blow / 12.0, 0.3, 1.0))
		if c:
			c.loose = true
			c.still = 0.0
			c.v = 0.0

## A car that has been hit stays where it ends up until you are well away or not looking, then rejoins its route.
func _wreck(c: Dictionary, me: Vector3, dt: float, now := false) -> void:
	var b: RigidBody3D = c.node
	c.still += dt
	var cam: Camera3D = get_viewport().get_camera_3d()
	var far := b.global_position.distance_to(me)
	var unseen := cam == null or cam.is_position_behind(b.global_position)
	if not now and b.global_position.y > -1.0 and (c.still < 8.0 or far < 45.0 or (far < 160.0 and not unseen)): return
	_settle(b)
	b.visible = false
	b.position.y = -60.0
	c.loose = false

## How far off cars are drawn, for slower computers.
func reach(k: float) -> void:
	for r in ranges:
		r[0].visibility_range_begin = r[1] * k
		r[0].visibility_range_end = r[2] * k * (0.75 if r[1] > 0.0 else 1.0)

func _settle(b: RigidBody3D) -> void:
	var size: Vector3 = b.get_meta("size")
	var s: CollisionShape3D = b.get_child(0)
	s.shape.size.y = size.y
	s.position.y = 0.2 + size.y / 2.0
	b.linear_velocity = Vector3.ZERO
	b.angular_velocity = Vector3.ZERO
	b.freeze = true

## Is there space on the road here for another car?
func _room(c: Dictionary, here: Vector3) -> bool:
	for o in cars:
		if o != c and o.node.visible and o.node.global_position.distance_to(here) < 10.0 + o.half + c.half: return false
	return true

## Clear distance to the next car in the way, whichever route it is on.
func _ahead(i: int, c: Dictionary, curve: Curve3D, here: Vector3, d: Vector3) -> float:
	var gap := 60.0
	var soon := curve.sample_baked(minf(c.at + 12.0, curve.get_baked_length()))
	var L := curve.get_baked_length()
	c.soon = [curve.sample_baked(minf(c.at + 8.0, L)), curve.sample_baked(minf(c.at + 16.0, L))]
	for m in joins[c.route]:      # give way where this road joins another
		var left: float = m[0] - c.at
		if left < 4.0 or left > 28.0: continue
		for o in cars:
			if o.route == m[1] and o.node.visible and o.at > m[2] - 34.0 and o.at < m[2] + 9.0: gap = minf(gap, left - 3.0)
	for j in cars.size():
		var o: Dictionary = cars[j]
		if j == i or not o.node.visible: continue
		var to: Vector3 = o.node.global_position - here
		var room: float = c.half + o.half + 0.8      # bumper to bumper, with a little to spare
		if to.length_squared() > 1600.0 or absf(to.y) > 3.0: continue
		var same: float = (-o.node.global_basis.z).dot(d)
		# Paths about to meet, as where roads join: the later car in the list lets the other go first.
		if i > j and not (same > 0.8 and to.dot(d) < -4.0):
			for k in 6:
				var mine: Vector3 = c.soon[k % 2]
				var theirs: Vector3 = [o.soon[0], o.soon[1], o.node.global_position][k / 2]
				if same > -0.5 and mine.distance_to(theirs) < room - 0.4: gap = minf(gap, maxf(0.0, to.length() - room - 3.0))
		if same < 0.5 and i < j: continue      # crossing or turning across: one of the two gives way, never both
		var f: float = to.dot(d)
		var side: float = (to - d * f).length()
		if same > 0.7 and absf(f) < room and side < 3.2 and i > j: gap = 0.0      # side by side where roads join: one drops back
		elif f > 0.5 and side < 1.7: gap = minf(gap, f - room)
		elif f > 0.0 and o.node.global_position.distance_to(soon) < room - 1.0 and same > -0.5: gap = minf(gap, to.length() - room)
	return gap

func _physics_process(dt: float) -> void:
	if game == null or game.car == null: return
	var me: Vector3 = game.car.global_position
	var dark: bool = game.MOODS[game.mood].night > 0.2
	_tick += 1
	_bump()
	for i in cars.size():
		var c: Dictionary = cars[i]
		if c.loose:
			_wreck(c, me, dt)
			continue
		var curve: Curve3D = routes[c.route]
		var L: float = curve.get_baked_length()
		var here: Vector3 = curve.sample_baked(c.at)
		var off: float = here.distance_squared_to(me)
		if off > 122500.0 or not c.node.visible:      # far away, or waiting for a space: keep moving out of sight
			if off > 122500.0 or off < 400.0 or not _room(c, here):
				c.node.visible = false
				c.at = c.at + c.want * dt if c.at < L - 9.0 else 1.0
				c.node.position.y = -60.0
				continue
			c.node.visible = true
			c.gap = 60.0
			c.soon = [here, here]
		var ahead: Vector3 = curve.sample_baked(minf(c.at + 6.0, L))
		var d: Vector3 = (ahead - here).normalized() if ahead.distance_to(here) > 0.1 else Vector3(-c.node.global_basis.z)
		if (_tick + i) % 4 == 0: c.gap = _ahead(i, c, curve, here, d)
		var gap: float = c.gap
		var to: Vector3 = me - here
		var f: float = to.dot(d)
		if f > 0.0 and f < 40.0 and absf(to.y) < 3.0 and (to - d * f).length() < (2.3 if c.half < 3.0 else 2.6): gap = minf(gap, f - c.half - 3.4)
		# Slow for bends.
		var far: Vector3 = curve.sample_baked(minf(c.at + 16.0, L))
		var bend: float = 1.0 - clampf((far - ahead).normalized().dot(d), 0.0, 1.0) if far.distance_to(ahead) > 0.5 else 0.0
		var want: float = minf(c.want * (1.0 - clampf(bend * 2.2, 0.0, 0.55)), maxf(0.0, (gap - 2.0) * 0.7))
		c.v = move_toward(c.v, want, dt * (6.5 if want < c.v else 2.2))
		c.at += c.v * dt
		if c.at > L - 7.0:
			c.at = 1.0
			c.node.visible = false
			c.node.position.y = -60.0
			continue
		if c.half > 3.0:      # a bus lies along the line between its axles
			var nose: Vector3 = curve.sample_baked(minf(c.at + 3.0, L))
			var tail: Vector3 = curve.sample_baked(maxf(c.at - 2.8, 0.0))
			if nose.distance_to(tail) > 1.0:
				here = (nose + tail) * 0.5
				d = (nose - tail).normalized()
		c.node.global_transform = Transform3D(Basis.looking_at(d), here)
		c.node.get_meta("light").visible = dark
