extends Node3D
## Runs the game: controls, cameras, light and weather, menu and read-outs.

const START := Vector3(-332, 0, 100)
const PLACES := {
	"Under the Tyne Bridge": [Vector3(-316.5, 6, 115.14), Vector3(-311.11, 6, 113.36)],
	"Grey's Monument": [Vector3(-667.6, 35, -282.3), Vector3(-674.6, 35, -299.3)],
	"Haymarket": [Vector3(-796.8, 48, -947.5), Vector3(-799.9, 48, -940.3)],
	"Central Station": [Vector3(-930.2, 35, 24.2), Vector3(-938, 35, 26)],
	"Inside the station": [Vector3(-1002, 36.5, 88), Vector3(-1030, 36.5, 86)],
	"St Mary's Cathedral": [Vector3(-1076.8, 37.3, 65.4), Vector3(-1068.6, 37.2, 61.7)],
	"Law Courts": [Vector3(-167.79, 6, 37.98), Vector3(-162.76, 6, 34.69)],
	"Millennium Bridge": [Vector3(56, 6, -70.5), Vector3(66, 6, -78)],
	"Malmaison": [Vector3(146, 7, -133), Vector3(108, 7, -115)],
	"St Ann's Quay": [Vector3(330, 7, -187.5), Vector3(300, 7, -183)],
}
## sun colour, energy, height, bearing; sky top, horizon; cloud; how dark; fog; wet
const MOODS := {
	"Afternoon": {sun = Color(1.0, 0.95, 0.87), power = 1.9, up = 38.0, round = 215.0, top = Color(0.13, 0.30, 0.62), low = Color(0.60, 0.73, 0.87), cover = 0.42, lit = Color(1.45, 1.42, 1.38), dark = Color(0.66, 0.73, 0.83), sky = 1.0, amb = 0.8, night = 0.0, fog = 0.0005, wet = 0.0, expo = 1.12},
	"Golden hour": {sun = Color(1.0, 0.74, 0.48), power = 2.1, up = 13.0, round = 243.0, top = Color(0.15, 0.27, 0.52), low = Color(0.74, 0.68, 0.64), cover = 0.38, lit = Color(1.45, 1.14, 0.95), dark = Color(0.50, 0.50, 0.62), sky = 0.9, amb = 0.9, night = 0.25, fog = 0.0007, wet = 0.0, expo = 1.15},
	"Rain": {sun = Color(0.82, 0.88, 0.95), power = 0.3, up = 48.0, round = 200.0, top = Color(0.42, 0.47, 0.53), low = Color(0.62, 0.66, 0.70), cover = 1.0, lit = Color(0.80, 0.84, 0.88), dark = Color(0.42, 0.46, 0.51), sky = 0.85, amb = 1.0, night = 0.3, fog = 0.0025, wet = 1.0, expo = 1.45},
	"Night": {sun = Color(0.55, 0.66, 0.95), power = 0.09, up = 40.0, round = 160.0, top = Color(0.018, 0.030, 0.105), low = Color(0.085, 0.10, 0.21), cover = 0.4, lit = Color(0.13, 0.125, 0.15), dark = Color(0.04, 0.046, 0.07), sky = 1.0, amb = 2.1, night = 1.0, fog = 0.0010, wet = 0.0, expo = 2.15},
	"Night rain": {sun = Color(0.55, 0.66, 0.95), power = 0.05, up = 40.0, round = 160.0, top = Color(0.05, 0.056, 0.08), low = Color(0.15, 0.14, 0.15), cover = 1.0, lit = Color(0.15, 0.14, 0.15), dark = Color(0.06, 0.064, 0.08), sky = 1.0, amb = 2.1, night = 1.0, fog = 0.0022, wet = 1.0, expo = 2.15},
}
const VIEWS := ["Chase", "Cockpit", "Bonnet", "Low", "Free"]

