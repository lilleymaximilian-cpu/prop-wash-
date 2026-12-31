extends Node
## What each view costs to draw, and what the scripts cost to run. godot --path godot -- perf [quality]
var game
func _info(kind: int, what: int) -> int:
	return RenderingServer.viewport_get_render_info(game.get_viewport().get_viewport_rid(), kind, what)
func _ready() -> void:
	var a := OS.get_cmdline_user_args()
	(game.menu.get_parent() as Control).visible = false
	game.testing = false
	game.car.driven = false
	for i in 10: await get_tree().physics_frame
	for q in ([int(a[1])] if a.size() > 1 else [0, 1]):
		game.set_quality(q)
		for place in OS.get_environment("AT").split(";") if OS.has_environment("AT") else ["Under the Tyne Bridge", "Grey's Monument", "Haymarket", "Central Station"]:
			for m in ["Afternoon", "Night rain"]:
				if m != "Afternoon" and place != "Grey's Monument": continue
				game.set_mood(m)
				await game.go_to(place)
				RenderingServer.render_loop_enabled = false
				for i in 90: await get_tree().physics_frame
				var phys := Performance.get_monitor(Performance.TIME_PHYSICS_PROCESS) * 1000.0
				var proc := Performance.get_monitor(Performance.TIME_PROCESS) * 1000.0
				RenderingServer.render_loop_enabled = true
				for i in 5: await RenderingServer.frame_post_draw
				var t := Time.get_ticks_msec()
				for i in 3: await RenderingServer.frame_post_draw
				print("q%d %-22s %-10s seen: %5d draws %8d tris   shadows: %5d draws %8d tris   software frame %5d ms  physics %.2f ms  scripts %.2f ms" % [q, place, m, _info(0, 2), _info(0, 1), _info(1, 2), _info(1, 1), (Time.get_ticks_msec() - t) / 3, phys, proc])
	get_tree().quit()
