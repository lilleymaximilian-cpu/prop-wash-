shader_type spatial;
// Window glass with a room behind it. The room is drawn by the shader, so it costs no extra geometry.
// UV: metres from the window's corner. COLOR: r = room number, g and b = window width and height / 10 m.
uniform vec3 tint : source_color = vec3(0.86, 0.92, 0.94);
uniform float mirror = 0.22;
uniform float lit = 0.45;      // share of rooms lit at night
uniform float depth = 4.5;
uniform bool shop = false;
uniform bool see_in = true;
global uniform float night;
global uniform float indoor;
global uniform float wetness;

float h(float n) { return fract(sin(n * 127.1) * 43758.5453); }

void fragment() {
	float id = floor(COLOR.r * 4096.0);
	vec2 size = max(COLOR.gb * 10.0, vec2(0.3));
	// Direction into the room, in the window's own axes.
	vec3 v = normalize(-VIEW);
	vec3 d = vec3(dot(v, TANGENT), dot(v, BINORMAL), dot(v, -NORMAL));
	d.z = max(d.z, 0.02);
	vec2 lo = vec2(-0.6, shop ? -0.02 : -0.8);
	vec2 hi = size + vec2(0.6, 0.45);
	vec3 p = vec3(UV, 0.0);
	vec2 tx = (mix(lo, hi, step(0.0, d.xy)) - p.xy) / (abs(d.xy) + 1e-4) * sign(d.xy + 1e-5);
	float tz = depth / d.z;
	float t = min(min(tx.x, tx.y), tz);
	vec3 q = p + d * t;
	float a = h(id + 1.0), b = h(id + 2.0), c = h(id + 3.0);
	vec3 wall = mix(vec3(0.72, 0.70, 0.66), vec3(0.46, 0.52, 0.56), a);
	if (b > 0.82) wall = vec3(0.35, 0.20, 0.15);
	vec3 col;
	float glow = 0.0;
	if (t == tz) {
		col = wall * 0.75;
		// Furniture and pictures as simple shapes on the back wall.
		float x = floor(q.x / 0.9 + a * 7.0);
		if (q.y < lo.y + 0.75 + h(x + id) * 1.2) col = mix(vec3(0.16, 0.13, 0.11), vec3(0.42, 0.36, 0.30), h(x * 3.0 + id));
		else if (fract(q.x / 1.7 + b) < 0.45 && abs(q.y - lo.y - 2.0) < 0.35) col = mix(vec3(0.2, 0.3, 0.4), vec3(0.6, 0.5, 0.3), h(floor(q.x / 1.7 + b) + id));
	} else if (t == tx.y) {
		if (d.y > 0.0) {
			col = vec3(0.80);
			vec2 g = fract(vec2(q.x / 1.5 + 0.25, q.z / 1.6));
			glow = step(abs(g.x - 0.5), shop ? 0.08 : 0.2) * step(abs(g.y - 0.5), shop ? 0.08 : 0.3);
		} else col = mix(vec3(0.30, 0.22, 0.15), vec3(0.28, 0.29, 0.31), step(0.5, c));
	} else col = wall * 0.85;
	col *= mix(1.0, 0.45, clamp(q.z / depth, 0.0, 1.0));
	// Blinds and curtains.
	if (!shop) {
		float drop = c > 0.55 ? size.y * (1.0 - h(id + 5.0) * 0.75) : size.y + 1.0;
		if (UV.y > drop) col = vec3(0.70, 0.69, 0.66) * (0.88 + 0.12 * step(0.5, fract(UV.y / 0.08)));
		else if (a > 0.7 && min(UV.x, size.x - UV.x) < size.x * 0.16) col = mix(vec3(0.62, 0.60, 0.56), vec3(0.32, 0.33, 0.36), b) * (0.8 + 0.2 * sin(UV.x * 60.0));
	}
	float on = step(1.0 - lit, h(id + 9.0));
	vec3 lamp = mix(vec3(1.0, 0.72, 0.42), vec3(0.95, 0.96, 1.0), step(0.62, h(id + 11.0)));
	float shopday = shop ? 0.6 : 0.0;
	vec3 e = col * indoor * (0.55 + shopday);
	e += col * lamp * on * (night * (shop ? 0.24 : 0.5) + shopday * 0.3 * (1.0 - night)) + glow * lamp * on * (night * 2.2 + shopday * 1.5);
	ALBEDO = tint * mirror * 0.55;      // glass scatters nothing: it mirrors a little and shows the room
	METALLIC = 1.0;
	ROUGHNESS = 0.04;
	SPECULAR = 0.6;
	EMISSION = see_in ? e * tint * (1.0 - mirror * 0.8) : vec3(0.0);
	// Panes are never perfectly flat, which breaks up reflections.
	vec2 bend = vec2(sin(UV.x * 1.9 + id), cos(UV.y * 1.6 + id * 1.3)) * 0.0035 + (vec2(h(id + 21.0), h(id + 22.0)) - 0.5) * 0.012;
	NORMAL = normalize(NORMAL + TANGENT * bend.x + BINORMAL * bend.y);
}
