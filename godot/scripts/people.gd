extends Node3D
## People strolling along the mapped walks. They try to get out of your car's way, but only as fast as a person can.
## Anyone hit is thrown and tumbles under real physics, lies there for a few seconds, then gets up and walks on.
var near := 130.0
const CLOSE := 24.0      # nearer than this, the detailed figures
const KINDS := ["a", "b", "c", "d", "e", "f"]
const SOFT := 1.8        # m/s: slower than this, the car only nudges people
const MOST := 24         # people on the ground at once
var game
var walks: Array[Curve3D] = []
var crowd := []
var meshes: Array[MultiMesh] = []
var down := []           # people on the ground, longest first
var struck := 0
var handy := []          # those near enough to the car to be hit soon

func _ready() -> void:
	physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
	var rnd := RandomNumberGenerator.new()
	rnd.seed = 4
	for w in JSON.parse_string(FileAccess.get_file_as_string("res://assets/walks.json")):
		var c := Curve3D.new()
		for p in w: c.add_point(Vector3(p[0], p[1], p[2]))
		walks.append(c)
		for k in 1 + int(c.get_baked_length() / 45.0):
			crowd.append({walk = walks.size() - 1, at = rnd.randf() * c.get_baked_length(), way = 1.0 if rnd.randf() < 0.5 else -1.0, pace = rnd.randf_range(1.0, 1.6), go = 1.0, step = rnd.randf(), look = rnd.randf(), tall = rnd.randf_range(0.93, 1.06), side = Vector3.ZERO, pos = Vector3(0, -99, 0), kind = rnd.randi() % KINDS.size(), act = 1.0, nerve = rnd.randf_range(0.0, 0.8), quick = rnd.randf_range(1.4, 3.0), body = null, still = 0.0, rise = -1.0, lay = Transform3D()})
	var mat := ShaderMaterial.new()
	mat.shader = load("res://shaders/person.gdshader")
	for k in KINDS.size() * 2:
		var s: Node3D = load("res://assets/models/person_%s%s.glb" % [KINDS[k / 2], "_far" if k % 2 else ""]).instantiate()
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.use_custom_data = true
		mm.mesh = s.find_children("*", "MeshInstance3D", true, false)[0].mesh
		mm.instance_count = crowd.size()
		mm.visible_instance_count = 0
		s.free()
		var i := MultiMeshInstance3D.new()
		i.multimesh = mm
		i.material_override = mat
		if k % 2: i.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		i.custom_aabb = AABB(Vector3(-2000, -10, -2000), Vector3(4000, 200, 4000))
		add_child(i)
		meshes.append(mm)