var car: Car
var cam: Camera3D
var env: Environment
var sun: DirectionalLight3D
var sky_mat: ShaderMaterial
var rain: GPUParticles3D
var mood := "Afternoon"
var quality := 1
var auto := true          # finds the best picture this computer can keep smooth
var share := 1.0          # of the resolution, lowered by the automatic setting
var parts := []           # [thing drawn, how far off it is drawn, whether it casts a shadow]
var fps_label: Label
var _spent := 0.0
var _frames := 0
var _calm := 0
var _settling := 6.0      # seconds after arriving somewhere when the speed is not a fair guide
var view := 0
var lamps: Array[Light3D] = []
var look := Vector2.ZERO
var free_at := Vector3.ZERO
var free_turn := Vector2.ZERO
var menu: Control
var speed_label: Label
var gear_label: Label
var hint: Label
var hint_time := 9.0
var trail := Vector3.ZERO
var clock := 0.0
var testing := false
var traffic: Node3D
var people: Node3D

func _ready() -> void:
	_keys()
	_light()
	_lamps()
	_solid()
	_hide_behind()
	_ranges()
	car = Car.new()
	car.name = "Car"
	add_child(car)
	cam = Camera3D.new()
	cam.far = 2600.0
	cam.near = 0.08
	cam.physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
	add_child(cam)
	cam.make_current()
	_screen()
	var s := AudioStreamPlayer.new()
	s.set_script(load("res://scripts/engine_sound.gd"))
	s.car = car
	add_child(s)
	traffic = Node3D.new()
	var tr := traffic
	tr.set_script(load("res://scripts/traffic.gd"))
	tr.game = self
	add_child(tr)
	people = Node3D.new()
	people.set_script(load("res://scripts/people.gd"))
	people.game = self
	add_child(people)
	go_to("Under the Tyne Bridge")
	_remember()
	set_mood(mood)
	set_quality(quality)
	var args := OS.get_cmdline_user_args()
	if args.size() > 0:
		testing = true
		auto = false
		share = 1.0
		var t := Node.new()
		t.set_script(load("res://tests/%s.gd" % args[0]))
		t.game = self
		add_child(t)

func ground(p: Vector3) -> Vector3:
	var q := PhysicsRayQueryParameters3D.create(Vector3(p.x, p.y + 12.0, p.z), Vector3(p.x, -5, p.z), 2)
	var h := get_world_3d().direct_space_state.intersect_ray(q)
	return h.position if h else p

func go_to(place: String) -> void:
	_settling = maxf(_settling, 3.0)
	await get_tree().physics_frame
	var a := ground(PLACES[place][0])
	var b: Vector3 = PLACES[place][1]
	var d := Vector3(b.x - a.x, 0, b.z - a.z).normalized()
	car.place(Transform3D(Basis.looking_at(d), a + Vector3(0, 0.12, 0)))
	if is_instance_valid(traffic) and not traffic.is_queued_for_deletion():
		traffic.clear(a)
	trail = -d
	cam.global_position = a - d * 6 + Vector3(0, 2, 0)

func _keys() -> void:
	var k := {
		accelerate = [KEY_W, KEY_UP], brake = [KEY_S, KEY_DOWN], steer_left = [KEY_A, KEY_LEFT], steer_right = [KEY_D, KEY_RIGHT],
		handbrake = [KEY_SPACE], camera = [KEY_C], reset = [KEY_R], menu = [KEY_ESCAPE], mood = [KEY_L],
		look_left = [], look_right = [], look_up = [], look_down = [],
	}
	for a in k:
		if not InputMap.has_action(a):
			InputMap.add_action(a, 0.08)
		for c in k[a]:
			var e := InputEventKey.new()
			e.physical_keycode = c
			InputMap.action_add_event(a, e)
	for p in [["accelerate", JOY_AXIS_TRIGGER_RIGHT, 1], ["brake", JOY_AXIS_TRIGGER_LEFT, 1], ["steer_left", JOY_AXIS_LEFT_X, -1], ["steer_right", JOY_AXIS_LEFT_X, 1], ["look_left", JOY_AXIS_RIGHT_X, -1], ["look_right", JOY_AXIS_RIGHT_X, 1], ["look_up", JOY_AXIS_RIGHT_Y, -1], ["look_down", JOY_AXIS_RIGHT_Y, 1]]:
		var e := InputEventJoypadMotion.new()
		e.device = -1
		e.axis = p[1]
		e.axis_value = p[2]
		InputMap.action_add_event(p[0], e)
	for p in [["handbrake", JOY_BUTTON_B], ["camera", JOY_BUTTON_Y], ["reset", JOY_BUTTON_DPAD_DOWN], ["menu", JOY_BUTTON_START], ["mood", JOY_BUTTON_DPAD_RIGHT]]:
		var e := InputEventJoypadButton.new()
		e.device = -1
		e.button_index = p[1]
		InputMap.action_add_event(p[0], e)

