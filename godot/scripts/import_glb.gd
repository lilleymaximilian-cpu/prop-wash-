@tool
extends EditorScenePostImport
## Gives every imported model the project's own materials, matched by name.

func _post_import(scene: Node) -> Object:
	_walk(scene)
	return scene

func _walk(n: Node) -> void:
	if n is MeshInstance3D and n.mesh:
		if n.name.begins_with("fine"):       # frames, rails and the like: only drawn close up
			n.visibility_range_end = 190.0
			n.visibility_range_end_margin = 15.0
			n.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		for i in n.mesh.get_surface_count():
			var m: Material = n.mesh.surface_get_material(i)
			var path := "res://materials/%s.tres" % (m.resource_name if m else "")
			if ResourceLoader.exists(path):
				n.mesh.surface_set_material(i, load(path))
			else:
				push_warning("No material called " + path)
	for c in n.get_children():
		_walk(c)