func _process(dt: float) -> void:
	if game == null or game.car == null: return
	var eye: Vector3 = game.get_viewport().get_camera_3d().global_position
	var car: Vector3 = game.car.global_position
	var v: Vector3 = game.car.linear_velocity
	var n := PackedInt32Array()
	n.resize(meshes.size())
	handy.clear()
	for p in crowd:
		if p.body != null:
			_lying(p, dt, eye, n)
			continue
		var c: Curve3D = walks[p.walk]
		var here: Vector3 = c.sample_baked(p.at)
		if here.distance_squared_to(eye) > near * near and here.distance_squared_to(car) > near * near: continue
		var d: Vector3 = (c.sample_baked(p.at + 0.6) - c.sample_baked(p.at - 0.6)) * p.way
		d.y = 0.0
		d = d.normalized()
		# Get out of the way of the car, as quickly as a person can.
		var at: Vector3 = here + p.side
		var fwd: Vector3 = -game.car.global_basis.z
		var course: Vector3 = Vector3(v.x, 0, v.z) if v.length_squared() > 4.0 else Vector3(fwd.x, 0, fwd.z)
		course = course.normalized()
		var close: Vector3 = Geometry3D.get_closest_point_to_segment(at, car - fwd * 2.0, car + fwd * 2.0 + v * p.nerve)
		var away: Vector3 = at - close
		var level: bool = absf(away.y) < 3.0
		away.y = 0.0
		var gap: float = away.length()
		if gap < 2.1 and level:
			var across := Vector3(-course.z, 0, course.x)
			if across.dot(at - car) < 0.0: across = -across
			p.side += across * minf(2.1 - gap, dt * p.quick)
			d = across
			if v.length() < SOFT:      # a car creeping along only nudges people aside
				var q: Vector3 = game.car.to_local(here + p.side)
				if absf(q.x) < 1.2 and absf(q.z) < 2.5 and absf(q.y) < 2.0:
					var out: Vector3 = game.car.global_basis.x
					out.y = 0.0
					p.side += out.normalized() * ((1.2 if q.x >= 0.0 else -1.2) - q.x)
			at = here + p.side
			p.step = fposmod(p.step + dt * p.quick * 0.45, 1.0)
			p.go = 0.0
			p.act = move_toward(p.act, 1.0, dt * 8.0)
		else:
			if gap > 3.2 or not level:
				var back: Vector3 = p.side.limit_length(dt * 1.3)
				if p.side.length() > 0.4: d = (d * 1.3 - p.side.normalized() * Vector3(1, 0, 1)).normalized()
				p.side -= back
				p.go = move_toward(p.go, 1.0, dt * 1.5)
			p.act = move_toward(p.act, p.go, dt * 5.0)
		p.at += p.way * p.pace * p.go * dt
		if p.at > c.get_baked_length() - 0.7 or p.at < 0.7:
			p.way = -p.way
			p.at = clampf(p.at, 0.7, c.get_baked_length() - 0.7)
		p.step = fposmod(p.step + dt * p.pace * p.go * 0.72, 1.0)
		if d.length_squared() < 0.5: d = Vector3.FORWARD
		p.pos = at
		if at.distance_squared_to(car) < 900.0: handy.append(p)
		p.face = d
		var which: int = p.kind * 2 + (0 if at.distance_squared_to(eye) < CLOSE * CLOSE else 1)
		var m: MultiMesh = meshes[which]
		m.set_instance_transform(n[which], Transform3D(Basis.looking_at(d), at))
		m.set_instance_custom_data(n[which], Color(p.look, p.step, p.act, p.tall))
		n[which] += 1
	for k in meshes.size(): meshes[k].visible_instance_count = n[k]

func _draw(p: Dictionary, t: Transform3D, act: float, eye: Vector3, n: PackedInt32Array) -> void:
	var which: int = p.kind * 2 + (0 if t.origin.distance_squared_to(eye) < CLOSE * CLOSE else 1)
	meshes[which].set_instance_transform(n[which], t)
	meshes[which].set_instance_custom_data(n[which], Color(p.look, p.step, act, p.tall))
	n[which] += 1

func _physics_process(dt: float) -> void:
	if game == null or game.car == null: return
	var car: Car = game.car
	var v := car.linear_velocity
	if v.length() < SOFT: return
	for p in down:      # nobody rides along on the car: the wind and the smooth paint slide them off the nearer side
		if p.body == null or p.rise >= 0.0: continue
		var on := car.to_local(p.pos)
		if absf(on.x) < 1.3 and absf(on.z) < 2.6 and on.y > 0.2 and on.y < 2.2:
			p.ride = p.get("ride", 0.0) + dt
			if p.ride > 0.35: p.body.apply_central_force((car.global_basis.x * (1.0 if on.x >= 0.0 else -1.0) * 11.0 - v.normalized() * 3.0) * p.body.mass)
		else: p.ride = 0.0
	for p in handy:
		if p.body != null or p.pos.distance_squared_to(car.global_position) > 16.0: continue
		var q := car.to_local(p.pos)
		if absf(q.x) < 1.14 and absf(q.z) < 2.38 and absf(q.y) < 1.2: _strike(p, car, q, v)