func _light() -> void:
	sun = DirectionalLight3D.new()
	sun.shadow_enabled = true
	sun.light_angular_distance = 0.5
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
	sun.directional_shadow_max_distance = 380.0
	sun.directional_shadow_split_1 = 0.06
	sun.directional_shadow_split_2 = 0.18
	sun.directional_shadow_split_3 = 0.45
	sun.directional_shadow_blend_splits = true
	sun.shadow_bias = 0.04
	sun.shadow_normal_bias = 1.4
	add_child(sun)
	env = Environment.new()
	env.background_mode = Environment.BG_SKY
	env.sky = Sky.new()
	env.sky.radiance_size = Sky.RADIANCE_SIZE_256
	env.sky.process_mode = Sky.PROCESS_MODE_INCREMENTAL
	sky_mat = ShaderMaterial.new()
	sky_mat.shader = load("res://shaders/sky.gdshader")
	sky_mat.set_shader_parameter("macro", load("res://assets/tex/macro.png"))
	env.sky.sky_material = sky_mat
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_AGX
	env.tonemap_agx_white = 7.0
	env.tonemap_agx_contrast = 1.4
	env.ssao_radius = 1.6
	env.ssao_intensity = 2.2
	env.ssr_max_steps = 72
	env.ssr_fade_out = 1.2
	env.ssr_depth_tolerance = 0.6
	env.glow_enabled = true
	env.glow_intensity = 0.55
	env.glow_bloom = 0.04
	env.glow_hdr_threshold = 1.15
	env.fog_enabled = true
	env.fog_sky_affect = 0.15
	env.fog_aerial_perspective = 0.75
	env.sdfgi_use_occlusion = true
	env.sdfgi_cascades = 5
	env.sdfgi_min_cell_size = 0.4
	env.sdfgi_energy = 1.0
	env.adjustment_enabled = true
	env.adjustment_contrast = 1.06
	env.adjustment_saturation = 1.12
	var w := WorldEnvironment.new()
	w.environment = env
	add_child(w)
	rain = GPUParticles3D.new()
	rain.amount = 5000
	rain.lifetime = 0.9
	rain.preprocess = 0.9
	rain.visibility_aabb = AABB(Vector3(-30, -20, -30), Vector3(60, 40, 60))
	var m := ParticleProcessMaterial.new()
	m.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
	m.emission_box_extents = Vector3(22, 1, 22)
	m.direction = Vector3(0.08, -1, 0.03)
	m.spread = 1.5
	m.initial_velocity_min = 17.0
	m.initial_velocity_max = 21.0
	rain.process_material = m
	var q := QuadMesh.new()
	q.size = Vector2(0.010, 0.55)
	var rm := StandardMaterial3D.new()
	rm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	rm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	rm.albedo_color = Color(0.75, 0.80, 0.88, 0.16)
	rm.billboard_mode = BaseMaterial3D.BILLBOARD_FIXED_Y
	q.material = rm
	rain.draw_pass_1 = q
	rain.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(rain)

func _lamps() -> void:
	# Lamp positions come from the city builder. Only the lamps near you cost anything.
	if not FileAccess.file_exists("res://assets/lamps.json"):
		return
	for l in JSON.parse_string(FileAccess.get_file_as_string("res://assets/lamps.json")):
		var s: Light3D
		if l.kind == "spot":
			s = SpotLight3D.new()
			s.spot_range = l.range
			s.spot_angle = l.get("angle", 68.0)
			s.spot_angle_attenuation = 0.8
			s.spot_attenuation = 1.0
			var to: Array = l.get("to", [0, -1, 0])
			var d := Vector3(to[0], to[1], to[2]).normalized()
			s.basis = Basis.looking_at(d, Vector3.FORWARD if absf(d.y) > 0.95 else Vector3.UP)
		else:
			s = OmniLight3D.new()
			s.omni_range = l.range
			s.omni_attenuation = 1.2
		s.position = Vector3(l.at[0], l.at[1], l.at[2])
		s.light_color = Color(l.colour)
		s.light_energy = l.energy
		s.distance_fade_enabled = true
		s.distance_fade_begin = l.get("seen", 170.0)
		s.distance_fade_length = 40.0
		s.shadow_enabled = false
		s.light_volumetric_fog_energy = 0.3
		s.light_bake_mode = Light3D.BAKE_DISABLED
		add_child(s)
		lamps.append(s)

