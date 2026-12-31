shader_type spatial;
// The Tyne: brown-green tidal water, slow swell and wind ripples.
uniform sampler2D ripples : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform vec3 colour : source_color = vec3(0.105, 0.115, 0.085);
global uniform float wetness;
varying vec3 world;
void vertex() { world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }
void fragment() {
	vec2 p = world.xz; float t = TIME;
	vec3 a = texture(ripples, p / 9.0 + vec2(t * 0.012, t * 0.007)).rgb;
	vec3 b = texture(ripples, p.yx / 23.0 - vec2(t * 0.008, t * 0.004)).rgb;
	vec3 c = texture(ripples, p / 61.0 + vec2(t * 0.004, -t * 0.002)).rgb;
	vec2 n = (a.xy + b.xy + c.xy - 1.5) * vec2(1.0, -1.0);
	float far = clamp(length(VERTEX) / 400.0, 0.0, 1.0);
	n *= mix(0.42, 0.20, far) * (1.0 + wetness * 0.5);
	NORMAL = normalize((VIEW_MATRIX * vec4(n.x, 1.0, n.y, 0.0)).xyz);
	ALBEDO = colour * (0.85 + 0.4 * c.z * c.x);
	ROUGHNESS = mix(0.04, 0.14, far);
	SPECULAR = 0.5;
}
