shader_type spatial;
render_mode blend_mix, depth_draw_never;
// Things set into the road. UV is in metres from one corner. COLOR: r = kind / 8, g and b = size / 20 m, a = a random number.
// Kinds: 0 repair patch, 1 round manhole, 2 gully grate, 3 square cover, 4 tactile paving, 5 oil, 6 red bus lane or cycle surface.
uniform sampler2D macro : filter_linear_mipmap, repeat_enable;
uniform sampler2D rough_ao : filter_linear_mipmap_anisotropic, repeat_enable;
global uniform float wetness;
varying vec3 world;
varying flat vec4 what;
void vertex() {
	what = COLOR;
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	POSITION = PROJECTION_MATRIX * vec4((MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).xyz * 0.987, 1.0);
}
void fragment() {
	int kind = int(floor(what.r * 8.0 + 0.5));
	vec2 size = what.gb * 20.0, p = UV - size * 0.5;
	vec3 m = texture(macro, world.xz / 3.0).rgb, r = texture(rough_ao, world.xz / 2.7).rgb;
	float px = max(fwidth(UV.x), fwidth(UV.y)) + 1e-4;
	float edge = min(size.x * 0.5 - abs(p.x), size.y * 0.5 - abs(p.y));
	vec3 c = vec3(0.1); float a = 1.0, rough = 0.85, metal = 0.0;
	if (kind == 0) {
		edge += (m.r - 0.5) * 0.05;
		c = vec3(mix(0.030, 0.088, what.a)) * (0.8 + 0.5 * r.r * m.g * 2.0);
		float seam = smoothstep(0.05 + px, 0.015, abs(edge - 0.05));
		c = mix(c, vec3(0.016), seam * 0.9); rough = mix(0.88, 0.45, seam);
		a = smoothstep(0.0, 0.02 + px, edge) * mix(0.72, 1.0, seam);
	} else if (kind == 1 || kind == 3) {
		float d = kind == 1 ? size.x * 0.5 - length(p) : edge;
		float in_ = d - 0.07;
		vec2 g = abs(fract((kind == 1 ? p : mat2(vec2(0.7, 0.7), vec2(-0.7, 0.7)) * p) / 0.055) - 0.5);
		float tread = smoothstep(0.16, 0.30, max(g.x, g.y)) * smoothstep(0.10, 0.02, px * 2.0);
		c = vec3(0.12, 0.11, 0.10) * mix(1.0, 0.5, tread); metal = 0.55; rough = 0.55;
		float gap = smoothstep(0.012 + px, 0.004, abs(in_)); c *= 1.0 - 0.8 * gap;
		if (in_ < 0.0) c = vec3(0.10) * (0.8 + 0.4 * m.g);
		if (kind == 3 && abs(p.x) < 0.012 + px) c *= 0.4;
		c *= 0.75 + 0.6 * m.b;
		a = smoothstep(0.0, px * 1.5, d);
	} else if (kind == 2) {
		float bar = step(0.42, fract(p.x / 0.062)) * step(0.05, edge) * step(0.025, abs(p.y));
		bar = mix(bar, 0.45, smoothstep(0.015, 0.05, px));
		c = mix(vec3(0.10, 0.092, 0.085), vec3(0.004), bar); metal = 0.5 * (1.0 - bar); rough = 0.6;
		a = smoothstep(0.0, px, edge);
	} else if (kind == 4) {
		vec2 s = abs(fract(UV / 0.4) - 0.5), b = fract(UV / 0.0667) - 0.5;
		c = mix(vec3(0.55, 0.45, 0.32), vec3(0.42, 0.13, 0.10), step(0.5, what.a)) * (0.85 + 0.35 * m.g);
		float dots = smoothstep(0.32, 0.24, length(b)) * smoothstep(0.04, 0.01, px);
		c *= 1.0 + 0.30 * dots - 0.18 * smoothstep(0.34, 0.45, length(b)) * smoothstep(0.04, 0.01, px);
		c *= 1.0 - 0.45 * smoothstep(0.485 - px, 0.495, max(s.x, s.y));
	} else if (kind == 5) {
		c = vec3(0.012); rough = 0.35; float d = length(p / (size * 0.5));
		a = smoothstep(1.0, 0.1, d + (m.r - 0.5) * 1.6) * 0.5;
	} else {
		c = vec3(0.23, 0.075, 0.055) * (0.75 + 0.5 * m.g) * (0.7 + 0.5 * r.r); a = 0.8 - smoothstep(0.5, 0.75, m.r) * 0.4;
	}
	ALBEDO = c * mix(1.0, 0.6, wetness * (1.0 - metal));
	METALLIC = metal;
	ROUGHNESS = clamp(rough * mix(1.0, 0.4, wetness), 0.04, 1.0);
	ALPHA = a;
}
