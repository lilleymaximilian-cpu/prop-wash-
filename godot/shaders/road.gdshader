shader_type spatial;
// Tarmac as it really looks: greyer than new, darker down the wheel tracks, dusty at the kerb, with cracks and joints.
// COLOR: r = distance from the middle of the road / 24 m + 0.5, g = 1 away from junctions, b = width / 24 m, a = age of the surface.
uniform sampler2D colour : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D bumps : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D rough_ao : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D macro : filter_linear_mipmap, repeat_enable;
global uniform float wetness;
global uniform float night;
varying vec3 world;

void vertex() { world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }

void fragment() {
	vec2 w = world.xz;
	vec2 uv = w / 2.7;
	vec2 uv2 = mat2(vec2(0.8, 0.6), vec2(-0.6, 0.8)) * w / 4.3;
	float pick = smoothstep(0.42, 0.58, texture(macro, w / 17.0).g);      // two layouts of the same stone, so it never visibly repeats
	vec3 c = mix(texture(colour, uv).rgb, texture(colour, uv2).rgb, pick);
	vec3 r = mix(texture(rough_ao, uv).rgb, texture(rough_ao, uv2).rgb, pick);
	vec3 n = mix(texture(bumps, uv).rgb, texture(bumps, uv2).rgb, pick);
	vec3 m = texture(macro, w / 37.0).rgb;
	vec3 m2 = texture(macro, w / 9.0).gbr;
	float off = (COLOR.r - 0.5) * 24.0, wide = COLOR.b * 24.0, plain = COLOR.g, age = COLOR.a;
	float grey = dot(c, vec3(0.3, 0.6, 0.1));
	float tone = mix(1.75, 2.45, age) * (1.0 + (m.r - 0.5) * 0.7);
	c = mix(vec3(grey), c, 0.4) * tone * mix(vec3(1.0, 0.99, 0.97), vec3(0.95, 0.98, 1.03), m.b);
	// Wheel tracks: two in each lane, polished smooth; a line of drips between them.
	float lane = abs(off) - wide * 0.25 + (m2.r - 0.5) * 0.25;
	float track = exp(-pow((abs(lane) - 0.78) / 0.27, 2.0)) * plain;
	float drips = exp(-pow(lane / 0.22, 2.0)) * plain * smoothstep(0.35, 0.7, m2.g);
	c *= 1.0 - 0.26 * track - 0.24 * drips;
	float rough = r.g - 0.10 * track + (m.g - 0.5) * 0.1;
	// Grit and dust gather in the gutter.
	float gutter = smoothstep(0.75, 0.05, wide * 0.5 - abs(off) + (m2.b - 0.5) * 0.7) * mix(0.3, 1.0, plain);
	c = mix(c, vec3(0.20, 0.185, 0.16) * (0.7 + 0.6 * grey * 4.0), gutter * 0.42);
	// Cracks, sealed joint down the middle.
	float near = smoothstep(45.0, 12.0, length(VERTEX));
	vec3 k = texture(macro, w / 6.3 + (m2.rg - 0.5) * 0.12).rgb;
	float crack = smoothstep(0.0075, 0.0015, abs(k.r - 0.5)) * smoothstep(0.54, 0.62, m.g) * near;
	float joint = smoothstep(0.022, 0.008, abs(off + 0.16 + (m2.g - 0.5) * 0.06)) * plain * smoothstep(0.42, 0.52, m.b) * near;
	c *= 1.0 - 0.6 * max(crack, joint * 0.7);
	// Rain: everything darkens, and water stands in the tracks and gutters.
	float puddle = wetness * smoothstep(0.52, 0.60, m.b * 0.7 + m2.b * 0.3 + track * 0.045 + gutter * 0.10 + (0.5 - r.r) * 0.12);
	c *= mix(1.0, 0.8, wetness);
	rough = mix(rough, rough * 0.62, wetness);
	ALBEDO = c;
	EMISSION = c * vec3(1.0, 0.80, 0.58) * 0.13 * night;      // the light that spills from windows and distant lamps
	ROUGHNESS = clamp(mix(rough, 0.03, puddle), 0.03, 1.0);
	SPECULAR = 0.5;
	AO = r.r;
	AO_LIGHT_AFFECT = 0.3;
	NORMAL_MAP = mix(n, vec3(0.5, 0.5, 1.0), puddle * 0.95);
	NORMAL_MAP_DEPTH = 1.0 - 0.3 * track;
}
