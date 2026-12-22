import type { StaticBuilder } from '../builder';
import { atStop, BUS_STOPS } from '../busRoute';
import { terrainHeight } from '../terrain';

const nc = { collide: false } as const;
const STEEL = 0x3a3e44;
const GLASS = 0x9fc4d4;
const YELLOW = 0xf6bd00;

/** A slim shelter and a flag at each stop of the number 13 (the Coach and Horses already has its own, see pubStreet.ts). */
export function buildBusStops(b: StaticBuilder): void {
  BUS_STOPS.forEach((_, i) => {
    if (i === 0) return;
    // Local −Z faces the road; +x runs towards the back of the bus.
    const wide = i < 3;
    const at = atStop(i, wide ? -3.3 : -2.75, 1.6);
    b.setFrame(at.x, terrainHeight(at.x, at.z) + at.pave, at.z, at.heading + 90);
    const w = 3.4;
    const roof = wide ? 1.15 : 0.8;
    b.box(0, 2.42, -roof / 2 + 0.1, w + 0.2, 0.08, roof, STEEL, nc);
    b.box(0, 1.25, 0.05, w, 2.0, 0.04, GLASS);
    for (const x of [-w / 2, 0, w / 2]) b.box(x, 1.2, 0.05, 0.07, 2.4, 0.07, STEEL, nc);
    b.box(0, 2.2, 0.01, w, 0.26, 0.05, 0x202830, nc);
    b.box(0, 2.2, -0.02, w - 0.4, 0.05, 0.02, YELLOW, nc);
    b.box(0.3, 0.5, -0.12, w - 1.2, 0.05, 0.26, 0x8a8f95, nc);
    b.box(w / 2 - 0.35, 1.45, 0.02, 0.5, 0.75, 0.03, 0xf2f2ee, nc); // timetable
    // The flag, by where the doors open.
    b.box(-w / 2 - 1.1, 1.45, -0.05, 0.08, 2.9, 0.08, 0x8a8f95, nc);
    b.box(-w / 2 - 1.1, 2.72, -0.3, 0.05, 0.46, 0.46, YELLOW, nc);
    b.box(-w / 2 - 1.1, 2.62, -0.3, 0.055, 0.12, 0.36, 0x202830, nc);
  });
}
