shader_type spatial;
render_mode blend_mix, depth_draw_never;
// Road paint: worn through to the stone where tyres cross it. Drawn slightly towards the eye so it never sinks into the road.
uniform sampler2D macro : filter_linear_mipmap, repeat_enable;
uniform sampler2D rough_ao : filter_linear_mipmap_anisotropic, repeat_enable;
uniform vec3 tint : source_color = vec3(0.8);
uniform float wear = 0.5;
global uniform float wetness;
varying vec3 world;
void vertex() {
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	POSITION = PROJECTION_MATRIX * vec4((MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).xyz * 0.985, 1.0);
}
void fragment() {
	vec3 m = texture(macro, world.xz / 5.0).rgb, f = texture(macro, world.xz / 0.9).rgb, r = texture(rough_ao, world.xz / 2.7).rgb;
	float gone = smoothstep(0.50, 0.74, m.r * 0.55 + f.g * 0.45 + (0.85 - r.r) * 0.35 - (1.0 - wear) * 0.12);
	ALBEDO = tint * (0.86 + 0.28 * (m.g - 0.5)) * mix(1.0, 0.75, wetness);
	ALPHA = clamp(0.95 - gone * 0.8, 0.0, 1.0);
	ROUGHNESS = mix(0.6, 0.2, wetness);
}