func _solid() -> void:
	# Things the car can touch. Layer 1 is everything solid, layer 2 the ground only.
	for n in ["ground", "ground_centre", "ground_station", "solid_buildings", "solid_street", "solid_centre", "solid_places", "solid_roads"]:
		var path := "res://assets/models/%s.glb" % n
		if not ResourceLoader.exists(path):
			continue
		var s: Node3D = load(path).instantiate()
		var b := StaticBody3D.new()
		b.name = "Solid_" + n
		b.collision_layer = 3 if n.begins_with("ground") else 1
		for m in s.find_children("*", "MeshInstance3D", true, false):
			var c := CollisionShape3D.new()
			c.shape = m.mesh.create_trimesh_shape()
			c.shape.backface_collision = true
			b.add_child(c)
		s.free()
		add_child(b)

func set_mood(m: String) -> void:
	mood = m
	var o: Dictionary = MOODS[m]
	sun.light_color = o.sun
	sun.light_energy = o.power
	sun.rotation = Vector3(-deg_to_rad(o.up), deg_to_rad(180.0 - o.round), 0)
	sun.shadow_opacity = 1.0 if o.cover < 0.9 else 0.6
	for p in [["top", o.top], ["horizon", o.low], ["cloud_lit", o.lit], ["cloud_dark", o.dark], ["cover", o.cover], ["power", o.sky], ["stars", o.night * (1.0 - o.wet)], ["low", o.low * 0.45]]:
		sky_mat.set_shader_parameter(p[0], p[1])
	env.ambient_light_energy = o.amb
	env.ambient_light_color = Color(0.150, 0.135, 0.140)      # the glow a city gives its own night sky
	env.ambient_light_sky_contribution = 1.0 - 0.6 * maxf(0.0, o.night - 0.3) / 0.7
	env.fog_density = o.fog
	env.fog_light_color = o.low
	env.fog_light_energy = 0.9 if o.night < 0.9 else 1.0
	env.fog_sun_scatter = 0.15 if o.cover < 0.9 else 0.0
	env.tonemap_exposure = o.expo
	env.volumetric_fog_enabled = o.night > 0.9 and quality > 2
	env.ssr_enabled = quality >= 3 or (quality == 2 and o.wet > 0.5)
	env.volumetric_fog_density = 0.006 if o.wet < 0.5 else 0.013
	env.volumetric_fog_albedo = Color(0.8, 0.85, 0.9)
	RenderingServer.global_shader_parameter_set("night", o.night)
	RenderingServer.global_shader_parameter_set("wetness", o.wet)
	RenderingServer.global_shader_parameter_set("indoor", lerpf(0.42, 0.015, o.night))
	rain.emitting = o.wet > 0.5
	rain.visible = o.wet > 0.5
	for l in lamps:
		l.visible = o.night > 0.2
		l.light_energy = l.get_meta("e", l.light_energy)
		l.set_meta("e", l.light_energy)
		l.light_energy *= lerpf(0.35, 2.2, clampf((o.night - 0.3) / 0.7, 0.0, 1.0))
	for n in ["lamp", "fairy", "sign_white", "sign_warm", "sign_red", "sign_aqua"]:
		var sm: StandardMaterial3D = load("res://materials/%s.tres" % n)
		sm.emission_energy_multiplier = lerpf(0.9, 6.0 if n == "lamp" else 3.0, o.night)
	car.set_lights(o.night > 0.2)
	car.wet = o.wet

