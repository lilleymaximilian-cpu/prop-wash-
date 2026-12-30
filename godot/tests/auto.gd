extends Node
## Checks that the automatic picture setting steps down on a slow computer and stops at a floor. UNFOCUSED=1 godot --path godot -- auto
var game
func _ready() -> void:
	game.testing = false
	game.auto = true
	var last := ""
	var t := Time.get_ticks_msec()
	while Time.get_ticks_msec() - t < 100000:
		await get_tree().process_frame
		var now := "quality %d share %.2f" % [game.quality, game.share]
		if now != last: print("%5.1f s  %s  scale %.2f" % [(Time.get_ticks_msec() - t) / 1000.0, now, get_viewport().scaling_3d_scale])
		last = now
		if game.quality == 0 and game.share <= 0.55: break
	print("TEST auto ", "PASSED" if game.quality == 0 and game.share <= 0.55 else "FAILED")
	get_tree().quit()
