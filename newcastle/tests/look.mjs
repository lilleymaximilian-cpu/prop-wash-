// Take pictures. node tests/look.mjs out "at=monument&hour=10" chase|free:x,y,h,yaw,pitch ...   (reads several views from the command line)
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
const [, , q, ...views] = process.argv, url = process.env.URL ?? 'http://localhost:4173/';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: +(process.env.W ?? 1100), height: +(process.env.H ?? 620) } });
p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader/i.test(m.text())) console.log(m.type(), m.text().slice(0, 900)); }); p.on('pageerror', (e) => console.log('PAGE', e.message, (e.stack ?? '').slice(0, 400)) || process.exit(1));
await p.goto(`${url}?nomenu&shot&traffic=${process.env.T ?? 0}&${q}`); await p.waitForFunction(() => window.game?.ready, null, { timeout: 40000 }); await p.evaluate(() => { game.pause(true); game.hold(true); });
for (const v of views) { const [name, spec] = v.split('='); const [mode, a] = spec.split(':');
  const r = await p.evaluate(async ([mode, a, moving]) => { const n = (a ?? '').split(',').map(Number), g = game; if (mode === 'go') { g.setMode('chase'); await g.go(a); } else if (mode === 'free') { await g.city.settle(n[0], -n[1], 450); g.free.p.set(n[0], n[2], -n[1]); g.free.yaw = (n[3] - 90) * Math.PI / 180; g.free.pitch = (n[4] ?? 0) * Math.PI / 180; g.setMode('free'); g.city.update(g.free.p, g.free.p); } else g.setMode(mode); if (+moving) for (let i = 0; i < 300; i++) g.run(4); if (mode !== 'free') g.run(120); if (g.hud.el && a && mode === 'free') g.hud.el.style.opacity = 0;
    for (let i = 0; i < 900 && (g.city.loading || i < 2); i++) { g.city.update(mode === 'free' ? g.free.p : g.car.pos, g.free.p); await new Promise((f) => setTimeout(f, 10)); } for (let i = 0; i < 5; i++) g.draw(i < 3 ? 0.5 : 0.02); return [g.info.calls, g.info.triangles, g.hud.street]; }, [mode, a, process.env.T ?? 0]);
  await p.screenshot({ path: `test-results/${name}.png` }); console.log(name, r.join(' ')); }
await b.close();