## Buildings hide whatever stands behind them, so it need not be drawn at all.
func _hide_behind() -> void:
	var v := PackedVector3Array()
	var ix := PackedInt32Array()
	for n in ["solid_buildings", "solid_centre"]:
		var s: Node3D = load("res://assets/models/%s.glb" % n).instantiate()
		for m in s.find_children("*", "MeshInstance3D", true, false):
			var f: PackedVector3Array = m.mesh.get_faces()
			for i in range(0, f.size(), 3):
				var a := f[i]
				var b := f[i + 1]
				var c := f[i + 2]
				var out := (b - a).cross(c - a).normalized()
				if absf(out.y) > 0.3: continue      # walls only
				var top := maxf(a.y, maxf(b.y, c.y))
				if top - minf(a.y, minf(b.y, c.y)) < 5.0: continue
				for p: Vector3 in [a, b, c]:      # kept a little inside the real walls and below their tops
					ix.append(v.size())
					v.append(Vector3(p.x, p.y - (2.0 if top - p.y < 0.5 else 0.0), p.z))
		s.free()
	var o := OccluderInstance3D.new()
	o.occluder = ArrayOccluder3D.new()
	o.occluder.set_arrays(v, ix)
	add_child(o)

## How far off each kind of thing is worth drawing, and whether its shadow would ever be noticed.
func _ranges() -> void:
	var city: Node = get_node("Quayside") if has_node("Quayside") else null
	if city == null: return
	for top in city.get_children():
		var flat: bool = top.name.begins_with("ground") or top.name.begins_with("roads") or top.name == "skyline"
		for m: GeometryInstance3D in top.find_children("*", "GeometryInstance3D", true, false):
			if flat or top.name == "Signs": m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			if top.name == "Signs": m.visibility_range_end = 220.0
			if m.visibility_range_end == 0.0:      # small things on the ground vanish into the distance long before buildings do
				var most: float = {"roads": 480.0, "street": 420.0, "city_street": 420.0, "Trees": 700.0, "ground_centre": 1000.0, "ground": 1400.0}.get(String(top.name), 0.0)
				if most > 0.0: m.visibility_range_end = most
			if m.visibility_range_end > 0.0:
				parts.append([m, m.visibility_range_end])

func set_quality(q: int) -> void:
	quality = q
	env.sdfgi_enabled = q >= 3
	env.ssao_enabled = q >= 1
	env.ssil_enabled = false
	env.ssr_enabled = q >= 3 or (q == 2 and MOODS[mood].wet > 0.5)
	env.ssr_max_steps = 72 if q >= 3 else 32
	env.volumetric_fog_enabled = q >= 3 and MOODS[mood].night > 0.9
	env.glow_enabled = q >= 1
	RenderingServer.environment_set_ssao_quality([RenderingServer.ENV_SSAO_QUALITY_VERY_LOW, RenderingServer.ENV_SSAO_QUALITY_LOW, RenderingServer.ENV_SSAO_QUALITY_MEDIUM, RenderingServer.ENV_SSAO_QUALITY_MEDIUM][q], true, 0.5, 2, 50, 300)
	RenderingServer.directional_shadow_atlas_set_size([1024, 2048, 3072, 4096][q], true)
	RenderingServer.directional_soft_shadow_filter_set_quality([RenderingServer.SHADOW_QUALITY_HARD, RenderingServer.SHADOW_QUALITY_SOFT_LOW, RenderingServer.SHADOW_QUALITY_SOFT_LOW, RenderingServer.SHADOW_QUALITY_SOFT_MEDIUM][q])
	sun.light_angular_distance = 0.5 if q >= 3 else 0.0
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS if q >= 2 else DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
	sun.directional_shadow_split_1 = 0.06 if q >= 2 else 0.18
	sun.directional_shadow_blend_splits = q >= 3
	sun.directional_shadow_max_distance = [70.0, 120.0, 220.0, 420.0][q]
	var view := get_viewport()
	view.use_taa = q >= 3
	view.screen_space_aa = Viewport.SCREEN_SPACE_AA_FXAA if q < 3 else Viewport.SCREEN_SPACE_AA_DISABLED
	view.mesh_lod_threshold = [4.0, 2.0, 1.2, 1.0][q]
	view.positional_shadow_atlas_size = [1024, 2048, 2048, 4096][q]
	var far: float = [0.45, 0.65, 0.9, 1.0][q]
	for p in parts: p[0].visibility_range_end = p[1] * far
	for l in lamps:
		if not l.has_meta("far"): l.set_meta("far", l.distance_fade_begin)
		l.distance_fade_begin = l.get_meta("far") * far
		l.distance_fade_length = 40.0 * far
	if traffic: traffic.reach(far)
	if people: people.near = 130.0 * far
	_resolution()

