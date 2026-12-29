extends Node
## Takes pictures. godot --path godot -- shots OUT_FOLDER MOOD name:x,y,z:tx,ty,tz[:fov] ...
var game
func _ready() -> void:
	var a := OS.get_cmdline_user_args()
	var ui := game.menu.get_parent() as Control
	ui.visible = false
	game.car.driven = false
	game.set_quality(int(OS.get_environment("Q")) if OS.has_environment("Q") else 2)
	game.set_mood(a[2])
	RenderingServer.render_loop_enabled = false
	for i in 10: await get_tree().physics_frame
	RenderingServer.render_loop_enabled = true
	for s in a.slice(3):
		var p := s.split(":")
		if p[0] in ["hud", "menu"]:      # hud:PLACE:view or menu: as the player sees it
			ui.visible = true
			game.testing = false
			if p.size() > 1: await game.go_to(p[1])
			if p.size() > 2: game.view = int(p[2])
			if p.size() > 3: game.car.set_lights(p[3] != "unlit")      # to compare with and without headlights
			if p[0] == "menu": game._open()
			RenderingServer.render_loop_enabled = false
			for i in 200: await get_tree().physics_frame
			RenderingServer.render_loop_enabled = true
			for i in 6: await RenderingServer.frame_post_draw
			game.get_viewport().get_texture().get_image().save_jpg(a[1] + "/" + "_".join(p).replace(" ", "") + ".jpg", 0.92)
			print("shot ", s)
			continue
		if p[0] == "car":      # car:PLACE:x,y,z:tx,ty,tz:fov:name, measured from the car itself
			await game.go_to(p[1])
			ui.visible = false
			game.testing = true
			RenderingServer.render_loop_enabled = false
			for i in 200: await get_tree().physics_frame
			RenderingServer.render_loop_enabled = true
			var from := p[2].split_floats(",")
			var aim := p[3].split_floats(",")
			var ct: Transform3D = game.car.global_transform
			game.cam.fov = float(p[4])
			game.cam.look_at_from_position(ct * Vector3(from[0], from[1], from[2]), ct * Vector3(aim[0], aim[1], aim[2]))
			game.cam.reset_physics_interpolation()
			for i in 16: await RenderingServer.frame_post_draw
			game.get_viewport().get_texture().get_image().save_jpg(a[1] + "/" + p[5] + ".jpg", 0.92)
			print("shot ", p[5])
			continue
		if p[0] == "bus":      # bus:PLACE: the nearest bus in the traffic there
			await game.go_to(p[1])
			RenderingServer.render_loop_enabled = false
			var b: Dictionary = {}
			for i in 900:
				await get_tree().physics_frame
				for c in game.traffic.cars:
					if c.half > 3.0 and c.node.visible and c.node.global_position.distance_to(game.car.global_position) < 200.0: b = c
				if i > 240 and not b.is_empty(): break
			if b.is_empty(): continue
			game.car.global_position.y -= 50.0
			game.car.freeze = true
			game.traffic.set_physics_process(false)
			var m: Transform3D = b.node.global_transform
			RenderingServer.render_loop_enabled = true
			game.cam.fov = 55.0
			game.cam.look_at_from_position(m * Vector3(5.0, 2.2, -13.0), m * Vector3(0, 2.0, -1.5))
			game.cam.reset_physics_interpolation()
			for i in 12: await RenderingServer.frame_post_draw
			game.get_viewport().get_texture().get_image().save_jpg(a[1] + "/bus.jpg", 0.92)
			print("shot bus")
			continue
		var at := p[1].split_floats(",")
		var to := p[2].split_floats(",")
		game.cam.fov = float(p[3]) if p.size() > 3 else 60.0
		game.cam.look_at_from_position(Vector3(at[0], at[1], at[2]), Vector3(to[0], to[1], to[2]))
		game.cam.reset_physics_interpolation()
		var n := int(OS.get_environment("FRAMES")) if OS.has_environment("FRAMES") else 24
		for i in n: await RenderingServer.frame_post_draw
		game.get_viewport().get_texture().get_image().save_jpg(a[1] + "/" + p[0] + ".jpg", 0.92)
		print("shot ", p[0])
	get_tree().quit()
