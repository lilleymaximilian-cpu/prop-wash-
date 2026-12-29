shader_type spatial;
// Stone, brick, paving, metal: one tiling texture, broken up by large-scale dirt, and able to get wet.
uniform sampler2D colour : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D bumps : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D rough_ao : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D macro : filter_linear_mipmap, repeat_enable;
uniform float tile = 2.0;
uniform vec3 tint : source_color = vec3(1.0);
uniform float saturation = 1.0;
uniform float rough_scale = 1.0;
uniform float metal = 0.0;
uniform float bump = 1.0;
uniform float dirt = 0.25;
uniform bool ground = false;
global uniform float wetness;
global uniform float night;
varying vec3 world;
varying vec3 facing;

void vertex() {
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	facing = normalize(mat3(MODEL_MATRIX) * NORMAL);
}

void fragment() {
	vec2 uv = UV / tile;
	vec3 c = texture(colour, uv).rgb;
	vec3 r = texture(rough_ao, uv).rgb;
	vec2 far = facing.y > 0.7 ? world.xz : vec2(world.x + world.z, -world.y);
	vec3 m = texture(macro, far / 23.0).rgb * 0.6 + texture(macro, far / 71.0).gbr * 0.4;
	c = mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, saturation) * tint * COLOR.rgb;
	c *= 1.0 + (m.r - 0.5) * dirt * 2.2;
	float rough = r.g * rough_scale + (m.g - 0.5) * 0.15;
	vec3 n = texture(bumps, uv).rgb;
	float up = smoothstep(0.4, 0.95, facing.y);
	float w = wetness * mix(0.45, 1.0, up);
	float puddle = ground ? wetness * up * smoothstep(0.54, 0.62, m.b + (0.5 - r.r) * 0.15) : 0.0;
	c *= mix(1.0, 0.55, w * (1.0 - metal));
	rough = mix(rough, rough * 0.45, w);
	rough = mix(rough, 0.03, puddle);
	n = mix(n, vec3(0.5, 0.5, 1.0), puddle * 0.95);
	ALBEDO = c;
	if (ground) EMISSION = c * vec3(1.0, 0.80, 0.58) * 0.07 * night;      // the light that spills from windows and distant lamps
	METALLIC = metal;
	ROUGHNESS = clamp(rough, 0.03, 1.0);
	SPECULAR = 0.5;
	AO = r.r;
	AO_LIGHT_AFFECT = 0.3;
	NORMAL_MAP = n;
	NORMAL_MAP_DEPTH = bump;
}
