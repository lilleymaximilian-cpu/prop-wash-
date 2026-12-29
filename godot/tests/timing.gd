extends Node
## Measures loading, and what each part costs to draw. godot --path godot -- timing
var game
func _ready() -> void:
	print("ready after ", Time.get_ticks_msec(), " ms")
	game.menu.get_parent().visible = false
	game.set_quality(int(OS.get_environment("Q")) if OS.has_environment("Q") else 1)
	RenderingServer.render_loop_enabled = false
	for i in 20: await get_tree().physics_frame
	print("20 physics steps by ", Time.get_ticks_msec(), " physics ms ", Performance.get_monitor(Performance.TIME_PHYSICS_PROCESS) * 1000.0)
	RenderingServer.render_loop_enabled = true
	game.cam.look_at_from_position(Vector3(-230, 5.6, 76), Vector3(-120, 12, -20))
	for i in 4:
		var t := Time.get_ticks_msec()
		await RenderingServer.frame_post_draw
		print("frame ", Time.get_ticks_msec() - t, " ms, triangles ", Performance.get_monitor(Performance.RENDER_TOTAL_PRIMITIVES_IN_FRAME), " draws ", Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME))
	get_tree().quit()
