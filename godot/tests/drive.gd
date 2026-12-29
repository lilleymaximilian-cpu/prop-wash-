extends Node
## Drives the car round the Quayside by itself and reports whether it stays on the road, accelerates, brakes and stops.
## godot --headless --fixed-fps 120 --path godot -- drive
## Set PART to one or more of: places, railings, walks, people, or a route number (0 upwards), to run them side by side. Without it, everything runs.
var game
func _ready() -> void:
	var bad := 0
	var part := OS.get_environment("PART").split(",", false)
	var car: Car = game.car
	car.driven = false
	for t in game.get_children():
		if t.get_script() and t.get_script().resource_path.ends_with("traffic.gd"): t.queue_free()      # an empty road
	for i in 5: await get_tree().physics_frame
	for place in game.PLACES if part.is_empty() or "places" in part else {}:
		await game.go_to(place)
		for i in 240: await get_tree().physics_frame
		var up := car.global_basis.y.y
		var hit: float = game.ground(car.global_position).y
		var ok: bool = up > 0.97 and absf(car.global_position.y - hit) < 0.35 and car.linear_velocity.length() < 0.1
		print("%-24s %s  height above road %.2f, speed %.2f" % [place, "ok" if ok else "BAD", car.global_position.y - hit, car.linear_velocity.length()])
		if not ok: bad += 1
	# 0 to 60 and back to rest, along the straight by the Law Courts.
	var lines: Array = JSON.parse_string(FileAccess.get_file_as_string("res://assets/routes.json"))
	for route in lines.size():
		if not part.is_empty() and not str(route) in part: continue
		var c := Curve3D.new()
		for p in lines[route]: c.add_point(Vector3(p[0], p[1], p[2]))
		var a := c.sample_baked(4.0)
		var b := c.sample_baked(9.0)
		car.place(Transform3D(Basis.looking_at((b - a) * Vector3(1, 0, 1)), a + Vector3(0, 0.15, 0)))
		var worst := 0.0
		var where := Vector3.ZERO
		var fastest := 0.0
		var air := 0
		var steps := 0
		var at := 0.0
		var still := 0
		while steps < 120 * 420:
			await get_tree().physics_frame
			steps += 1
			at = c.get_closest_offset(car.global_position)
			var line := c.sample_baked(at)
			var off := Vector2(line.x - car.global_position.x, line.z - car.global_position.z).length()
			if off > worst:
				worst = off
				where = car.global_position
			fastest = maxf(fastest, car.speed)
			if car.load_now.max() <= 0.0: air += 1
			if at > c.get_baked_length() - 25.0: break
			still = still + 1 if car.speed < 0.3 and steps > 600 else 0
			if still > 1200:
				print("   stuck against ", _touching(car))
				break
			var goal := c.sample_baked(at + 5.0 + car.speed * 0.45)
			var l := car.to_local(goal)
			car.steer = clampf(atan2(l.x, -l.z) * 2.2, -1.0, 1.0)
			var bend := 0.0
			for k in 4:
				var u := (c.sample_baked(at + k * 9 + 6.0) - c.sample_baked(at + k * 9)).normalized()
				var v := (c.sample_baked(at + k * 9 + 15.0) - c.sample_baked(at + k * 9 + 9)).normalized()
				bend = maxf(bend, u.angle_to(v))
			var want := clampf(5.5 / maxf(bend, 0.05), 5.0, 18.0)
			car.throttle = clampf((want - car.speed) * 0.25, 0.0, 0.7)
			car.brake = clampf((car.speed - want - 1.0) * 0.2, 0.0, 0.8)
		print("route %d: %.0f of %.0f m in %.0f s, furthest from lane %.1f m, top %.0f mph, airborne steps %d, widest at %s, ended at %s" % [route, at, c.get_baked_length(), steps / 120.0, worst, fastest * 2.237, air, where, car.global_position])
		if at < c.get_baked_length() - 26.0 or worst > 2.6: bad += 1
		car.throttle = 0.0
		car.brake = 1.0
		var from := car.speed
		var start := car.global_position
		while car.speed > 0.3 and car.gear > 0: await get_tree().physics_frame
		print("   stopped from %.0f mph in %.1f m" % [from * 2.237, start.distance_to(car.global_position)])
		car.brake = 0.0
	# Drive along the lines people walk on, straight through them: everyone must get out of the way.
	if part.is_empty() or "walks" in part:
		# Nobody's walk may pass through anything solid.
		await get_tree().physics_frame
		var blocked := 0
		for w in game.people.walks:
			for k in w.point_count - 1:
				var ray := PhysicsRayQueryParameters3D.create(w.get_point_position(k) + Vector3.UP, w.get_point_position(k + 1) + Vector3.UP, 1, [car.get_rid()])
				var hit: Dictionary = game.get_world_3d().direct_space_state.intersect_ray(ray)
				if hit:
					blocked += 1
					print("   walk blocked at ", hit.position)
					break
		print("walks: %d of %d blocked" % [blocked, game.people.walks.size()])
		if blocked: bad += 1
	if part.is_empty() or "people" in part:
		for area in [Vector4(-700, -400, 150, 0), Vector4(-988, 89, 25, 0), Vector4(-790, -880, 150, 0), Vector4(-150, 60, 150, 0)]:      # Monument, station concourse, Haymarket, Quayside
			# The longest walk thereabouts with room for a car between the street furniture.
			var c: Curve3D = null
			for w in game.people.walks:
				var mid: Vector3 = w.sample_baked(w.get_baked_length() * 0.5)
				if Vector2(mid.x - area.x, mid.z - area.y).length() < area.z and (c == null or w.get_baked_length() > c.get_baked_length()) and _wide_enough(w, car): c = w
			if c == null:
				print("people: BAD  no clear walk near ", area)
				bad += 1
				continue
			for pace in [6.0, 12.0, 20.0]:
				car.throttle = 0.0
				car.steer = 0.0
				car.reset()
				for k in 720: await get_tree().physics_frame      # let everyone stroll back first
				var a := c.sample_baked(1.0)
				var limit := int(c.get_baked_length() / pace * 160.0) + 1200
				car.place(Transform3D(Basis.looking_at(((c.sample_baked(5.0) - a) * Vector3(1, 0, 1)).normalized()), game.ground(a) + Vector3(0, 0.15, 0)))
				var closest := 99.0
				var ahead := {}
				var when := ""
				var fastest := 0.0
				var at := 0.0
				var i := 0
				while at < c.get_baked_length() - 8.0 and i < limit:
					i += 1
					at = c.get_closest_offset(car.global_position)
					var l := car.to_local(c.sample_baked(at + 4.0 + car.speed * 0.4))
					car.steer = clampf(atan2(l.x, -l.z) * 2.2, -1.0, 1.0)
					car.throttle = 0.8 if car.speed < pace else 0.0
					await get_tree().physics_frame
					fastest = maxf(fastest, car.speed)
					for p in game.people.crowd:
						var q: Vector3 = car.to_local(p.pos)
						if absf(q.y) > 2.0: continue
						if q.length() < 14.0 and p.side.length() > 1.0: ahead[p.look] = true
						var side_gap := Vector2(maxf(absf(q.x) - 0.95, 0.0), maxf(absf(q.z) - 2.3, 0.0)).length()
						if i > 2 and side_gap < closest:
							closest = side_gap
							when = "step %d, %.1f m/s, person at %.1f, %.1f from the car" % [i, car.speed, q.x, q.z]
				var ok: bool = closest > 0.25 and at > c.get_baked_length() - 9.0 and ahead.size() > 0
				print("people near %s: %s  drove %.0f of %.0f m, top %.0f m/s, %d stepped aside, nearest to the car's side %.2f m (%s)" % [a.round(), "ok" if ok else "BAD", at, c.get_baked_length(), fastest, ahead.size(), closest, when])
				if not ok: bad += 1
		car.throttle = 0.0
		car.steer = 0.0
	if part.is_empty() or "railings" in part:
		# Into the quay railings: they must hold.
		await game.go_to("Law Courts")
		car.place(Transform3D(Basis.looking_at(Vector3(0.75, 0, 1).normalized()), game.ground(Vector3(-128, 8, 11)) + Vector3(0, 0.15, 0)))
		for i in 480:
			car.throttle = 1.0
			await get_tree().physics_frame
		var held: bool = car.global_position.y > 2.5
		print("railings ", "hold" if held else "FAIL", " at ", car.global_position)
		if not held: bad += 1
	print("DRIVE TEST ", "PASSED" if bad == 0 else "FAILED: %d" % bad)
	get_tree().quit(bad)

