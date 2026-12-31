extends SceneTree
# Straight-line, braking and cornering figures on an endless flat floor: godot --headless --fixed-fps 120 --path godot --script res://tests/feel.gd
var car: Car
func _wait(n: int) -> void:
	for i in n: await physics_frame
func _initialize() -> void:
	Engine.physics_ticks_per_second = 120
	var b := StaticBody3D.new(); var c := CollisionShape3D.new(); c.shape = WorldBoundaryShape3D.new(); b.add_child(c); root.add_child(b)
	car = Car.new(); car.driven = false; root.add_child(car); car.set_lights(false)
	await process_frame
	car.place(Transform3D(Basis(), Vector3(0, .1, 0))); await _wait(240)
	print("rest height ", car.position.y)
	car.throttle = 1.0; var t := 0; var marks := {60: 0, 100: 0, 150: 0}
	while t < 120 * 40 and marks[150] == 0:
		await physics_frame; t += 1
		for m in marks:
			if marks[m] == 0 and car.speed * 2.237 > m: marks[m] = t; print("0-%d mph %.2f s" % [m, t / 120.0])
	while car.speed * 2.237 < 178 and t < 2000: await physics_frame; t += 1
	print("after %.0f s: %.0f mph gear %d" % [t / 120.0, car.speed * 2.237, car.gear])
	car.throttle = 0.0; car.brake = 1.0
	while car.speed > 27.8: await physics_frame
	var z := car.position; t = 0
	while car.speed > 0.6 and t < 1200: await physics_frame; t += 1
	print("62-0 mph %.1f m in %.2f s" % [z.distance_to(car.position), t / 120.0])
	for v: float in [12.0, 22.0, 35.0, 50.0]:
		for amt: float in [0.3, 0.6, 1.0]:
			car.brake = 0; car.steer = 0; car.place(Transform3D(Basis(), Vector3(0, .1, 0))); await _wait(30)
			car.linear_velocity = Vector3(0, 0, -v); car.spin = [v / .36, v / .36, v / .36, v / .36]; await _wait(20)
			var lock := minf(1.0, (32.0 / (v * v) + 0.115) / .56)
			var peak := 0.0; var drift := 0.0; var g := 0.0; var settle := 0.0; var final := 0.0
			for i in 360:
				car.steer = move_toward(car.steer, amt * lock, 3.2 / 120.0); car.throttle = clampf((v - car.speed) * .5, 0, 1)
				await physics_frame
				var yr := -car.angular_velocity.y; peak = maxf(peak, yr)
				if i > 240: final += yr / 119.0; g = maxf(g, absf(yr) * car.linear_velocity.length() / 9.81)
				drift = maxf(drift, absf(rad_to_deg(car.linear_velocity.signed_angle_to(-car.global_basis.z, Vector3.UP))))
			print("%.0f mph stick %.1f: %.2f g  yaw peak %.2f settled %.2f  sideways %.0f deg  end %.0f mph" % [v * 2.237, amt, g, peak, final, drift, car.speed * 2.237])
	quit()
