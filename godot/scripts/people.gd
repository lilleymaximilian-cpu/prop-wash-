extends Node3D
## People strolling along the mapped walks. They step back and wait when your car comes close, so nobody is ever run over.
const NEAR := 130.0
const CLOSE := 24.0      # nearer than this, the detailed figures
const KINDS := ["a", "b", "c", "d", "e", "f"]
var game
var walks: Array[Curve3D] = []
var crowd := []
var meshes: Array[MultiMesh] = []

func _ready() -> void:
	physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
	var rnd := RandomNumberGenerator.new()
	rnd.seed = 4
	for w in JSON.parse_string(FileAccess.get_file_as_string("res://assets/walks.json")):
		var c := Curve3D.new()
		for p in w: c.add_point(Vector3(p[0], p[1], p[2]))
		walks.append(c)
		for k in 1 + int(c.get_baked_length() / 45.0):
			crowd.append({walk = walks.size() - 1, at = rnd.randf() * c.get_baked_length(), way = 1.0 if rnd.randf() < 0.5 else -1.0, pace = rnd.randf_range(1.0, 1.6), go = 1.0, step = rnd.randf(), look = rnd.randf(), tall = rnd.randf_range(0.93, 1.06), side = Vector3.ZERO, pos = Vector3(0, -99, 0), kind = rnd.randi() % KINDS.size()})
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
	for p in crowd:
		var c: Curve3D = walks[p.walk]
		var here: Vector3 = c.sample_baked(p.at)
		if here.distance_squared_to(eye) > NEAR * NEAR and here.distance_squared_to(car) > NEAR * NEAR: continue
		var d: Vector3 = (c.sample_baked(p.at + 0.6) - c.sample_baked(p.at - 0.6)) * p.way
		d.y = 0.0
		d = d.normalized()
		# Keep clear of the car, and of where it will be in a moment.
		var at: Vector3 = here + p.side
		var fwd: Vector3 = -game.car.global_basis.z
		var course: Vector3 = Vector3(v.x, 0, v.z) if v.length_squared() > 4.0 else Vector3(fwd.x, 0, fwd.z)
		course = course.normalized()
		var close: Vector3 = Geometry3D.get_closest_point_to_segment(at, car, car + v * 1.2)
		var away: Vector3 = at - close
		var level: bool = absf(away.y) < 3.0
		away.y = 0.0
		var gap: float = away.length()
		if gap < 4.0 and level:
			# Step across the car's path to the nearer side, never along it.
			var across := Vector3(-course.z, 0, course.x)
			if across.dot(at - car) < 0.0: across = -across
			p.side += across * minf(4.0 - gap, dt * (7.0 + v.length() * 0.3))
			# However the car got here, nobody is ever inside it.
			var q: Vector3 = game.car.to_local(here + p.side)
			if absf(q.x) < 1.5 and absf(q.z) < 2.9:
				var out: Vector3 = game.car.global_basis.x
				out.y = 0.0
				p.side += out.normalized() * ((1.5 if q.x >= 0.0 else -1.5) - q.x)
			at = here + p.side
			p.go = move_toward(p.go, 0.0, dt * 4.0)
		else:
			var home: float = minf(1.0, dt * 0.8) if gap > 6.0 else 0.0
			p.side -= p.side * home
			p.go = move_toward(p.go, 1.0, dt * 1.5) if gap > 5.0 else p.go
		p.at += p.way * p.pace * p.go * dt
		if p.at > c.get_baked_length() - 0.7 or p.at < 0.7:
			p.way = -p.way
			p.at = clampf(p.at, 0.7, c.get_baked_length() - 0.7)
		p.step = fposmod(p.step + dt * p.pace * p.go * 0.72, 1.0)
		if d.length_squared() < 0.5: d = Vector3.FORWARD
		p.pos = at
		var which: int = p.kind * 2 + (0 if at.distance_squared_to(eye) < CLOSE * CLOSE else 1)
		var m: MultiMesh = meshes[which]
		m.set_instance_transform(n[which], Transform3D(Basis.looking_at(d), at))
		m.set_instance_custom_data(n[which], Color(p.look, p.step, p.go, p.tall))
		n[which] += 1
	for k in meshes.size(): meshes[k].visible_instance_count = n[k]
