shader_type sky;
// Soft northern sky with drifting cloud. LIGHT0 is the sun or moon.
uniform sampler2D macro : filter_linear_mipmap, repeat_enable;
uniform vec3 top : source_color = vec3(0.16, 0.34, 0.66);
uniform vec3 horizon : source_color = vec3(0.66, 0.77, 0.88);
uniform vec3 low : source_color = vec3(0.30, 0.31, 0.32);
uniform vec3 cloud_lit : source_color = vec3(1.0, 0.98, 0.95);
uniform vec3 cloud_dark : source_color = vec3(0.52, 0.57, 0.64);
uniform float cover = 0.45;
uniform float power = 1.0;
uniform float stars = 0.0;

float n(vec2 p) { return texture(macro, p * 0.6).r * 0.70 + texture(macro, p * 1.7 + 0.3).r * 0.22 + texture(macro, p * 4.3 + 0.7).r * 0.08; }

void sky() {
	vec3 d = EYEDIR;
	float y = max(d.y, 0.0);
	vec3 c = mix(horizon, top, 1.0 - exp(-y * 3.2));
	float s = max(dot(d, LIGHT0_DIRECTION), 0.0);
	vec3 sun = LIGHT0_COLOR;
	c += sun * (pow(s, 900.0) * 30.0 * (1.0 - cover * 0.7) + pow(s, 24.0) * 0.22 + pow(s, 4.0) * 0.10) * power;
	if (stars > 0.0 && d.y > 0.0) { vec2 g = d.xz / (d.y + 0.35) * 140.0; float r = fract(sin(dot(floor(g), vec2(12.9, 78.2))) * 43758.5); c += stars * step(0.9965, r) * smoothstep(0.45, 0.0, length(fract(g) - 0.5)) * 0.8; }
	if (d.y > 0.004) {
		vec2 p = d.xz / (d.y + 0.16) * 0.10 + vec2(TIME * 0.0004, TIME * 0.0002);
		float a = n(p), b = n(p + LIGHT0_DIRECTION.xz * 0.012);
		float m = smoothstep(0.62 - cover * 0.35, 0.86 - cover * 0.30, a);
		float shade = clamp(0.55 + (b - a) * -5.0, 0.0, 1.0) * mix(1.0, 0.65, m * cover);
		vec3 k = mix(cloud_dark, cloud_lit, shade) + sun * pow(s, 6.0) * 0.35 * (1.0 - m * 0.6) * power;
		c = mix(c, k * mix(1.0, 0.0, 0.0), m * smoothstep(0.004, 0.14, d.y) * 0.95);
	} else c = mix(c, low, smoothstep(0.0, -0.08, d.y));
	COLOR = c * power;
}
