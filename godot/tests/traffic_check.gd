extends Node
## Starts at each place and checks that no other car is on top of you, and that traffic never drives into you or into each other.
var game
func _ready() -> void:
	var bad := 0
	for place in game.PLACES:
		await game.go_to(place)
		for i in 3: await get_tree().physics_frame
		var near := 999.0
		for c in game.traffic.find_children("*", "AnimatableBody3D", true, false): near = minf(near, c.global_position.distance_to(game.car.global_position))
		var hit := 999.0
		var pair := 999.0
		for i in 1500:
			await get_tree().physics_frame
			for c in game.traffic.cars:
				hit = minf(hit, c.node.global_position.distance_to(game.car.global_position))
				if i % 30 == 0:
					for o in game.traffic.cars:
						if o != c and o.route == c.route and c.at > 12.0 and o.at > 12.0: pair = minf(pair, c.node.global_position.distance_to(o.node.global_position))
		var ok: bool = near > 8.0 and hit > 3.0 and pair > 4.2
		print("%-24s %s  nearest car at start %.0f m, closest in 12 s %.1f m, closest pair %.1f m, you moved %.1f m" % [place, "ok" if ok else "BAD", near, hit, pair, game.car.linear_velocity.length()])
		if not ok: bad += 1
	print("TRAFFIC TEST ", "PASSED" if bad == 0 else "FAILED: %d" % bad)
	get_tree().quit(bad)
