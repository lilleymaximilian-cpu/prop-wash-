// Works out the light in the bank by following rays round it. See run.sh.
// in: scene.bin (export.ts). out: light.bin, light.pgm (four grey planes, 2 by 2), seen.ppm.
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <functional>
#include <string>
#include <thread>
#include <vector>
using namespace std;
struct V { float x = 0, y = 0, z = 0; };
static V operator+(V a, V b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
static V operator-(V a, V b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
static V operator*(V a, float k) { return {a.x * k, a.y * k, a.z * k}; }
static V operator*(V a, V b) { return {a.x * b.x, a.y * b.y, a.z * b.z}; }
static float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static V cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
static float len(V a) { return sqrtf(dot(a, a)); }
static V norm(V a) { float l = len(a); return l > 0 ? a * (1 / l) : a; }
static float lum(V c) { return c.x * 0.2126f + c.y * 0.7152f + c.z * 0.0722f; }
struct Rng { uint64_t s; float operator()() { s ^= s << 13; s ^= s >> 7; s ^= s << 17; return (s >> 40) * (1.0f / 16777216.0f); } };
static uint64_t seedOf(uint64_t i) { i += 0x9e3779b97f4a7c15ull; i = (i ^ (i >> 30)) * 0xbf58476d1ce4e5b9ull; i = (i ^ (i >> 27)) * 0x94d049bb133111ebull; return (i ^ (i >> 31)) | 1; }

enum { STILL, LOOSE, DOOR, GHOST, OUTSIDE };
enum { F_FIXED = 1, F_CASTS = 2, F_BULB = 4 };
struct Tri { V a, e1, e2; V alb; uint32_t flags; int skin; };
struct Shape { uint32_t how = 0, out = 0, nv = 0, nt = 0; vector<V> p, n, c; vector<uint32_t> ix; };
struct Lamp { V at; float r; V to; float tight, power, warm; };

static vector<Tri> tris;
struct Node { V lo, hi; int left, count; };
static vector<Node> nodes;
static vector<int> order_;
static float& ax(V& v, int k) { return k == 0 ? v.x : k == 1 ? v.y : v.z; }
static float axc(const V& v, int k) { return k == 0 ? v.x : k == 1 ? v.y : v.z; }
static void grow(V& lo, V& hi, V p) { lo = {min(lo.x, p.x), min(lo.y, p.y), min(lo.z, p.z)}; hi = {max(hi.x, p.x), max(hi.y, p.y), max(hi.z, p.z)}; }
static void build(int id, int from, int n) {
  V lo{1e9, 1e9, 1e9}, hi{-1e9, -1e9, -1e9}, cl = lo, ch = hi;
  for (int i = from; i < from + n; i++) { const Tri& t = tris[order_[i]]; V b = t.a + t.e1, c = t.a + t.e2; grow(lo, hi, t.a); grow(lo, hi, b); grow(lo, hi, c); grow(cl, ch, (t.a + b + c) * (1 / 3.f)); }
  nodes[id].lo = lo; nodes[id].hi = hi;
  if (n <= 4) { nodes[id].left = from; nodes[id].count = n; return; }
  int bk = -1, bs = 0; float best = 1e30f;
  const int BIN = 16;
  for (int k = 0; k < 3; k++) {
    float c0 = axc(cl, k), c1 = axc(ch, k);
    if (c1 - c0 < 1e-5f) continue;
    V bl[BIN], bh[BIN]; int bn[BIN] = {};
    for (int i = 0; i < BIN; i++) { bl[i] = {1e9, 1e9, 1e9}; bh[i] = {-1e9, -1e9, -1e9}; }
    for (int i = from; i < from + n; i++) { const Tri& t = tris[order_[i]]; V b = t.a + t.e1, c = t.a + t.e2; V m = (t.a + b + c) * (1 / 3.f); int q = min(BIN - 1, int((axc(m, k) - c0) / (c1 - c0) * BIN)); bn[q]++; grow(bl[q], bh[q], t.a); grow(bl[q], bh[q], b); grow(bl[q], bh[q], c); }
    auto area = [](V l, V h) { V d = h - l; return d.x * d.y + d.y * d.z + d.z * d.x; };
    float right[BIN]; V l{1e9, 1e9, 1e9}, h{-1e9, -1e9, -1e9}; int cnt = 0;
    for (int i = BIN - 1; i > 0; i--) { if (bn[i]) { grow(l, h, bl[i]); grow(l, h, bh[i]); } cnt += bn[i]; right[i] = cnt ? area(l, h) * cnt : 0; }
    l = {1e9, 1e9, 1e9}; h = {-1e9, -1e9, -1e9}; cnt = 0;
    for (int i = 0; i < BIN - 1; i++) { if (bn[i]) { grow(l, h, bl[i]); grow(l, h, bh[i]); } cnt += bn[i]; if (!cnt || cnt == n) continue; float cost = area(l, h) * cnt + right[i + 1]; if (cost < best) { best = cost; bk = k; bs = i; } }
  }
  int mid;
  if (bk < 0) mid = from + n / 2;
  else {
    float c0 = axc(cl, bk), c1 = axc(ch, bk);
    mid = int(partition(order_.begin() + from, order_.begin() + from + n, [&](int i) { const Tri& t = tris[i]; V m = (t.a + (t.a + t.e1) + (t.a + t.e2)) * (1 / 3.f); return min(BIN - 1, int((axc(m, bk) - c0) / (c1 - c0) * BIN)) <= bs; }) - order_.begin());
    if (mid == from || mid == from + n) mid = from + n / 2;
  }
  int l = int(nodes.size()); nodes.push_back({}); nodes.push_back({});
  nodes[id].left = l; nodes[id].count = 0;
  build(l, from, mid - from); build(l + 1, mid, from + n - mid);
}
struct Hit { float t; int tri; bool back; };
static bool trace(V o, V d, float tmax, uint32_t mask, Hit& hit, bool any, int self = -1) {
  V inv{1 / (fabsf(d.x) < 1e-9f ? 1e-9f : d.x), 1 / (fabsf(d.y) < 1e-9f ? 1e-9f : d.y), 1 / (fabsf(d.z) < 1e-9f ? 1e-9f : d.z)};
  int stack[64], sp = 0; stack[sp++] = 0; hit.t = tmax; hit.tri = -1;
  while (sp) {
    const Node& n = nodes[stack[--sp]];
    float x0 = (n.lo.x - o.x) * inv.x, x1 = (n.hi.x - o.x) * inv.x, y0 = (n.lo.y - o.y) * inv.y, y1 = (n.hi.y - o.y) * inv.y, z0 = (n.lo.z - o.z) * inv.z, z1 = (n.hi.z - o.z) * inv.z;
    float t0 = max(max(min(x0, x1), min(y0, y1)), max(min(z0, z1), 0.f)), t1 = min(min(max(x0, x1), max(y0, y1)), min(max(z0, z1), hit.t));
    if (t0 > t1) continue;
    if (n.count) {
      for (int i = n.left; i < n.left + n.count; i++) {
        const Tri& t = tris[order_[i]];
        if (!(t.flags & mask) && t.skin != self) continue;
        V p = cross(d, t.e2); float det = dot(t.e1, p);
        if (fabsf(det) < 1e-10f) continue;
        float f = 1 / det; V s = o - t.a; float u = f * dot(s, p);
        if (u < -1e-6f || u > 1.000001f) continue;
        V q = cross(s, t.e1); float v = f * dot(d, q);
        if (v < -1e-6f || u + v > 1.000001f) continue;
        float tt = f * dot(t.e2, q);
        if (tt > 1e-4f && tt < hit.t) { hit.t = tt; hit.tri = order_[i]; hit.back = det < 0; if (any) return true; }
      }
    } else { stack[sp++] = n.left; stack[sp++] = n.left + 1; }
  }
  return hit.tri >= 0;
}
static V around(V n, float a, float b) { // cosine-weighted
  float r = sqrtf(a), ph = 6.2831853f * b; V t = norm(fabsf(n.y) < 0.9f ? cross(n, {0, 1, 0}) : cross(n, {1, 0, 0})), u = cross(n, t);
  return norm(t * (r * cosf(ph)) + u * (r * sinf(ph)) + n * sqrtf(max(0.f, 1 - a)));
}
static vector<Lamp> lamps[2];
static V tint(float w) { V a{0.86f, 0.96f, 1.12f}, b{1.13f, 0.97f, 0.75f}; return a + (b - a) * w; }
static const float EL = 38 * 3.14159265f / 180;
static const V SUN = {0.6428f * cosf(EL), sinf(EL), -0.7660f * cosf(EL)};
static bool outdoors(V p) { return fabsf(p.x) > 14.9f || fabsf(p.z) > 10.4f || p.y > 7.95f; }
/** One lamp, picked by how much it's likely to give: `pick` 0..1 (evenly spread over the rays from one spot). `soft`: how near a lamp counts as nearer still (bounced light uses more, or the odd ray that lands beside one leaves a blotch). */
static V fromLamps(V p, V n, bool out, Rng& rnd, float pick, float soft = 0.02f) {
  const vector<Lamp>& L = lamps[out];
  float w[256]; float sum = 0;
  for (size_t i = 0; i < L.size(); i++) {
    const Lamp& l = L[i]; V d = l.at - p; float d2 = max(dot(d, d), soft); float inv = 1 / sqrtf(d2); float c = dot(d, n) * inv; w[i] = 0;
    if ((l.at.y < 0.6f) != (p.y < 0.75f) && !out && fabsf(p.x - 8) > 4) continue; // (a floor between them)
    if (c < -0.3f) continue;
    float cone = l.tight > 0 ? powf(max(0.f, -dot(d, l.to) * inv), l.tight) : 1;
    w[i] = l.power * cone / d2 * max(c, 0.05f); sum += w[i];
  }
  if (sum < 1e-6f) return {};
  float k = pick * sum; size_t i = 0;
  for (; i + 1 < L.size(); i++) { k -= w[i]; if (k <= 0 && w[i] > 0) break; }
  if (w[i] <= 0) return {};
  const Lamp& l = L[i];
  V j; do j = {rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1}; while (dot(j, j) > 1);
  V to = l.at + j * l.r, d = to - p; float dist = len(d); d = d * (1 / dist); float c = dot(d, n);
  if (c <= 0) return {};
  Hit h; if (trace(p, d, max(0.01f, dist - 0.03f), F_CASTS, h, true)) return {};
  float cone = l.tight > 0 ? powf(max(0.f, -dot(d, l.to)), l.tight) : 1;
  return tint(l.warm) * (l.power * cone * c / max(dist * dist, soft) * sum / w[i]);
}
struct Light { V near, far; float sky = 0, sun = 0; float bad = 0; };
static Light gather(V p, V n, int spp, Rng& rnd, bool out) {
  Light r; int g = max(1, int(sqrtf(float(spp)))); int N = g * g;
  for (int s = 0; s < N; s++) {
    r.near = r.near + fromLamps(p, n, out, rnd, (s + rnd()) / N);
    { float c = dot(SUN, n); if (c > 0) { V d = norm(SUN + V{rnd() - .5f, rnd() - .5f, rnd() - .5f} * 0.02f); Hit h; if (!trace(p, d, 1e9, F_CASTS, h, true) && p.y > 0) r.sun += c; } }
    V at = p, nn = n, thru{1, 1, 1};
    for (int b = 0; b < 4; b++) {
      float u = rnd(), v = rnd(); if (b == 0) { u = (s % g + u) / g; v = (s / g + v) / g; }
      V d = around(nn, u, v); Hit h;
      if (!trace(at, d, 1e9, F_CASTS, h, false)) { if (at.y > -0.05f || d.y > 0) r.sky += lum(thru) * (d.y > 0 ? 0.8f + 0.3f * d.y : 0.32f); break; }
      if (out && d.y < 0 && outdoors(at) && at.y > 0 && at.y + d.y * h.t < -0.1f) { r.sky += lum(thru) * 0.32f; break; }
      if (b == 0 && h.t < 0.012f) r.bad += 0.6f; /* (shut up against something) */
      if (h.back) { if (b == 0) r.bad += 1; break; }
      const Tri& t = tris[h.tri]; V q = at + d * h.t, tn = norm(cross(t.e1, t.e2));
      thru = thru * t.alb; q = q + tn * 0.003f;
      if (b > 1) { float k = max(thru.x, max(thru.y, thru.z)); if (rnd() > k) break; thru = thru * (1 / k); }
      { V l = thru * fromLamps(q, tn, outdoors(q), rnd, rnd(), 0.3f); float m = max(l.x, max(l.y, l.z)); r.far = r.far + (m > 4 ? l * (4 / m) : l); }
      { float c = dot(SUN, tn); Hit k; if (c > 0 && q.y > 0 && !trace(q, SUN, 1e9, F_CASTS, k, true)) { if (outdoors(q)) r.sky += lum(thru) * c * 0.5f; else r.sun += lum(thru) * c; } }
      at = q; nn = tn;
    }
  }
  float k = 1.f / N; r.near = r.near * k; r.far = r.far * k; r.sky *= k; r.sun *= k; r.bad *= k; return r;
}
static const auto began = chrono::steady_clock::now();
static void spread(int n, const function<void(int)>& f, const char* what) {
  atomic<int> next{0}; vector<thread> ts; int T = max(1u, thread::hardware_concurrency());
  for (int t = 0; t < T; t++) ts.emplace_back([&] { for (int i; (i = next.fetch_add(64)) < n;) { for (int k = i; k < min(n, i + 64); k++) f(k); } });
  for (auto& t : ts) t.join();
  fprintf(stderr, "%6.1f s  %s: %d\n", chrono::duration<double>(chrono::steady_clock::now() - began).count(), what, n);
}
static uint8_t enc(float v) { return uint8_t(min(255.f, max(0.f, sqrtf(max(v, 0.f) / 4) * 255 + 0.5f))); }
static float warmth(V c) { float R = c.z > 1e-6f ? c.x / c.z : 1.5f; float t = (R * 1.12f - 0.86f) / (0.27f + R * 0.37f); return min(1.f, max(0.f, t)); }
static float freeSky(V n) { return 0.5f * (1 + n.y) * 0.98f + 0.32f * 0.5f * (1 - n.y); }
struct Quad { int skin; uint32_t v0; V o, eu, ev, n; float lu, lv; int w, h, x, y; bool out; };

int main(int argc, char** argv) {
  string dir = argv[1]; int spp = argc > 2 ? atoi(argv[2]) : 144; float scale = argc > 3 ? atof(argv[3]) : 1;
  FILE* f = fopen((dir + "/scene.bin").c_str(), "rb"); if (!f) return 1;
  auto u = [&] { uint32_t v; if (fread(&v, 4, 1, f) != 1) exit(2); return v; };
  auto vs = [&](vector<V>& v, uint32_t n) { v.resize(n); if (fread(v.data(), 12, n, f) != n) exit(2); };
  auto shape = [&](Shape& s) { s.nv = u(); s.nt = u(); vs(s.p, s.nv); vs(s.n, s.nv); vs(s.c, s.nv); s.ix.resize(s.nt * 3); if (fread(s.ix.data(), 4, s.nt * 3, f) != s.nt * 3) exit(2); };
  vector<Shape> skins(u());
  for (auto& s : skins) { s.how = u(); s.out = u(); shape(s); }
  vector<Shape> bulbs(u()); for (auto& s : bulbs) shape(s);
  for (auto& L : lamps) { L.resize(u()); for (auto& l : L) if (fread(&l, 40, 1, f) != 1) exit(2); }
  V probe[2]; if (fread(probe, 12, 2, f) != 2) exit(2); fclose(f);
  auto put = [&](const Shape& s, int id, uint32_t flags) { for (uint32_t i = 0; i < s.nt; i++) { V a = s.p[s.ix[i * 3]], b = s.p[s.ix[i * 3 + 1]], c = s.p[s.ix[i * 3 + 2]]; tris.push_back({a, b - a, c - a, s.c[s.ix[i * 3]], flags, id}); } };
  for (size_t i = 0; i < skins.size(); i++) put(skins[i], int(i), (skins[i].how == STILL || skins[i].how == OUTSIDE ? F_FIXED : 0) | (skins[i].how != GHOST ? F_CASTS : 0));
  for (auto& s : bulbs) put(s, -2, F_BULB);
  order_.resize(tris.size()); for (size_t i = 0; i < tris.size(); i++) order_[i] = int(i);
  nodes.reserve(tris.size() * 2); nodes.push_back({}); build(0, 0, int(tris.size()));

  // Which triangles can be seen at all, and which make up big flat faces.
  vector<vector<uint8_t>> keep(skins.size()); vector<Quad> quads; vector<pair<int, uint32_t>> all;
  for (size_t s = 0; s < skins.size(); s++) { keep[s].assign(skins[s].nt, 1); for (uint32_t t = 0; t < skins[s].nt; t++) all.push_back({int(s), t}); }
  spread(int(all.size()), [&](int i) {
    auto [s, t] = all[i]; const Shape& S = skins[s]; if (S.how == DOOR) return;
    V a = S.p[S.ix[t * 3]], b = S.p[S.ix[t * 3 + 1]], c = S.p[S.ix[t * 3 + 2]]; V n = cross(b - a, c - a); float area = len(n) / 2; if (area < 1e-9f) { keep[s][t] = 0; return; } n = norm(n);
    if (area > 0.15f) return; // (big ones stay: there may be a hair of a gap to see them through)
    Rng rnd{seedOf(i)}; int N = min(500, max(10, int(area / 0.03f)));
    for (int k = 0; k < N; k++) {
      float p = rnd(), q = rnd(); if (p + q > 1) { p = 1 - p; q = 1 - q; } if (k < 6) { p = k % 3 == 1 ? .96f : .02f; q = k % 3 == 2 ? .96f : .02f; }
      V at = a + (b - a) * p + (c - a) * q + n * 0.0015f;
      for (int r = 0; r < 14; r++) { Hit h; V d = r == 0 ? n : around(n, rnd(), rnd()); if (!trace(at, d, 1e9, F_FIXED, h, false, s)) { if (at.y < -0.02f) continue; return; } /* (under the ground) */ if (!h.back && h.t > 0.05f) return; }
    }
    keep[s][t] = 0;
  }, "triangles looked at");
  size_t gone = 0; for (auto& k : keep) for (auto v : k) gone += !v;
  fprintf(stderr, "never seen: %zu of %zu\n", gone, all.size());
  for (size_t s = 0; s < skins.size(); s++) {
    const Shape& S = skins[s];
    for (uint32_t t = 0; t + 1 < S.nt; t++) {
      const uint32_t* q = &S.ix[t * 3]; uint32_t v = q[0];
      if (!(q[1] == v + 2 && q[2] == v + 1 && q[3] == v + 2 && q[4] == v + 3 && q[5] == v + 1)) continue;
      V o = S.p[v], eu = S.p[v + 1] - o, ev = S.p[v + 2] - o; V d = S.p[v + 3] - o - eu - ev; float lu = len(eu), lv = len(ev);
      if (len(d) > 1e-3f || fabsf(dot(eu, ev)) > 1e-3f * lu * lv || max(lu, lv) < 0.55f || min(lu, lv) < 0.012f || (!keep[s][t] && !keep[s][t + 1])) { t++; continue; }
      bool out = S.out; float den = (out ? 5.f : S.p[v].y < 0.6f ? 13.f : 12.f) * scale;
      Quad k{int(s), v, o, eu, ev, S.n[v], lu, lv, max(2, int(ceilf(lu * den)) + 1), max(2, int(ceilf(lv * den)) + 1), 0, 0, out};
      if (lu < 0.1f) k.w = 2; if (lv < 0.1f) k.h = 2; k.w = min(k.w, 400); k.h = min(k.h, 400);
      quads.push_back(k); t++;
    }
  }
  // Shelves, tallest first.
  vector<int> by(quads.size()); for (size_t i = 0; i < by.size(); i++) by[i] = int(i);
  sort(by.begin(), by.end(), [&](int a, int b) { return quads[a].h != quads[b].h ? quads[a].h > quads[b].h : quads[a].w > quads[b].w; });
  int W = 1024, x = 1, y = 0, row = 0; // (0,0) means "no picture")
  for (int i : by) { Quad& q = quads[i]; if (x + q.w > W) { x = 0; y += row; row = 0; } q.x = x; q.y = y; x += q.w; row = max(row, q.h); }
  int H = (y + row + 15) / 16 * 16; fprintf(stderr, "%zu faces on %d x %d\n", quads.size(), W, H);
  struct Px { V near, far; float sky, sun; bool ok; };
  vector<Px> img(size_t(W) * H, Px{{}, {}, 0, 0, false}); vector<pair<int, int>> dots;
  for (size_t i = 0; i < quads.size(); i++) for (int k = 0; k < quads[i].w * quads[i].h; k++) dots.push_back({int(i), k});
  spread(int(dots.size()), [&](int i) {
    const Quad& q = quads[dots[i].first]; int px = dots[i].second % q.w, py = dots[i].second / q.w; Rng rnd{seedOf(i + 7777777)};
    float mu = min(0.02f, q.lu * 0.2f) / q.lu, mv = min(0.02f, q.lv * 0.2f) / q.lv; float a = float(px) / (q.w - 1), b = float(py) / (q.h - 1);
    V p = q.o + q.eu * min(1 - mu, max(mu, a)) + q.ev * min(1 - mv, max(mv, b)) + q.n * 0.004f;
    Light l = gather(p, q.n, spp, rnd, q.out); if (q.out) l.sky /= freeSky(q.n);
    img[size_t(q.y + py) * W + q.x + px] = {l.near, l.far, l.sky, l.sun, l.bad < 0.3f};
  }, "dots");
  // Under tiles, what shows is the joints between them: lit like the tops of the tiles, or they'd come out as black lines.
  vector<int> under; for (size_t i = 0; i < quads.size(); i++) { const Quad& q = quads[i]; int bad = 0; for (int b = 0; b < q.h; b++) for (int a = 0; a < q.w; a++) bad += !img[size_t(q.y + b) * W + q.x + a].ok; if ((q.lu * q.lv > 4 && bad * 2 > q.w * q.h) || (max(q.lu, q.lv) > 0.4f && bad == q.w * q.h)) for (int k = 0; k < q.w * q.h; k++) under.push_back(int(i)); }
  vector<int> nth(under.size()); for (size_t i = 1; i < under.size(); i++) nth[i] = under[i] == under[i - 1] ? nth[i - 1] + 1 : 0;
  spread(int(under.size()), [&](int i) {
    const Quad& q = quads[under[i]]; int px = nth[i] % q.w, py = nth[i] / q.w; Rng rnd{seedOf(i + 3333333)}; float a = min(0.998f, max(0.002f, float(px) / (q.w - 1))), b = min(0.998f, max(0.002f, float(py) / (q.h - 1)));
    Light l = gather(q.o + q.eu * a + q.ev * b + q.n * 0.03f, q.n, spp, rnd, q.out); if (q.out) l.sky /= freeSky(q.n);
    img[size_t(q.y + py) * W + q.x + px] = {l.near * 0.8f, l.far * 0.8f, l.sky * 0.8f, l.sun * 0.8f, l.bad < 0.3f};
  }, "joints");
  // Bounced light is soft: smooth the grain out of it. Then fill what's inside something from round about.
  vector<Px> done = img;
  spread(int(quads.size()), [&](int i) {
    const Quad& q = quads[i];
    auto at = [&](int a, int b) -> Px& { return img[size_t(q.y + b) * W + q.x + a]; };
    for (int b = 0; b < q.h; b++) for (int a = 0; a < q.w; a++) {
      const int R = 7; V far{}; float sky = 0, sw = 0, w = 0; V near{}; float nw = 0, sun = 0;
      for (int d = -R; d <= R; d++) for (int c = -R; c <= R; c++) { int m = a + c, n = b + d; if (m < 0 || n < 0 || m >= q.w || n >= q.h) continue; Px& s = at(m, n); if (!s.ok) continue; float k = expf(-(c * c + d * d) / 22.f); far = far + s.far * k; float k1 = expf(-(c * c + d * d) / 5.f); sky += s.sky * k1; sw += k1; w += k; float k2 = expf(-(c * c + d * d) / 0.55f); near = near + s.near * k2; sun += s.sun * k2; nw += k2; }
      if (w > 0 && nw > 0) done[size_t(q.y + b) * W + q.x + a] = {near * (1 / nw), far * (1 / w), sky / max(sw, 1e-6f), sun / nw, at(a, b).ok || nw > 0.3f};
    }
  }, "faces smoothed");
  img = done;
  // What's all shut in can only be glimpsed through a crack: lit like whatever's nearest in the open.
  struct Known { V p; Px d; }; vector<Known> known; vector<int> shut;
  for (size_t i = 0; i < quads.size(); i++) {
    const Quad& q = quads[i]; bool any = false; for (int k = 0; k < q.w * q.h; k++) any |= img[size_t(q.y + k / q.w) * W + q.x + k % q.w].ok;
    if (!any) { shut.push_back(int(i)); continue; }
    for (int b = 0; b < 3; b++) for (int a = 0; a < 3; a++) { const Px& d = img[size_t(q.y + b * (q.h - 1) / 2) * W + q.x + a * (q.w - 1) / 2]; if (d.ok) known.push_back({q.o + q.eu * (a * 0.5f) + q.ev * (b * 0.5f), d}); }
  }
  spread(int(shut.size()), [&](int i) {
    const Quad& q = quads[shut[i]];
    for (int b = 0; b < q.h; b++) for (int a = 0; a < q.w; a++) {
      V p = q.o + q.eu * (float(a) / max(1, q.w - 1)) + q.ev * (float(b) / max(1, q.h - 1)); float best = 1e9f; const Known* k = nullptr;
      for (auto& n : known) { V e = n.p - p; float l = dot(e, e); if (l < best) { best = l; k = &n; } }
      if (k) img[size_t(q.y + b) * W + q.x + a] = k->d;
    }
  }, "shut in");
  for (auto& q : quads) for (int pass = 0; pass < 40; pass++) {
    bool any = false; vector<pair<size_t, Px>> fix;
    for (int b = 0; b < q.h; b++) for (int a = 0; a < q.w; a++) { size_t i = size_t(q.y + b) * W + q.x + a; if (img[i].ok) continue; Px s{{}, {}, 0, 0, true}; int n = 0; for (auto [c, d] : {pair{1, 0}, {-1, 0}, {0, 1}, {0, -1}}) { int m = a + c, k = b + d; if (m < 0 || k < 0 || m >= q.w || k >= q.h) continue; Px& o = img[size_t(q.y + k) * W + q.x + m]; if (!o.ok) continue; s.near = s.near + o.near; s.far = s.far + o.far; s.sky += o.sky; s.sun += o.sun; n++; } if (n) { float k = 1.f / n; s.near = s.near * k; s.far = s.far * k; s.sky *= k; s.sun *= k; fix.push_back({i, s}); } else any = true; }
    for (auto& [i, s] : fix) img[i] = s; if (!any) break;
  }
  vector<uint8_t> g(size_t(W) * 2 * H * 2);
  for (int b = 0; b < H; b++) for (int a = 0; a < W; a++) { const Px& p = img[size_t(b) * W + a]; V c = p.near + p.far; uint8_t v[4] = {enc(lum(c)), uint8_t(warmth(c) * 255), enc(p.sky), enc(p.sun)}; for (int k = 0; k < 4; k++) g[(size_t(b) + (k >> 1) * H) * W * 2 + a + (k & 1) * W] = v[k]; }
  f = fopen((dir + "/light.pgm").c_str(), "wb"); fprintf(f, "P5\n%d %d\n255\n", W * 2, H * 2); fwrite(g.data(), 1, g.size(), f); fclose(f);

  // Everything small or round: light at the corners.
  vector<vector<uint8_t>> cor(skins.size()); vector<pair<int, uint32_t>> vsAll;
  for (size_t s = 0; s < skins.size(); s++) {
    cor[s].assign(skins[s].nv * 4, 0); vector<uint8_t> need(skins[s].nv, 0);
    for (uint32_t t = 0; t < skins[s].nt; t++) if (keep[s][t]) for (int k = 0; k < 3; k++) need[skins[s].ix[t * 3 + k]] = 1;
    for (auto& q : quads) if (q.skin == int(s)) for (int k = 0; k < 4; k++) need[q.v0 + k] = 0;
    for (uint32_t v = 0; v < skins[s].nv; v++) if (need[v]) vsAll.push_back({int(s), v});
  }
  vector<vector<V>> mid(skins.size());
  for (size_t s = 0; s < skins.size(); s++) { mid[s].assign(skins[s].nv, {}); vector<int> n(skins[s].nv, 0); for (uint32_t t = 0; t < skins[s].nt; t++) { const uint32_t* q = &skins[s].ix[t * 3]; V c = (skins[s].p[q[0]] + skins[s].p[q[1]] + skins[s].p[q[2]]) * (1 / 3.f); for (int k = 0; k < 3; k++) { mid[s][q[k]] = mid[s][q[k]] + c; n[q[k]]++; } } for (uint32_t v = 0; v < skins[s].nv; v++) if (n[v]) mid[s][v] = mid[s][v] * (1.f / n[v]); }
  spread(int(vsAll.size()), [&](int i) {
    auto [s, v] = vsAll[i]; const Shape& S = skins[s]; Rng rnd{seedOf(i + 99999999)}; /* (no neighbours to smooth with) */ V n = norm(S.n[v]); V d = mid[s][v] - S.p[v]; float l = len(d);
    Light best; best.bad = 2;
    for (float pull : {0.08f, 0.3f, 0.6f}) { V p = S.p[v] + d * (l > 0 ? max(pull, min(0.5f, 0.006f / l)) : 0) + n * 0.005f; Light r = gather(p, n, spp * 2, rnd, S.out); if (r.bad < best.bad) best = r; if (r.bad < 0.25f) break; }
    if (S.out) best.sky /= freeSky(n);
    V c = best.near + best.far; uint8_t* o = &cor[s][v * 4]; o[0] = enc(lum(c)); o[1] = uint8_t(warmth(c) * 255); o[2] = enc(best.sky); o[3] = enc(best.sun);
  }, "corners");

  f = fopen((dir + "/light.bin").c_str(), "wb"); auto w32 = [&](uint32_t v) { fwrite(&v, 4, 1, f); };
  w32(0x4b4e4142); w32(uint32_t(skins.size())); for (auto& s : skins) { w32(s.nv); w32(s.nt); } w32(W); w32(H);
  for (size_t s = 0; s < skins.size(); s++) {
    uint32_t n = 0; for (auto& q : quads) n += q.skin == int(s); w32(n);
    vector<uint8_t> bits((skins[s].nt + 31) / 32 * 4, 0); for (uint32_t t = 0; t < skins[s].nt; t++) if (keep[s][t]) bits[t >> 3] |= 1 << (t & 7); fwrite(bits.data(), 1, bits.size(), f);
    for (auto& q : quads) if (q.skin == int(s)) { w32(q.v0); w32(q.x); w32(q.y); w32(uint32_t(q.w) | uint32_t(q.h) << 16); }
    fwrite(cor[s].data(), 1, cor[s].size(), f);
  }
  fclose(f);

  // What the hall and the vault look like from the middle, all the way round.
  const int N = 128; vector<uint8_t> seen(size_t(N) * 6 * N * 4 * 3);
  spread(N * N * 12, [&](int i) {
    int room = i / (N * N * 6), face = i / (N * N) % 6, px = i % N, py = i / N % N; Rng rnd{seedOf(i + 55555)}; V sum{}; float day = 0; const int S = 4;
    for (int k = 0; k < S; k++) {
      float s = 2 * (px + rnd()) / N - 1, t = 2 * (py + rnd()) / N - 1; V d;
      switch (face) { case 0: d = {1, -t, -s}; break; case 1: d = {-1, -t, s}; break; case 2: d = {s, 1, t}; break; case 3: d = {s, -1, -t}; break; case 4: d = {s, -t, 1}; break; default: d = {-s, -t, -1}; }
      d = norm({-d.x, d.y, -d.z}); // (the picture's in the world's frame, half a turn from the bank's)
      Hit h; if (!trace(probe[room], d, 1e9, F_CASTS | F_BULB, h, false)) { day += d.y > 0 ? 1 : 0.4f; continue; }
      const Tri& T = tris[h.tri]; if (T.flags & F_BULB) { sum = sum + T.alb * 2.2f; continue; }
      V n = norm(cross(T.e1, T.e2)); if (h.back) n = n * -1; V p = probe[room] + d * h.t + n * 0.004f; Light l = gather(p, n, max(1, spp / 16), rnd, outdoors(p)); V c = (l.near + l.far) * T.alb; if (outdoors(p)) c = {}; sum = sum + c; day += lum(T.alb) * (l.sky + l.sun * 0.9f);
    }
    auto e = [](float v) { return uint8_t(min(255.f, sqrtf(max(0.f, v) / 2) * 255)); };
    size_t o = (size_t(room * 2 * N + py) * N * 6 + face * N + px) * 3; seen[o] = e(sum.x / S); seen[o + 1] = e(sum.y / S); seen[o + 2] = e(sum.z / S);
    size_t o2 = o + size_t(N) * N * 6 * 3; seen[o2] = seen[o2 + 1] = seen[o2 + 2] = e(day / S);
  }, "pictures of the rooms");
  f = fopen((dir + "/seen.ppm").c_str(), "wb"); fprintf(f, "P6\n%d %d\n255\n", N * 6, N * 4); fwrite(seen.data(), 1, seen.size(), f); fclose(f);
}
