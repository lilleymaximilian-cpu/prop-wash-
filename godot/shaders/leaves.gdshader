shader_type spatial;
render_mode cull_disabled, depth_prepass_alpha;
uniform sampler2D leaves : source_color, filter_linear_mipmap_anisotropic;
uniform vec3 tint : source_color = vec3(1.0);
void vertex() {
	vec3 w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	float s = sin(TIME * 1.3 + w.x * 0.7 + w.z * 0.5) * 0.03 + sin(TIME * 3.7 + w.x * 2.1 + w.y) * 0.012;
	VERTEX += vec3(s, s * 0.4, s * 0.7) * COLOR.a;
}
void fragment() {
	vec4 c = texture(leaves, UV);
	ALBEDO = c.rgb * tint * COLOR.rgb;
	ALPHA = c.a; ALPHA_SCISSOR_THRESHOLD = 0.45;
	ROUGHNESS = 0.6; SPECULAR = 0.3;
	BACKLIGHT = c.rgb * vec3(0.55, 0.6, 0.25);
	NORMAL = normalize(FRONT_FACING ? NORMAL : -NORMAL);
}
