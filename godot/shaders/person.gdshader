shader_type spatial;
// One pedestrian. INSTANCE_CUSTOM: x = clothes, y = step (0-1), z = how fast they are walking, w = height.
varying flat vec4 who;
varying flat float part;
varying float high;
float h(float n) { return fract(sin(n * 127.1) * 43758.5453); }
void vertex() {
	who = INSTANCE_CUSTOM;
	part = floor(COLOR.r * 8.0);
	high = VERTEX.y;
	int limb = int(floor(COLOR.g * 8.0));
	float swing = sin(who.y * TAU) * who.z;
	if (limb > 0) {
		float hip = limb < 3 ? 0.92 : 1.42;
		float a = swing * (limb < 3 ? 0.46 : -0.36) * (limb % 2 == 1 ? 1.0 : -1.0);
		vec3 p = VERTEX - vec3(0.0, hip, 0.0);
		if (limb < 3 && p.y < -0.42) {      // the knee bends as the leg comes through
			float k = max(0.0, (limb % 2 == 1 ? 1.0 : -1.0) * cos(who.y * TAU)) * who.z * 0.8;
			vec2 q = vec2(p.y + 0.42, p.z);
			p.yz = vec2(q.x * cos(k) + q.y * sin(k) * 0.0 - 0.42, q.y - q.x * sin(k));
		}
		p.yz = vec2(p.y * cos(a) - p.z * sin(a), p.y * sin(a) + p.z * cos(a));
		VERTEX = p + vec3(0.0, hip, 0.0);
	}
	VERTEX.y += abs(cos(who.y * TAU)) * 0.025 * who.z;
	VERTEX *= who.w;
}
void fragment() {
	float s = floor(who.x * 997.0);
	vec3 c = mix(vec3(0.62, 0.42, 0.32), vec3(0.20, 0.12, 0.08), pow(h(s + 1.0), 3.0));
	if (part == 1.0) { float k = h(s + 2.0); c = k < 0.3 ? vec3(0.02, 0.022, 0.03) : k < 0.45 ? vec3(0.03, 0.05, 0.12) : k < 0.6 ? vec3(0.55) : k < 0.7 ? vec3(0.32, 0.05, 0.05) : k < 0.8 ? vec3(0.07, 0.12, 0.07) : k < 0.9 ? vec3(0.16, 0.17, 0.19) : vec3(0.42, 0.30, 0.16); }
	if (part == 2.0) { float k = h(s + 3.0); c = k < 0.45 ? vec3(0.03, 0.045, 0.09) : k < 0.8 ? vec3(0.015) : vec3(0.28, 0.22, 0.15); }
	if (part == 3.0) { float k = h(s + 4.0); c = k < 0.5 ? vec3(0.03, 0.018, 0.012) : k < 0.75 ? vec3(0.12, 0.06, 0.025) : k < 0.9 ? vec3(0.38, 0.26, 0.12) : vec3(0.3); }
	if (part == 4.0) c = h(s + 5.0) < 0.5 ? vec3(0.02) : vec3(0.6);
	if (part == 4.0 && h(s + 5.0) >= 0.5 && high > 1.0) c = vec3(0.02);
	if (part == 5.0) c = h(s + 6.0) < 0.5 ? vec3(0.02, 0.02, 0.03) : vec3(0.05, 0.08, 0.14);
	ALBEDO = c;
	ROUGHNESS = 0.85;
}