func _wide_enough(w: Curve3D, car: Car) -> bool:
	var space: PhysicsDirectSpaceState3D = game.get_world_3d().direct_space_state
	var box := BoxShape3D.new()
	box.size = Vector3(2.8, 0.7, 4.6)
	var q := PhysicsShapeQueryParameters3D.new()
	q.shape = box
	q.collision_mask = 5
	q.exclude = [car.get_rid()]
	for d in range(1, int(w.get_baked_length()), 2):
		var a := w.sample_baked(d)
		var along := (w.sample_baked(d + 1.0) - w.sample_baked(d - 1.0)) * Vector3(1, 0, 1)
		if along.length() < 0.1: continue
		q.transform = Transform3D(Basis.looking_at(along.normalized()), a + Vector3.UP * 0.62)
		if not space.intersect_shape(q, 1).is_empty(): return false
	return true

## What the car is jammed against: the names of the solid things round it and where they touch.
func _touching(car: Car) -> String:
	var box := BoxShape3D.new()
	box.size = Vector3(2.3, 0.8, 5.0)
	var q := PhysicsShapeQueryParameters3D.new()
	q.shape = box
	q.collision_mask = 5
	q.exclude = [car.get_rid()]
	q.transform = car.global_transform.translated_local(Vector3(0, 0.75, 0))
	var out := ""
	for h in game.get_world_3d().direct_space_state.intersect_shape(q, 8):
		var one: Node = h.collider
		out += "%s at %s; " % [one.name, one.global_position]
	var pts: Array = game.get_world_3d().direct_space_state.collide_shape(q, 8)
	for i in range(1, pts.size(), 2): out += "%s " % car.to_local(pts[i]).snapped(Vector3.ONE * 0.1)
	return out + " world %s" % [pts.slice(0, 4)]
