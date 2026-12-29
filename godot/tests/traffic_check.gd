extends Node
## Set PART to a number to check only every fourth place from there, so that four can run side by side.
## Starts at each place and checks that no other car is on top of you, and that traffic never drives into you or into each other.
var game
func _ready() -> void:
	var bad := 0
	var part := OS.get_environment("PART")
	var names: Array = game.PLACES.keys()
	for n in names.size():
		if part != "" and n % 4 != int(part): continue
		if OS.has_environment("AT") and names[n] != OS.get_environment("AT"): continue      # AT=Malmaison checks one place only
		var place: String = names[n]
		await game.go_to(place)
		for i in 3: await get_tree().physics_frame
		var near := 999.0
		for c in game.traffic.find_children("*", "AnimatableBody3D", true, false): near = minf(near, c.global_position.distance_to(game.car.global_position))
		var hit := 999.0
		var pair := 999.0
		var spot := Vector3.ZERO
		var who := ""
		var was := {}
		for c in game.traffic.cars: was[c.node] = c.at
		for i in 1500:
			await get_tree().physics_frame
			for c in game.traffic.cars:
				if not c.node.visible: continue
				hit = minf(hit, c.node.global_position.distance_to(game.car.global_position) - c.half + 2.1)
				if i % 30 == 0:
					for o in game.traffic.cars:
						if o != c and o.node.visible and (o.node.global_basis.z).dot(c.node.global_basis.z) > 0.7:
							# The space between the two bodies: end to end, or side to side, whichever is clear.
							var to: Vector3 = o.node.global_position - c.node.global_position
							var along: float = absf(to.dot(c.node.global_basis.z)) - c.half - o.half
							var across: float = absf(to.dot(c.node.global_basis.x)) - (1.25 if c.half > 3.0 else 0.9) - (1.25 if o.half > 3.0 else 0.9)
							var gap: float = maxf(along, maxf(across, absf(to.y) - 4.0))
							if gap < pair:
								pair = gap
								spot = c.node.global_position
								who = "routes %d and %d, lengths %.0f and %.0f, speeds %.1f and %.1f, %.1f m along and %.1f m across" % [c.route, o.route, c.half * 2, o.half * 2, c.v, o.v, (o.node.global_position - spot).dot(-c.node.global_basis.z), (o.node.global_position - spot).dot(c.node.global_basis.x)]
		var going := 0
		var shown := 0
		for c in game.traffic.cars:
			if c.node.visible:
				shown += 1
				if absf(c.at - was[c.node]) > 15.0: going += 1
		print("   %d cars in sight, %d of them got somewhere" % [shown, going])
		var ok: bool = near > 8.0 and hit > 3.0 and pair > 0.3
		print("%-24s %s  nearest car at start %.0f m, closest in 12 s %.1f m, least space between two cars %.1f m at %s, you moved %.1f m" % [place, "ok" if ok else "BAD", near, hit, pair, spot, game.car.linear_velocity.length()])
		if pair < 1.0: print("    closest: ", who)
		if not ok:
			bad += 1
	print("TRAFFIC TEST ", "PASSED" if bad == 0 else "FAILED: %d" % bad)
	get_tree().quit(bad)
