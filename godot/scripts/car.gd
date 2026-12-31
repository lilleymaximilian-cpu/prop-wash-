class_name Car
extends RigidBody3D
## The player's car: four sprung wheels, each with its own tyre. Every number you might want to tune is here.

@export var engine_power := 386000.0      ## Watts (525 PS)
@export var top_revs := 9000.0
@export var gears: Array[float] = [3.75, 2.38, 1.72, 1.34, 1.11, 0.96, 0.84]
@export var final_drive := 4.27
@export var grip := 1.45
@export var steer_max := 0.56             ## Radians at the wheels
@export var spring := 62000.0
@export var damper := 5200.0
@export var roll_bar := 26000.0
@export var brake_force := 21000.0
@export var drag := 0.78
@export var downforce := 1.6

const R := 0.36
const WHEEL_INERTIA := 1.6
const REST := 0.13
const AXLES := [Vector3(-0.80, R, -1.25), Vector3(0.80, R, -1.25), Vector3(-0.785, R, 1.207), Vector3(0.785, R, 1.207)]

var gear := 1            # -1 reverse, 1 to 7 forwards
var revs := 900.0
var speed := 0.0         # m/s, forwards
var throttle := 0.0
var brake := 0.0
var steer := 0.0
var handbrake := false
var driven := true       # false while a menu is open or a test drives it
var slide := 0.0         # how hard the tyres are sliding, for sound
var skid := [0.0, 0.0, 0.0, 0.0]
var push := Vector3.ZERO  # smoothed acceleration in the car's own directions, for the camera
var helm: Node3D          # the steering wheel
var dial: Label3D
var knock := 0.0          # a blow just taken, for the sound and the pad
var _was := Vector3.ZERO
var _smoke: Array[GPUParticles3D] = []
var _buzz := 0.0
var wet := 0.0
var wheels: Array[Node3D] = []
var spin := [0.0, 0.0, 0.0, 0.0]
var turn := [0.0, 0.0, 0.0, 0.0]
var squash := [0.0, 0.0, 0.0, 0.0]
var load_now := [0.0, 0.0, 0.0, 0.0]
var home := Transform3D()
var _shift := 0.0
var _back := 0.0
var _tail: StandardMaterial3D
var _lights: Array[Light3D] = []

func _ready() -> void:
	mass = 1450.0
	collision_mask = 5      # the city and other cars
	center_of_mass_mode = RigidBody3D.CENTER_OF_MASS_MODE_CUSTOM
	center_of_mass = Vector3(0, 0.40, 0.14)
	inertia = Vector3(2300, 2450, 620)
	linear_damp_mode = RigidBody3D.DAMP_MODE_REPLACE
	angular_damp_mode = RigidBody3D.DAMP_MODE_REPLACE
	angular_damp = 0.05
	can_sleep = false
	continuous_cd = true
	var pm := PhysicsMaterial.new()
	pm.friction = 0.25
	pm.bounce = 0.05
	physics_material_override = pm
	for b in [[Vector3(1.86, 0.5, 4.3), Vector3(0, 0.52, 0)], [Vector3(1.4, 0.4, 2.0), Vector3(0, 0.95, 0.15)]]:
		var c := CollisionShape3D.new()
		c.shape = BoxShape3D.new()
		c.shape.size = b[0]
		c.position = b[1]
		add_child(c)
	var body: Node3D = load("res://assets/models/car_body.glb").instantiate()
	add_child(body)
	var tail: StandardMaterial3D = load("res://materials/car_tail.tres")
	_tail = tail.duplicate()
	for m in body.find_children("*", "MeshInstance3D", true, false):
		for i in m.mesh.get_surface_count():
			if m.mesh.surface_get_material(i) == tail:
				m.set_surface_override_material(i, _tail)
	for i in 4:
		var hub := Node3D.new()
		hub.position = AXLES[i]
		add_child(hub)
		var w: Node3D = load("res://assets/models/car_wheel%s.glb" % ("" if i < 2 else "_back")).instantiate()
		hub.add_child(w)
		w.rotation.y = PI if i % 2 == 0 else 0.0
		wheels.append(hub)
	helm = Node3D.new()
	helm.position = Vector3(0.36, 0.755, -0.42)
	helm.rotation.x = -0.36
	add_child(helm)
	helm.add_child(load("res://assets/models/car_steer.glb").instantiate())
	dial = Label3D.new()
	dial.position = Vector3(0.36, 0.942, -0.612)
	dial.pixel_size = 0.0006
	dial.font = load("res://assets/fonts/Rajdhani-Bold.ttf")
	dial.font_size = 84
	dial.outline_size = 0
	dial.modulate = Color(0.85, 0.93, 1.0)
	dial.visible = false
	add_child(dial)
	for i in [2, 3]:
		_smoke.append(_make_smoke(AXLES[i] - Vector3(0, R - 0.05, -0.15)))
	for x in [-0.68, 0.68]:
		var l := SpotLight3D.new()
		l.position = Vector3(x, 0.66, -2.40)      # just clear of the nose, or the car would shade its own lamps
		l.rotation_degrees.x = -4.5
		l.spot_range = 70.0
		l.spot_angle = 30.0
		l.spot_angle_attenuation = 1.6
		l.spot_attenuation = 1.1
		l.light_color = Color(0.93, 0.96, 1.0)
		l.light_volumetric_fog_energy = 0.4
		l.shadow_enabled = x < 0
		add_child(l)
		_lights.append(l)

