shader_type spatial;
// One pedestrian. INSTANCE_CUSTOM: x = clothes, y = step (0-1), z = how fast they are walking (below zero, how limp they are), w = height.
varying flat vec4 who;
varying flat float part;
varying float high;
float h(float n) { return fract(sin(n * 127.1) * 43758.5453); }
void vertex() {
	who = INSTANCE_CUSTOM;
	part = floor(COLOR.r * 8.0);
	high = VERTEX.y;
	int limb = int(floor(COLOR.g * 8.0));
	float take = COLOR.b;
	float go = max(who.z, 0.0);
	float limp = max(-who.z, 0.0);
	float swing = sin(who.y * TAU) * go;
	vec3 at = VERTEX;
	vec3 nor = NORMAL;
	if (limb > 0) {
		bool leg = limb < 3;
		float side = limb % 2 == 1 ? 1.0 : -1.0;
		float hip = leg ? 0.92 : 1.375;
		// Knees fold as the leg comes through; elbows are always a little bent and close as the arm swings forward.
		float fold = leg ? max(0.0, side * cos(who.y * TAU)) * go * 0.95 + limp * (0.35 + 0.45 * h(floor(who.x * 97.0) + float(limb))) : -(0.16 + 0.24 * go + limp * h(floor(who.x * 89.0) + float(limb)) + 0.22 * side * swing);
		float low = leg ? 0.50 : 1.125;
		float t = fold * smoothstep(low + 0.05, low - 0.05, at.y) * smoothstep(0.0, 0.6, take);
		vec3 q = at - vec3(0.0, low, 0.0);
		at.yz = vec2(q.y * cos(t) + q.z * sin(t), q.z * cos(t) - q.y * sin(t)) + vec2(low, 0.0);
		nor.yz = vec2(nor.y * cos(t) + nor.z * sin(t), nor.z * cos(t) - nor.y * sin(t));
		float a = swing * (leg ? 0.46 : -0.40) * side * take;
		a += limp * take * (h(floor(who.x * 83.0) + float(limb) * 3.0) - (leg ? 0.5 : 0.1)) * (leg ? 0.9 : 1.9);
		q = at - vec3(0.0, hip, 0.0);
		at.yz = vec2(q.y * cos(a) - q.z * sin(a), q.y * sin(a) + q.z * cos(a)) + vec2(hip, 0.0);
		nor.yz = vec2(nor.y * cos(a) - nor.z * sin(a), nor.y * sin(a) + nor.z * cos(a));
	}
	VERTEX = at;
	NORMAL = nor;
	VERTEX.y += abs(cos(who.y * TAU)) * 0.025 * go;
	VERTEX *= who.w;
}
void fragment() {
	float s = floor(who.x * 997.0);
	vec3 c = mix(vec3(0.66, 0.43, 0.33), vec3(0.16, 0.085, 0.055), pow(h(s + 1.0), 2.4));
	if (part == 1.0) { float k = h(s + 2.0); c = k < 0.3 ? vec3(0.02, 0.022, 0.03) : k < 0.45 ? vec3(0.03, 0.05, 0.12) : k < 0.6 ? vec3(0.55) : k < 0.7 ? vec3(0.32, 0.05, 0.05) : k < 0.8 ? vec3(0.07, 0.12, 0.07) : k < 0.9 ? vec3(0.16, 0.17, 0.19) : vec3(0.42, 0.30, 0.16); }
	if (part == 2.0) { float k = h(s + 3.0); c = k < 0.45 ? vec3(0.03, 0.045, 0.09) : k < 0.8 ? vec3(0.015) : vec3(0.28, 0.22, 0.15); }
	if (part == 3.0) { float k = h(s + 4.0); c = k < 0.5 ? vec3(0.03, 0.018, 0.012) : k < 0.75 ? vec3(0.12, 0.06, 0.025) : k < 0.9 ? vec3(0.38, 0.26, 0.12) : vec3(0.3); }
	if (part == 4.0) c = h(s + 5.0) < 0.5 ? vec3(0.02) : vec3(0.6);
	if (part == 4.0 && high > 1.0) c = vec3(0.02);
	if (part == 5.0) c = h(s + 6.0) < 0.5 ? vec3(0.02, 0.02, 0.03) : vec3(0.05, 0.08, 0.14);
	if (part == 6.0) c = vec3(0.50, 0.48, 0.46);
	if (part == 0.0) c *= 1.0 + 0.12 * vec3(1.0, -0.2, -0.3) * smoothstep(1.60, 1.57, high);
	ALBEDO = c;
	ROUGHNESS = part == 0.0 ? 0.55 : part == 4.0 ? 0.5 : part == 3.0 ? 0.6 : 0.9;
}
