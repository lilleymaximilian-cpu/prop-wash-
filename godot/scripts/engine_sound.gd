extends AudioStreamPlayer
## Flat-six engine, tyres and wind, made as you drive.

var car: Car
var _phase := 0.0
var _revs := 900.0
var _load := 0.0
var _slide := 0.0
var _wind := 0.0
var _hit := 0.0
var _beat := 0.0
var _low := 0.0
var _low2 := 0.0
var _band := 0.0
const RATE := 22050.0

func _ready() -> void:
	var g := AudioStreamGenerator.new()
	g.mix_rate = RATE
	g.buffer_length = 0.08
	stream = g
	volume_db = -9.0
	play()

func _process(_dt: float) -> void:
	var p := get_stream_playback() as AudioStreamGeneratorPlayback
	if p == null or car == null:
		return
	var n := p.get_frames_available()
	var out := PackedVector2Array()
	out.resize(n)
	var want_load := car.throttle if car.gear > 0 else car.brake
	var want_slide := car.slide
	var want_wind := clampf(absf(car.speed) / 70.0, 0.0, 1.0)
	if car.knock > _hit:      # a dull thump
		_hit = car.knock
		_beat = 0.0
	for i in n:
		_revs += (car.revs - _revs) * 0.0016
		_load += (want_load - _load) * 0.0012
		_slide += (want_slide - _slide) * 0.0008
		_wind += (want_wind - _wind) * 0.0005
		_phase = fmod(_phase + _revs / 120.0 / RATE, 1.0)      # one turn of the camshaft
		var a := _phase * TAU
		# Three firings a turn, with the uneven beat of two banks of three.
		var s := sin(a * 6.0) * 0.50 + sin(a * 3.0 + 0.6) * 0.34 + sin(a * 12.0 + 0.3) * 0.24 + sin(a * 9.0) * 0.16 + sin(a * 18.0 + 1.1) * 0.14 * _load + sin(a * 1.5) * 0.12
		s = tanh(s * (1.1 + 2.2 * _load)) * (0.16 + 0.26 * _load + 0.12 * _revs / 9000.0)
		var r := randf() * 2.0 - 1.0
		_low += (r - _low) * 0.09
		_band += (r - _band) * 0.35
		_low2 += (_band - _low - _low2) * 0.5
		s += _low * _wind * 0.45 + _low2 * _slide * 0.30 + sin(a * 0.0 + _band * 2.0) * _slide * 0.05
		_hit *= 0.99965
		_beat += 1.0 / RATE
		s += (sin(TAU * (48.0 * _beat + 3.0 * (1.0 - exp(-_beat * 30.0)))) * 0.75 + _band * 0.5 * exp(-_beat * 45.0)) * _hit
		out[i] = Vector2(s, s)
	if n > 0:
		p.push_buffer(out)