func _make_smoke(at: Vector3) -> GPUParticles3D:
	var g := GPUParticles3D.new()
	g.position = at
	g.amount = 40
	g.lifetime = 1.3
	g.emitting = false
	g.local_coords = false
	g.visibility_aabb = AABB(Vector3(-15, -3, -15), Vector3(30, 9, 30))
	var m := ParticleProcessMaterial.new()
	m.direction = Vector3(0, 1, 0.6)
	m.spread = 35.0
	m.initial_velocity_min = 0.4
	m.initial_velocity_max = 1.5
	m.gravity = Vector3(0, 0.5, 0)
	m.damping_min = 0.6
	m.damping_max = 1.2
	m.scale_min = 0.7
	m.scale_max = 1.4
	var big := Curve.new()
	big.add_point(Vector2(0, 0.25))
	big.add_point(Vector2(1, 1))
	m.scale_curve = CurveTexture.new()
	m.scale_curve.curve = big
	var fade := Gradient.new()
	fade.colors = PackedColorArray([Color(1, 1, 1, 0.0), Color(1, 1, 1, 0.30), Color(1, 1, 1, 0.0)])
	fade.offsets = PackedFloat32Array([0.0, 0.12, 1.0])
	m.color_ramp = GradientTexture1D.new()
	m.color_ramp.gradient = fade
	g.process_material = m
	var q := QuadMesh.new()
	q.size = Vector2(1.7, 1.7)
	var k := StandardMaterial3D.new()
	k.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	k.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	k.vertex_color_use_as_albedo = true
	k.albedo_color = Color(0.80, 0.81, 0.83)
	k.roughness = 1.0
	k.proximity_fade_enabled = true
	k.proximity_fade_distance = 0.4
	var soft := Gradient.new()
	soft.colors = PackedColorArray([Color(1, 1, 1, 1), Color(1, 1, 1, 0.45), Color(1, 1, 1, 0)])
	soft.offsets = PackedFloat32Array([0.0, 0.45, 1.0])
	var t := GradientTexture2D.new()
	t.gradient = soft
	t.fill = GradientTexture2D.FILL_RADIAL
	t.fill_from = Vector2(0.5, 0.5)
	t.fill_to = Vector2(0.5, 0.0)
	t.width = 64
	t.height = 64
	k.albedo_texture = t
	q.material = k
	g.draw_pass_1 = q
	g.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(g)
	return g

func set_lights(on: bool) -> void:
	for l in _lights:
		l.visible = on
		l.light_energy = 30.0

func place(t: Transform3D) -> void:
	home = t
	reset()

func reset() -> void:
	global_transform = home
	linear_velocity = Vector3.ZERO
	angular_velocity = Vector3.ZERO
	spin = [0.0, 0.0, 0.0, 0.0]
	gear = 1
	reset_physics_interpolation()

## A pad that shakes with the tyres, hard knocks and gear changes.
func _rumble(dt: float) -> void:
	_buzz -= dt
	if _buzz > 0.0:
		return
	_buzz = 0.05
	var hit := clampf(absf(push.y) / 14.0 - 0.25, 0.0, 0.7)
	hit = maxf(hit, knock)
	var weak := clampf(slide * 0.55 + (0.25 if _shift > 0.0 else 0.0), 0.0, 0.8)
	for pad in Input.get_connected_joypads():
		if weak + hit > 0.05: Input.start_joy_vibration(pad, weak, hit, 0.09)

