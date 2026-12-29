shader_type spatial;
// A whole wall of windows drawn on one flat face: recessed openings, frames, sills, surrounds and rooms lit at night.
// UV: x = bays along the wall, y = floors up from the foot of the face. COLOR: r = building number, g and b = bay width and floor height / 10 m.
uniform sampler2D colour : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D rough_ao : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D macro : filter_linear_mipmap, repeat_enable;
uniform float tile = 3.6;
uniform vec3 tint : source_color = vec3(1.0);
uniform vec3 trim : source_color = vec3(0.7, 0.65, 0.55);
uniform vec3 frame : source_color = vec3(0.85);
uniform vec3 glass : source_color = vec3(0.55, 0.62, 0.66);
uniform float saturation = 1.0;
uniform float dirt = 0.3;
uniform vec4 window = vec4(1.2, 2.0, 0.75, 0.25);   // width, height, sill, depth of the recess, in metres
uniform float surround = 0.14;    // width of the stone round each opening
uniform float bars = 1.0;         // upright glazing bars
uniform float crossbar = 0.5;     // height of the cross bar, as a share; 0 = none
uniform int head = 0;             // 0 flat, 1 round arch, 2 pediments on the first upper floor
uniform float pilaster = 0.0;     // width of the pilasters between bays
uniform float band = 0.12;        // string course at each floor
uniform bool shop = false;
uniform sampler2D names : filter_linear_mipmap_anisotropic;      // 64 invented shop names, four across
uniform float lit = 0.35;
global uniform float night;
global uniform float indoor;
global uniform float wetness;
varying vec3 world;
varying vec3 facing;

