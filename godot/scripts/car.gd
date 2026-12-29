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

func _read(dt: float) -> void:
	if not driven:
		return
	var key_steer := Input.get_axis("steer_left", "steer_right")
	# Less lock at speed, and the stick is gentle near its middle.
	var lock := 1.0 / (1.0 + absf(speed) * 0.045)
	var want := signf(key_steer) * pow(absf(key_steer), 1.6) * lock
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
	var drive_spin: float = (spin[2] + spin[3]) * 0.5
	revs = clampf(absf(drive_spin * ratio) * 9.549, 900.0 + go * 1700.0 * float(absf(speed) < 6.0), top_revs + 100.0)
	_shift = maxf(0.0, _shift - dt)
	if gear > 0 and _shift <= 0.0:
		if revs > top_revs * (0.62 + 0.36 * go) and gear < gears.size():
			gear += 1
			_shift = 0.09
		elif gear > 1 and absf(speed) / R * gears[gear - 2] * final_drive * 9.549 < top_revs * (0.42 + 0.38 * go):
			gear -= 1
			_shift = 0.09
	var torque := 0.0
	if _shift <= 0.03 and revs < top_revs:
		var x := revs / top_revs
		var curve := clampf(0.55 + 1.15 * x - 0.72 * x * x, 0.0, 1.0)
		torque = minf(engine_power / maxf(revs / 9.549, 80.0), 465.0) * curve / 0.98 * go * ratio
		if gear > 0:      # traction control
			torque *= clampf(1.0 - (absf(drive_spin) * R - absf(speed) - 1.6) * 0.45, 0.12, 1.0)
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
			# Tyre: slip along and across share one budget of grip.
			var base := maxf(absf(vx), 3.0)
			var sx: float = (spin[i] * R - vx) / base
			var sy := -vy / base
			var s := Vector2(sx / 0.11, sy / 0.13)
			var k := s.length()
			var g := mu * load * (sin(1.45 * atan(1.55 * k)) / 0.985 if k < 60.0 else 0.86)
			var want := s / maxf(k, 0.0001) * g
			# Never push harder than it takes to stop the slip within one step, so the car can stand still.
			var eff := 1.0 / (1.0 / share + R * R / WHEEL_INERTIA)
			want.x = clampf(want.x, -absf(spin[i] * R - vx) * eff / dt, absf(spin[i] * R - vx) * eff / dt)
			want.y = clampf(want.y, -absf(vy) * share / dt * 0.7, absf(vy) * share / dt * 0.7)
			pull = want.x
			f = n * load + x * want.x + side * want.y
			apply_force(f, at)
			if absf(vx) + absf(vy) > 4.0:
				slide = maxf(slide, clampf((k - 1.3) * 0.7, 0.0, 1.0))
		else:
			load_now[i] = 0.0
		spin[i] += (hub_torque - pull * R) / WHEEL_INERTIA * dt
		var most := hold / WHEEL_INERTIA * dt
		spin[i] = move_toward(spin[i], 0.0, most + absf(spin[i]) * 0.02 * dt)
		if h and throttle < 0.02 and brake < 0.02 and absf(speed) < 0.4:
			spin[i] = 0.0
		turn[i] = fmod(turn[i] + spin[i] * dt, TAU)
		wheels[i].position.y = lerpf(wheels[i].position.y, AXLES[i].y - REST + squash[i], 0.6)
		wheels[i].basis = Basis(Vector3.UP, angle) * Basis(Vector3.RIGHT, -turn[i])
	var v2 := linear_velocity.length()
	if throttle < 0.05 and brake < 0.05 and absf(speed) < 0.4 and slide < 1.0 and load_now.min() > 0.0:      # parked: no creeping down hills
		apply_central_force(-linear_velocity * mass * 25.0)
	apply_central_force(-linear_velocity * v2 * drag - global_basis.y * v2 * v2 * downforce)
	_tail.emission_energy_multiplier = 5.0 if stop > 0.05 else (1.1 if _lights[0].visible else 0.35)
	if global_position.y < -1.5:
		reset()