func _read(dt: float) -> void:
	if not driven:
		return
	var key_steer := Input.get_axis("steer_left", "steer_right")
	# Full stick asks for just enough lock to use all the grip there is at this speed, and the stick is gentle near its middle.
	var v := maxf(absf(speed), 1.0)
	var lock := minf(1.0, (32.0 / (v * v) + 0.115) / steer_max)
	var want := signf(key_steer) * pow(absf(key_steer), 1.5) * lock
	# If the tail steps out, the wheels follow the way the car is really going, as a driver's hands would.
	if speed > 6.0:
		var off := atan2(linear_velocity.dot(global_basis.x), speed)
		want += signf(off) * maxf(0.0, absf(off) - 0.05) * 0.75 / steer_max
	want = clampf(want, -1.0, 1.0)
	steer = move_toward(steer, want, dt * (3.2 if absf(want) > absf(steer) else 5.0))
	throttle = Input.get_action_strength("accelerate")
	brake = Input.get_action_strength("brake")
	handbrake = Input.is_action_pressed("handbrake")

func _physics_process(dt: float) -> void:
	_read(dt)
	var fwd := -global_basis.z
	speed = linear_velocity.dot(fwd)
	# Holding the brake at a standstill selects reverse, and the accelerator goes back to first.
	var go := throttle
	var stop := brake
	if gear < 0:
		go = brake
		stop = throttle
	if absf(speed) < 0.8 and stop > 0.3 and go < 0.1:
		_back += dt
		if _back > 0.18:
			gear = 1 if gear < 0 else -1
			_back = 0.0
	else:
		_back = 0.0
	var ratio := (gears[gear - 1] if gear > 0 else -3.42) * final_drive
	var road := absf(speed) / R * absf(ratio) * 9.549      # revs with no wheelspin
	var drive_spin: float = (spin[2] + spin[3]) * 0.5
	revs = clampf(absf(drive_spin * ratio) * 9.549, 900.0 + go * 1700.0 * float(absf(speed) < 6.0), top_revs + 100.0)
	_shift = maxf(0.0, _shift - dt)
	if gear > 0 and _shift <= 0.0:
		if road > top_revs * (0.45 + 0.52 * go) and gear < gears.size():
			gear += 1
			_shift = 0.09
		elif gear > 1 and absf(speed) / R * gears[gear - 2] * final_drive * 9.549 < top_revs * (0.33 + 0.45 * go):
			gear -= 1
			_shift = 0.09
	var torque := 0.0
	if _shift <= 0.03 and revs < top_revs:
		var x := revs / top_revs
		var curve := clampf(0.55 + 1.15 * x - 0.72 * x * x, 0.0, 1.0)
		torque = minf(engine_power / maxf(revs / 9.549, 80.0), 465.0) * curve / 0.98 * go * ratio
		if gear > 0:      # traction control
			torque *= clampf(1.0 - (absf(drive_spin) * R - absf(speed) - 0.5 - 0.10 * absf(speed)) * 0.9, 0.10, 1.0)
	var space := get_world_3d().direct_space_state
	var hits := []
	for i in 4:
		var top: Vector3 = to_global(AXLES[i] + Vector3(0, 0.35, 0))
		var q := PhysicsRayQueryParameters3D.create(top, top - global_basis.y * (0.35 + R + REST), 1, [get_rid()])
		var h := space.intersect_ray(q)
		hits.append(h)
		squash[i] = clampf(0.35 + R + REST - top.distance_to(h.position), 0.0, 0.42) if h else 0.0
	slide = 0.0
	for i in 4:
		var front := i < 2
		var mate := i ^ 1
		var h: Dictionary = hits[i]
		var f := Vector3.ZERO
		var angle := -steer * steer_max if front else 0.0
		var pull := 0.0
		skid[i] = 0.0
		var hub_torque := 0.0 if front else torque * 0.5
		var hold := stop * brake_force * R * (0.31 if front else 0.19)
		if go < 0.05 and absf(speed) < 0.4:      # holds itself on a hill
			hold = maxf(hold, 2500.0)
		if handbrake and not front:
			hold += 5200.0
			hub_torque = 0.0
		if h:
			var at: Vector3 = h.position - global_position
			var v := linear_velocity + angular_velocity.cross(at - global_basis * center_of_mass)
			var n: Vector3 = h.normal
			var up_speed := v.dot(n)
			var load: float = maxf(0.0, spring * squash[i] - damper * up_speed + roll_bar * (squash[i] - squash[mate]) + (120000.0 * maxf(0.0, squash[i] - 0.24)))
			load_now[i] = load
			var side := (global_basis * Basis(Vector3.UP, angle)).x
			var x := n.cross(side).normalized() * 1.0
			x = x if x.dot(fwd) > 0 else -x
			side = x.cross(n).normalized()
			var vx := v.dot(x)
			var vy := v.dot(side)
			var share := mass * 0.25
			var mu := grip * (1.0 - 0.32 * wet) * (1.0 if front else 1.07) * clampf(1.12 - load / 60000.0, 0.8, 1.1)
			# Tyre: slip along and across share one budget of grip. The wheel and the road settle
			# together inside each step, so neither power nor brakes are lost to the step size.
			var free: float = spin[i] + hub_torque / WHEEL_INERTIA * dt
			if absf(vx) > 3.0 and stop > 0.0 and not (handbrake and not front):      # anti-lock brakes
				hold *= clampf(1.0 - (absf(vx) - absf(spin[i]) * R - 0.09 * absf(vx)) / (0.06 * absf(vx)), 0.15, 1.0)
			free = move_toward(free, 0.0, hold / WHEEL_INERTIA * dt)
			var locked: bool = free == 0.0 and hold > 0.0
			var base := maxf(absf(vx), 3.0)
			var sy := -vy / base / 0.13
			var eff := share if locked else 1.0 / (1.0 / share + R * R / WHEEL_INERTIA)
			var slip: float = free * R - vx
			var lo := 0.0
			var hi := 1.0
			var want := Vector2.ZERO
			var k := 0.0
			for step in 10:
				var part := (lo + hi) * 0.5
				var s := Vector2(slip * part / base / 0.11, sy)
				k = s.length()
				want = s / maxf(k, 0.0001) * mu * load * (sin(1.45 * atan(1.55 * k)) / 0.985 if k < 60.0 else 0.86)
				if part * absf(slip) + absf(want.x) * dt / eff > absf(slip): hi = part
				else: lo = part
			want.y = clampf(want.y, -absf(vy) * share / dt * 0.7, absf(vy) * share / dt * 0.7)
			pull = want.x
			f = n * load + x * want.x + side * want.y
			apply_force(f, at)
			if absf(vx) + absf(vy) > 4.0:
				skid[i] = clampf((k - 1.3) * 0.7, 0.0, 1.0)
				slide = maxf(slide, skid[i])
		else:
			load_now[i] = 0.0
		spin[i] += (hub_torque - pull * R) / WHEEL_INERTIA * dt
		var most := hold / WHEEL_INERTIA * dt
		spin[i] = move_toward(spin[i], 0.0, most + absf(spin[i]) * 0.02 * dt)
		if h and throttle < 0.02 and brake < 0.02 and absf(speed) < 0.4:
			spin[i] = 0.0
		turn[i] = fmod(turn[i] + spin[i] * dt, TAU)
		wheels[i].position.y = lerpf(wheels[i].position.y, AXLES[i].y + (-0.008 if front else 0.007) - REST + squash[i], 0.6)
		wheels[i].basis = Basis(Vector3.UP, angle) * Basis(Vector3.RIGHT, -turn[i])
	var v2 := linear_velocity.length()
	if throttle < 0.05 and brake < 0.05 and absf(speed) < 0.4 and slide < 1.0 and load_now.min() > 0.0:      # parked: no creeping down hills
		apply_central_force(-linear_velocity * mass * 25.0)
	apply_central_force(-linear_velocity * v2 * drag - global_basis.y * v2 * v2 * downforce)
	var a := global_basis.inverse() * (linear_velocity - _was) / dt
	_was = linear_velocity
	push = push.lerp(a.limit_length(25.0), 1.0 - exp(-dt * 6.0))
	knock = maxf(0.0, knock - dt * 5.0)
	helm.rotation.z = -steer * 2.6
	for i in 2:
		_smoke[i].emitting = skid[i + 2] > 0.35 and wet < 0.5
	if driven:
		_rumble(dt)
	_tail.emission_energy_multiplier = 5.0 if stop > 0.05 else (1.1 if _lights[0].visible else 0.35)
	if global_position.y < -1.5:
		reset()