## No picture is drawn finer than it needs to be: big screens are drawn smaller and scaled up.
func _resolution() -> void:
	var view := get_viewport()
	var size := Vector2(get_window().size)
	var budget: float = [0.92e6, 1.6e6, 2.4e6, 9e6][quality]
	var k := clampf(sqrt(budget / maxf(size.x * size.y, 1.0)), 0.3, 1.0) * share
	view.scaling_3d_mode = Viewport.SCALING_3D_MODE_FSR if k < 0.99 and quality > 0 else Viewport.SCALING_3D_MODE_BILINEAR
	view.scaling_3d_scale = k

## Every two seconds, see how smooth it is, and trade picture for speed or back again.
func _steady(dt: float) -> void:
	if not get_window().has_focus() and not testing and DisplayServer.get_name() != "headless" and not OS.has_environment("UNFOCUSED"):
		_settling = 2.0
	if _settling > 0.0:
		_settling -= minf(dt, 0.5)
		_spent = 0.0
		_frames = 0
		return
	_spent += dt
	_frames += 1
	if _spent < 2.0: return
	var fps := _frames / _spent
	_spent = 0.0
	_frames = 0
	if fps_label.visible: fps_label.text = "%d fps   %s%s   %d%%" % [int(round(fps)), ["Low", "Medium", "High", "Very high"][quality], " (auto)" if auto else "", int(round(get_viewport().scaling_3d_scale * 100.0))]
	if not auto or testing or menu.visible: return
	if fps < 50.0:
		_calm = 0
		if share > 0.75 and fps > 32.0: share = maxf(0.7, share - 0.12)
		elif quality > 0:
			share = 1.0
			set_quality(quality - 1)
			_keep()
			return
		elif share > 0.55: share = maxf(0.5, share - 0.15)
		else: return
		_resolution()
	elif fps > 57.0 and share < 1.0:
		_calm += 1
		if _calm >= 5:      # ten good seconds before asking for more
			_calm = -10
			share = minf(1.0, share + 0.08)
			_resolution()

func _choose(q: int) -> void:
	_settling = 2.0
	auto = q < 0
	share = 1.0
	set_quality(1 if auto else q)
	_keep()

func _keep() -> void:
	var f := ConfigFile.new()
	f.set_value("picture", "quality", quality)
	f.set_value("picture", "auto", auto)
	f.save("user://settings.cfg")

func _remember() -> void:
	var f := ConfigFile.new()
	if OS.get_cmdline_user_args().is_empty() and f.load("user://settings.cfg") == OK:
		quality = clampi(int(f.get_value("picture", "quality", 1)), 0, 3)
		auto = bool(f.get_value("picture", "auto", true))