float h(float n) { return fract(sin(n * 127.1) * 43758.5453); }
void vertex() {
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	facing = normalize(mat3(MODEL_MATRIX) * NORMAL);
}
// Distance outside the opening (negative inside).
float hole(vec2 p, vec2 half_size, float lo) {
	vec2 q = vec2(abs(p.x) - half_size.x, abs(p.y - lo - half_size.y) - half_size.y);
	float d = max(q.x, q.y);
	if (head == 1) {
		float spring = lo + half_size.y * 2.0 - half_size.x;
		if (p.y > spring) d = length(vec2(p.x, p.y - spring)) - half_size.x;
	}
	return d;
}
void fragment() {
	vec2 cell = floor(UV);
	vec2 size = max(COLOR.gb * 10.0, vec2(0.5));
	vec2 p = vec2((fract(UV.x) - 0.5) * size.x, fract(UV.y) * size.y);
	float seed = floor(COLOR.r * 255.0 + 0.5);
	float id = seed * 7.0 + cell.x * 13.0 + cell.y * 57.0;
	float px = max(fwidth(UV.x) * size.x, fwidth(UV.y) * size.y);     // metres per pixel
	vec3 v = normalize(-VIEW);
	vec3 d = vec3(dot(v, TANGENT), dot(v, BINORMAL), max(dot(v, -NORMAL), 0.06));
	// Wall
	float along = dot(world, normalize(vec3(facing.z, 0.0, -facing.x)));
	vec2 uv = vec2(along, -world.y) / tile;
	vec3 c = texture(colour, uv).rgb;
	vec3 r = texture(rough_ao, uv).rgb;
	vec3 m = texture(macro, vec2(world.x + world.z, -world.y) / 23.0).rgb;
	vec3 wall = mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, saturation) * tint * (0.90 + 0.2 * h(seed + 3.0));
	vec3 stone = trim * (0.75 + 0.5 * dot(c, vec3(0.3, 0.6, 0.1)));
	float grime = 1.0 + (m.r - 0.5) * dirt * 2.2;
	vec3 col = wall;
	float rough = clamp(r.g, 0.5, 1.0);
	float metal = 0.0;
	vec3 glow = vec3(0.0);
	vec3 n = NORMAL;
	vec2 hs; float lo;
	if (shop) {
		hs = vec2(size.x * 0.5 - 0.28, (size.y - 1.15) * 0.5); lo = 0.12;
	} else {
		float shrink = head == 1 ? 1.0 : 1.0 - 0.07 * min(cell.y, 4.0);      // upper floors have shorter windows
		hs = vec2(min(window.x, size.x - 0.12) * 0.5, min(window.y * shrink, size.y - window.z - 0.1) * 0.5); lo = window.z;
	}
	float deep = shop ? 0.35 : window.w;
	float s = hole(p, hs, lo);
	float shade = 1.0;
	if (s > 0.0) {
		if (shop) {
			float pk = h(id + 4.0) * 9.0;
			vec3 paint = pk < 2.5 ? vec3(0.018, 0.02, 0.022) : pk < 3.5 ? vec3(0.02, 0.05, 0.045) : pk < 4.5 ? vec3(0.02, 0.035, 0.08) : pk < 5.3 ? vec3(0.13, 0.02, 0.025) : pk < 6.2 ? vec3(0.62, 0.60, 0.54) : pk < 7.0 ? vec3(0.17, 0.23, 0.20) : pk < 8.0 ? vec3(0.07, 0.075, 0.08) : vec3(0.32, 0.27, 0.20);
			float top = lo + hs.y * 2.0;
			if (p.y > top + 0.03 && p.y < top + 0.72 && abs(p.x) < hs.x) {
				col = paint; rough = 0.45;
				// The shop's name.
				float tall = min(0.60, hs.x * 2.0 / 8.2);
				vec2 t2 = vec2(p.x / (tall * 8.0), -(p.y - top - 0.375) / tall) + 0.5;
				float nm = mod(floor(COLOR.r * 255.0 + 0.5), 64.0)      /* chosen by tools/centre.py so that no name comes up twice nearby */;
				float letters = 0.0;
				if (all(greaterThan(t2, vec2(0.01))) && all(lessThan(t2, vec2(0.99)))) letters = textureGrad(names, (vec2(mod(nm, 4.0), floor(nm / 4.0)) + t2) / vec2(4.0, 16.0), dFdx(UV) * size / (tall * vec2(32.0, -16.0)), dFdy(UV) * size / (tall * vec2(32.0, -16.0))).r;
				float bright = dot(paint, vec3(0.333));
				vec3 ink = bright > 0.3 ? vec3(0.03, 0.035, 0.04) : h(id + 12.0) > 0.6 ? vec3(0.72, 0.52, 0.22) : vec3(0.85, 0.84, 0.80);
				col = mix(col, ink, letters); glow = ink * letters * (bright > 0.3 ? 0.0 : 0.08 + night * 1.0) + paint * night * 0.35;
				// Moulding round the board, and the shadow under its lip.
				float rim = min(min(p.y - top - 0.03, top + 0.72 - p.y), hs.x - abs(p.x));
				col *= 1.0 + 0.5 * smoothstep(0.012 + px, 0.0, abs(rim - 0.045)); shade *= mix(0.72, 1.0, smoothstep(0.0, 0.12, top + 0.72 - p.y));
			} else { col = stone; }
			if (p.y > size.y - 0.2) col = stone * 1.1;
			shade *= 1.0 - 0.45 * smoothstep(0.14, 0.0, size.y - 0.2 - p.y) * step(p.y, size.y - 0.2);
		} else {
			float top = lo + hs.y * 2.0;
			bool ped = head == 2 && cell.y < 0.5;
			if (s < surround) { col = stone; n = normalize(n + (abs(p.x) > hs.x ? sign(p.x) * TANGENT : BINORMAL * 0.7) * smoothstep(0.6, 1.0, s / surround) * 0.5); }
			if (surround > 0.01 && p.y < lo && p.y > lo - 0.16 && abs(p.x) < hs.x + 0.24) { col = stone * 1.12; }
			if (surround > 0.01 && p.y < lo - 0.16 && p.y > lo - 0.34 && abs(p.x) < hs.x + 0.24) shade *= 0.72;
			if (ped) {
				float tri = (top + 0.62 - p.y) - abs(p.x) * 0.52 / (hs.x + 0.3) - 0.0;
				if (p.y > top + 0.12 && abs(p.x) < hs.x + 0.34) {
					if (mod(cell.x, 2.0) > 0.5) tri = sqrt(max(0.0, 1.0 - pow(p.x / (hs.x + 0.34), 2.0))) * 0.5 - (p.y - top - 0.12);
					if (tri > 0.0) { col = stone * (tri < 0.12 || p.y < top + 0.24 ? 1.15 : 0.74); }
					else if (tri > -0.02) shade *= 0.8;
				}
			}
			if (pilaster > 0.01 && size.x * 0.5 - abs(p.x) < pilaster * 0.5) {
				float e = (size.x * 0.5 - abs(p.x)) / (pilaster * 0.5);
				col = stone * 1.03; n = normalize(n - sign(p.x) * TANGENT * smoothstep(0.75, 1.0, e) * 0.6);
				if (p.y > size.y - 0.55) col = stone * (0.85 + 0.25 * step(0.5, fract(p.y * 7.0)));
			} else if (pilaster > 0.01 && size.x * 0.5 - abs(p.x) < pilaster * 0.5 + 0.10) shade *= 0.8;
			if (band > 0.01 && p.y < band) col = stone * 1.08;
			if (band > 0.01 && p.y > size.y - 0.14) shade *= mix(1.0, 0.62, smoothstep(size.y - 0.14, size.y, p.y));
		}
		col *= grime * shade;
	} else {
		vec2 q = p + d.xy / d.z * deep;
		float t = hole(q, hs, lo);
		float side = smoothstep(px, -px, t);
		vec3 reveal = wall * 0.5;
		// Frame and bars
		float w = shop ? 0.05 : 0.065;
		float f = step(-w, t);
		float k = shop ? max(1.0, floor(size.x / 1.7)) : bars + 1.0;
		float gx = abs(fract((q.x + hs.x) / (hs.x * 2.0) * k + 0.5) - 0.5) / k * hs.x * 2.0;
		f = max(f, smoothstep(0.03 + px, 0.03, gx) * step(0.5, k - 1.0));
		float cb = shop ? 0.82 : crossbar;
		if (cb > 0.0) f = max(f, smoothstep(0.03 + px, 0.03, abs(q.y - lo - hs.y * 2.0 * cb)));
		bool riser = shop && q.y < lo + 0.38;
		if (riser) f = 1.0;
		// The room behind
		float dep = shop ? 5.0 : 4.0;
		vec2 far = (step(vec2(0.0), d.xy) * 2.0 - 1.0) * vec2(size.x * 0.5, size.y * 0.5) - (q - vec2(0.0, size.y * 0.5));
		vec2 tx = far / (abs(d.xy) + 1e-3) * (step(vec2(0.0), d.xy) * 2.0 - 1.0);
		float tz = dep / d.z, tt = min(min(tx.x, tx.y), tz);
		vec3 e3 = vec3(q, 0.0) + d * tt;
		vec3 room = mix(vec3(0.68, 0.66, 0.62), vec3(0.45, 0.5, 0.54), h(id + 1.0));
		if (tt == tz) { if (e3.y < 0.9 + h(floor(e3.x / 0.8) + id) * 1.3) room = mix(vec3(0.16, 0.13, 0.11), vec3(0.5, 0.4, 0.33), h(floor(e3.x / 0.8) * 3.0 + id)); }
		else if (tt == tx.y) room = d.y > 0.0 ? vec3(0.85) : vec3(0.25, 0.22, 0.2);
		else room *= 0.85;
		room *= mix(1.0, 0.45, clamp(e3.z / dep, 0.0, 1.0));
		if (shop && tz < 1e4) {
			// The window display: things on stands just inside, a backdrop in some, and posters on the glass.
			vec2 w2 = q + d.xy / d.z * 0.55;
			float each = floor((w2.x + hs.x) / 0.62), fx = fract((w2.x + hs.x) / 0.62) - 0.5, tallness = 0.75 + 1.0 * h(each * 3.0 + id + 31.0);
			vec3 hue = mix(vec3(0.08 + 0.7 * h(each + id + 32.0)), 0.10 + 0.6 * vec3(h(each + id + 32.0), h(each + id + 33.0) * 0.7, h(each + id + 34.0) * 0.8), 0.6);
			float kind = h(id + 35.0);
			if (kind < 0.35) {      // clothes on stands
				float body = w2.y < tallness * 0.5 + 0.35 ? 0.03 : w2.y < tallness * 0.5 + 1.05 ? 0.17 + 0.06 * sin((w2.y - tallness * 0.5) * 7.0) : 0.0;
				float headd = length(vec2(fx * 0.62, w2.y - tallness * 0.5 - 1.17));
				if (abs(fx * 0.62) < body && h(each + id) > 0.25) room = hue * 0.8; else if (headd < 0.09 && h(each + id) > 0.25) room = vec3(0.72, 0.66, 0.6);
			} else if (kind < 0.75) {      // shelves of goods
				float sh = floor(w2.y / 0.42), sx = floor((w2.x + hs.x) / 0.17);
				float hh = 0.10 + 0.24 * h(sx + sh * 7.0 + id);
				if (w2.y < 1.75 + 0.42 * floor(h(id + 36.0) * 2.0) && w2.y > 0.42) {
					if (fract(w2.y / 0.42) < 0.07) room = vec3(0.45, 0.36, 0.26);
					else if (fract(w2.y / 0.42) * 0.42 < hh && fract((w2.x + hs.x) / 0.17) > 0.14) { float g1 = h(sx + sh * 9.0 + id + 41.0); room = mix(vec3(0.15 + 0.6 * g1), vec3(0.2 + 0.6 * h(sx + id + 42.0), 0.18 + 0.4 * g1, 0.12 + 0.35 * h(sh + id + 43.0)), 0.55); }
				}
			} else if (w2.y < 1.0 && w2.y > 0.3) room = mix(vec3(0.35, 0.27, 0.2), hue, step(0.8, w2.y));      // tables
			if (h(id + 37.0) > 0.62) {      // poster
				vec2 b = abs(q - vec2((h(id + 38.0) - 0.5) * hs.x * 1.3, 1.45)) - vec2(0.32, 0.46);
				if (max(b.x, b.y) < 0.0) { room = max(b.x, b.y) > -0.03 ? vec3(0.8) : mix(vec3(0.8, 0.12, 0.1), vec3(0.95, 0.75, 0.2), step(0.5, h(id + 39.0))); if (abs(b.y + 0.40) < 0.09 || abs(b.y + 0.2) < 0.03) room = vec3(0.92); }
			}
		}
		if (!shop) {
			if (h(id + 5.0) > 0.55 && q.y > lo + hs.y * 2.0 * (0.25 + 0.7 * h(id + 6.0))) room = vec3(0.62, 0.61, 0.58);
			else if (h(id + 7.0) > 0.7 && hs.x - abs(q.x) < hs.x * 0.3) room = vec3(0.5, 0.49, 0.47);
		}
		float on = step(1.0 - (shop ? 0.9 : lit), h(id + 9.0));
		vec3 lamp = mix(vec3(1.0, 0.74, 0.45), vec3(0.95, 0.96, 1.0), step(0.62, h(id + 11.0)));
		vec3 em = room * indoor * (shop ? 1.0 : 0.5) + room * lamp * on * (night * (shop ? 0.9 : 0.55) + (shop ? 0.18 : 0.0));
		vec3 fr = shop ? (h(id + 14.0) > 0.45 ? vec3(0.02, 0.022, 0.025) : frame * 0.8) : frame;
		col = mix(glass * 0.13, fr, f);
		metal = 1.0 - f; rough = mix(0.05, 0.5, f);
		glow = em * glass * (1.0 - f) * 0.85 * side;
		n = normalize(NORMAL + (TANGENT * (h(id + 21.0) - 0.5) + BINORMAL * (h(id + 22.0) - 0.5)) * 0.014 * (1.0 - f));
		col = mix(reveal, col, side); metal *= side; rough = mix(0.9, rough, side);
		// Shadow of the head and jambs on the frame.
		col *= mix(0.65, 1.0, smoothstep(0.0, deep * 1.2, -s));
	}
	ALBEDO = col * mix(1.0, 0.7, wetness * 0.5 * (1.0 - metal));
	METALLIC = metal;
	ROUGHNESS = clamp(rough * mix(1.0, 0.7, wetness), 0.04, 1.0);
	EMISSION = glow;
	NORMAL = n;
}