func _strike(p: Dictionary, car: Car, q: Vector3, v: Vector3) -> void:
	struck += 1
	while down.size() >= MOST: _stand(down[0])
	# Start clear of the bodywork, whichever side was hit, so the two never begin overlapped.
	var edge := q
	if 1.16 - absf(q.x) < 2.40 - absf(q.z): edge.x = 1.16 * (1.0 if q.x > 0.0 else -1.0)
	else: edge.z = 2.40 * (1.0 if q.z > 0.0 else -1.0)
	var at: Vector3 = car.to_global(edge)
	at.y = p.pos.y + 0.93
	var b := RigidBody3D.new()
	b.mass = 75.0
	b.collision_layer = 8
	b.collision_mask = 5
	b.continuous_cd = true
	b.angular_damp = 1.2
	b.linear_damp = 0.15
	b.physics_material_override = PhysicsMaterial.new()
	b.physics_material_override.friction = 0.8
	b.physics_material_override.bounce = 0.05
	var c := CollisionShape3D.new()
	c.shape = BoxShape3D.new()
	c.shape.size = Vector3(0.46, 1.72 * p.tall, 0.30)
	b.add_child(c)
	var face: Vector3 = p.get("face", Vector3.FORWARD)
	b.transform = Transform3D(Basis.looking_at(face), at)
	add_child(b)
	var fast := v.length()
	var course := v / fast
	var out := car.global_basis.x * signf(q.x) * absf(q.x) * minf(fast * 0.12, 2.0)
	b.linear_velocity = v * 0.78 + out + Vector3.UP * minf(0.6 + fast * 0.12, 4.5)
	b.angular_velocity = course.cross(Vector3.UP) * minf(fast * 0.32, 7.0) + Vector3(0, q.x * fast * 0.12, 0)      # feet are swept away first
	car.apply_central_impulse(-v * 45.0)
	car.knock = maxf(car.knock, clampf(fast / 16.0, 0.2, 1.0))
	p.body = b
	p.still = 0.0
	p.ride = 0.0
	p.rise = -1.0
	down.append(p)

## Someone on the ground: tumbling, lying still, or getting back up.
func _lying(p: Dictionary, dt: float, eye: Vector3, n: PackedInt32Array) -> void:
	var b: RigidBody3D = p.body
	var middle := Vector3(0, -0.93, 0)
	if p.rise < 0.0:
		var t := b.global_transform
		p.pos = t.origin
		p.act = move_toward(p.act, -1.0, dt * 6.0)
		p.still = p.still + dt if b.linear_velocity.length() < 0.4 else 0.0
		if t.origin.y < -1.0 or minf(t.origin.distance_to(eye), t.origin.distance_to(game.car.global_position)) > near:      # in the river, or left far behind
			p.side = Vector3.ZERO
			_stand(p)
			return
		if p.still > 4.0 + p.look * 3.0 and game.car.linear_velocity.length() < 1.0 or p.still > 4.0 + p.look * 3.0 and game.car.global_position.distance_to(t.origin) > 6.0:
			p.lay = t
			p.rise = 0.0
			b.freeze = true
			b.collision_layer = 0
			var c: Curve3D = walks[p.walk]
			p.at = clampf(c.get_closest_offset(t.origin), 0.7, c.get_baked_length() - 0.7)
			var feet: Vector3 = game.ground(t.origin)
			var q: Vector3 = game.car.to_local(feet)
			if absf(q.x) < 1.5 and absf(q.z) < 2.7:      # climbs down beside the car
				feet = game.ground(game.car.to_global(Vector3(1.6 if q.x >= 0.0 else -1.6, q.y, q.z)))
			p.side = feet - c.sample_baked(p.at)
		_draw(p, t * Transform3D(Basis(), middle), p.act, eye, n)
		return
	p.rise = minf(1.0, p.rise + dt / 1.8)
	var k: float = smoothstep(0.0, 1.0, p.rise)
	var stand := Transform3D(Basis.looking_at(p.get("face", Vector3.FORWARD)), walks[p.walk].sample_baked(p.at) + p.side)
	var lie: Transform3D = p.lay * Transform3D(Basis(), middle)
	var turn := lie.basis.get_rotation_quaternion().slerp(stand.basis.get_rotation_quaternion(), k)
	p.act = -(1.0 - k)
	p.pos = lie.origin.lerp(stand.origin, k)
	_draw(p, Transform3D(Basis(turn), p.pos), p.act, eye, n)
	if p.rise >= 1.0: _stand(p)

func _stand(p: Dictionary) -> void:
	if p.body != null: p.body.queue_free()
	p.body = null
	p.go = 0.0
	p.act = 0.0
	down.erase(p)