func _screen() -> void:
	var ui := CanvasLayer.new()
	add_child(ui)
	var box := Control.new()
	box.set_anchors_preset(Control.PRESET_FULL_RECT)
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ui.add_child(box)
	speed_label = _text(box, "0", 84, Control.PRESET_BOTTOM_RIGHT, Rect2(-300, -150, 200, 100), HORIZONTAL_ALIGNMENT_RIGHT)
	_text(box, "mph", 24, Control.PRESET_BOTTOM_RIGHT, Rect2(-92, -84, 80, 40), HORIZONTAL_ALIGNMENT_LEFT)
	gear_label = _text(box, "1", 40, Control.PRESET_BOTTOM_RIGHT, Rect2(-92, -136, 60, 50), HORIZONTAL_ALIGNMENT_LEFT)
	hint = _text(box, "Esc or Start: menu     C or Y: camera     L or D-pad right: time and weather", 22, Control.PRESET_CENTER_BOTTOM, Rect2(-560, -66, 1120, 40), HORIZONTAL_ALIGNMENT_CENTER)
	fps_label = _text(box, "", 22, Control.PRESET_TOP_LEFT, Rect2(24, 16, 500, 40), HORIZONTAL_ALIGNMENT_LEFT)
	fps_label.visible = false
	menu = PanelContainer.new()
	menu.set_anchors_preset(Control.PRESET_CENTER_LEFT)
	menu.offset_left = 80
	menu.offset_top = -330
	menu.offset_right = 560
	var st := StyleBoxFlat.new()
	st.bg_color = Color(0.05, 0.07, 0.09, 0.88)
	st.set_corner_radius_all(10)
	st.set_content_margin_all(28)
	menu.add_theme_stylebox_override("panel", st)
	box.add_child(menu)
	var col := VBoxContainer.new()
	col.add_theme_constant_override("separation", 8)
	menu.add_child(col)
	var t := Label.new()
	t.text = "Quayside Drive"
	t.add_theme_font_size_override("font_size", 40)
	col.add_child(t)
	_button(col, "Drive", _close)
	_heading(col, "Go to")
	var where := GridContainer.new()
	where.columns = 2
	where.add_theme_constant_override("h_separation", 18)
	where.add_theme_constant_override("v_separation", 8)
	col.add_child(where)
	for p in PLACES:
		_button(where, p, func(): go_to(p); _close())
	_heading(col, "Time and weather")
	var row := HFlowContainer.new()
	col.add_child(row)
	for m in MOODS:
		_button(row, m, func(): set_mood(m))
	_heading(col, "Picture quality")
	var row2 := HBoxContainer.new()
	col.add_child(row2)
	for i in 5:
		_button(row2, ["Auto", "Low", "Medium", "High", "Very high"][i], func(): _choose(i - 1))
	_button(col, "Quit", func(): get_tree().quit())
	menu.visible = false

func _heading(p: Node, s: String) -> void:
	var l := Label.new()
	l.text = s
	l.modulate = Color(0.65, 0.75, 0.82)
	l.add_theme_font_size_override("font_size", 18)
	p.add_child(l)

func _button(p: Node, s: String, f: Callable) -> void:
	var b := Button.new()
	b.text = s
	b.alignment = HORIZONTAL_ALIGNMENT_LEFT
	b.add_theme_font_size_override("font_size", 22)
	b.pressed.connect(f)
	p.add_child(b)

func _text(p: Node, s: String, size: int, anchor: int, r: Rect2, align: int) -> Label:
	var l := Label.new()
	l.text = s
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.6))
	l.add_theme_constant_override("shadow_offset_y", 2)
	l.horizontal_alignment = align as HorizontalAlignment
	p.add_child(l)
	l.set_anchors_preset(anchor)
	l.offset_left = r.position.x
	l.offset_top = r.position.y
	l.offset_right = r.end.x
	l.offset_bottom = r.end.y
	return l

func _open() -> void:
	menu.visible = true
	car.driven = false
	car.throttle = 0.0
	car.brake = 1.0 if car.gear > 0 and car.speed > 1.0 else 0.0
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	(menu.get_child(0).get_child(1) as Button).grab_focus()

func _close() -> void:
	menu.visible = false
	car.driven = true

func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventKey and e.pressed and not e.echo and e.physical_keycode == KEY_F:
		fps_label.visible = not fps_label.visible
		fps_label.text = "..."
	if e.is_action_pressed("menu"):
		if menu.visible: _close()
		else: _open()
	elif menu.visible:
		return
	elif e.is_action_pressed("camera"):
		view = (view + 1) % VIEWS.size()
		if VIEWS[view] == "Free":
			free_at = cam.global_position
			free_turn = Vector2(cam.rotation.y, cam.rotation.x)
		car.driven = VIEWS[view] != "Free"
		car.throttle = 0.0
		car.steer = 0.0
	elif e.is_action_pressed("reset"):
		car.home = Transform3D(Basis(Vector3.UP, car.global_rotation.y), car.global_position + Vector3(0, 0.5, 0))
		if car.global_position.y < 2.0: go_to("Under the Tyne Bridge")
		else: car.reset()
	elif e.is_action_pressed("mood"):
		var k := MOODS.keys()
		set_mood(k[(k.find(mood) + 1) % k.size()])
	elif e is InputEventMouseMotion and (Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT) or VIEWS[view] == "Free" and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED):
		free_turn -= e.relative * 0.003

func _process(dt: float) -> void:
	if car == null:
		return
	_steady(dt)
	speed_label.text = str(int(round(absf(car.speed) * 2.237)))
	gear_label.text = "R" if car.gear < 0 else str(car.gear)
	hint_time -= dt
	hint.modulate.a = clampf(hint_time, 0.0, 1.0)
	rain.global_position = cam.global_position + Vector3(0, 9, 0)
	if testing:
		return
	_camera(dt)

func _camera(dt: float) -> void:
	var t := car.get_global_transform_interpolated()
	var fwd := -t.basis.z
	var stick := Vector2(Input.get_axis("look_left", "look_right"), Input.get_axis("look_up", "look_down"))
	car.dial.visible = VIEWS[view] == "Cockpit"
	look = look.lerp(stick, 1.0 - exp(-dt * 9.0))
	match VIEWS[view]:
		"Chase":
			# Trails the way the car is moving, so slides look like slides.
			var v := car.linear_velocity
			var aim := fwd
			if v.length() > 4.0 and car.speed > 0.0:
				aim = (fwd + v.normalized() * 0.9).normalized()
			trail = trail.lerp(Vector3(-aim.x, 0, -aim.z), 1.0 - exp(-dt * 5.0)).normalized()
			var d := trail.rotated(Vector3.UP, -look.x * 2.8)
			var focus := t.origin + Vector3(0, 1.05, 0)
			var want := focus + d * (5.3 + minf(absf(car.speed) * 0.018, 1.2)) + Vector3(0, 0.75 + look.y * 1.2, 0)
			var q := PhysicsRayQueryParameters3D.create(focus, want, 1, [car.get_rid()])
			var h := get_world_3d().direct_space_state.intersect_ray(q)
			if h:
				want = h.position + h.normal * 0.25
			# Falls back under power, closes up under braking, and trembles a little when flat out.
			var fast := clampf((absf(car.speed) - 25.0) / 50.0, 0.0, 1.0)
			clock += dt
			want += d * clampf(-car.push.z * 0.035, -0.35, 0.45) + Vector3(sin(clock * 31.0), sin(clock * 37.0 + 1.0), 0) * 0.012 * fast
			cam.global_position = want
			cam.look_at(focus + Vector3(0, 0.25, 0))
			cam.rotate_object_local(Vector3.BACK, clampf(car.push.x * 0.0016, -0.025, 0.025))
			cam.fov = 56.0 + minf(absf(car.speed) * 0.34, 20.0)
		"Cockpit":
			var h := Vector3(0.36, 1.06, 0.10) - Vector3(car.push.x, car.push.y * 0.6, car.push.z).limit_length(14.0) * Vector3(0.004, 0.002, 0.005)
			cam.global_transform = t * Transform3D(Basis(Vector3.UP, -look.x * 2.4 - car.steer * 0.12) * Basis(Vector3.RIGHT, -look.y * 0.6 - 0.05), h)
			cam.fov = 70.0
			car.dial.text = "%d    %s" % [int(round(absf(car.speed) * 2.237)), "R" if car.gear < 0 else str(car.gear)]
		"Bonnet", "Low":
			var p := Vector3(0, 1.12, -0.55) if VIEWS[view] == "Bonnet" else Vector3(0, 0.52, -2.35)
			cam.global_transform = t * Transform3D(Basis(Vector3.UP, -look.x * 2.6) * Basis(Vector3.RIGHT, -look.y * 0.6 - 0.03), p)
			cam.fov = 68.0
		"Free":
			free_turn += Vector2(-look.x, -look.y) * dt * 2.0
			free_turn.y = clampf(free_turn.y, -1.4, 1.4)
			var b := Basis.from_euler(Vector3(free_turn.y, free_turn.x, 0))
			var m := Vector3(Input.get_axis("steer_left", "steer_right"), 0, Input.get_axis("accelerate", "brake"))
			free_at += b * m * dt * (30.0 if Input.is_key_pressed(KEY_SHIFT) else 12.0)
			cam.global_transform = Transform3D(b, free_at)
			cam.fov = 62.0
