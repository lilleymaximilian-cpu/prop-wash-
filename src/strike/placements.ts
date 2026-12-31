import { POLICE_BAYS } from '../world/structures/policeStation';
import { PUB_AT, PUB_FOLK } from '../world/structures/pub';
import { GLUTTON_SEAT, SPOONS_FOLK, SPOONS_UP } from '../world/structures/spoons';
import { PARK_BENCHES } from '../world/structures/park';
import { CHIPPY, SHOP_X } from '../world/structures/parade';
import { BANK_BASEMENT, BANK_FLOOR, BANK_TELLERS, bankPoint } from '../world/structures/bank';
import { BANDO, BANJOS_HOUSE, BANK, BASE, CHECKPOINT, COMBAT_ZONE, DOWNTOWN, HILLTOP, HOUSES, OFF_LICENCE, PARADE, PARK, PETROL, PITCH, ROADS, SPOONS, TERRACES, WAREHOUSE, type GateSpot, type Spot, GARAGES } from '../world/layout';
import { TERRACE_HOUSE_WIDTH } from '../world/structures/terraces';
import { BOSS_SPOT } from '../world/structures/parade';
import { BALCONY, HOUSE_STYLES, OFF_LICENCE_SPOT } from '../world/structures/houses';
import { BANJO_BALCONY, BANJO_BAYS, G0, SMOKERS_CORNER } from '../world/structures/banjosHouse';
import { terrainHeight } from '../world/terrain';
import { roadCurve } from '../world/roadCurve';
import type { Post, Side, Wear } from './person';
import type { KindId, Route } from './vehicle';

/*
 * Strike-mode people and vehicles. Coordinates are world metres unless built
 * with `at` (an offset from a landmark) or `rel` (a point in a house's own
 * frame, turned with the house). Nobody stands within ~12 m of a spawn pad.
 */

/** Offset from a landmark; `floor` is a height above the landmark's ground. */
const at = (spot: Spot, lx: number, lz: number) => ({ x: spot.x + lx, z: spot.z + lz });
const floorAt = (spot: Spot, height: number) => terrainHeight(spot.x, spot.z) + height;

/** The checkpoint's local frame (as in buildCheckpoint): +lz runs west along the road, +lx to its south side. */
const cp = (lx: number, lz: number) => ({ x: CHECKPOINT.x - lz, z: CHECKPOINT.z + lx });

const DEG = Math.PI / 180;
/** A point in a house's frame (x across the front, −z out of the front door), in world coordinates. */
const rel = (house: GateSpot, lx: number, lz: number) => {
  const a = -house.headingDeg * DEG;
  return { x: house.x + lx * Math.cos(a) + lz * Math.sin(a), z: house.z - lx * Math.sin(a) + lz * Math.cos(a) };
};
/** Heading of someone in a house's frame facing local direction (dx, dz). */
const relHeading = (house: GateSpot, dx: number, dz: number) => house.headingDeg + Math.atan2(dx, -dz) / DEG;

type At = { x: number; z: number };
const guard = (p: At, heading: number, y?: number, side: Side = 'enemy'): Post =>
  y === undefined ? { kind: 'guard', side, ...p, heading } : { kind: 'guard', side, ...p, heading, y };
const patrol = (a: At, b: At, y?: number, side: Side = 'enemy'): Post =>
  y === undefined ? { kind: 'patrol', side, a: [a.x, a.z], b: [b.x, b.z] } : { kind: 'patrol', side, a: [a.x, a.z], b: [b.x, b.z], y };
/** Someone standing about, or strolling between two points, who isn't a soldier. */
const stand = (side: Side, p: At, heading: number, y?: number): Post => guard(p, heading, y, side);
const stroll = (side: Side, a: At, b: At): Post => patrol(a, b, undefined, side);
const smoker = (side: Side, p: At, heading: number): Post => ({ kind: 'guard', side, ...p, heading, act: 'smoke' });

const BANJO = BANJOS_HOUSE;
const ground = (s: Spot) => terrainHeight(s.x, s.z);

/** On a house's front balcony, `lx` along it, facing the street. */
function onBalcony(houseIndex: number, lx: number, side: Side): Post {
  const h = HOUSES[houseIndex]!;
  const d = HOUSE_STYLES[houseIndex]!.depth;
  return stand(side, rel(h, lx, -d / 2 - BALCONY.depth / 2), h.headingDeg + (lx > 0 ? -20 : 20), ground(h) + BALCONY.floorY);
}

/** Banjo's smokers stand in a loose ring round the ashtray, facing in, out in the open. */
function smokersRing(): Post[] {
  const sides: Side[] = ['civilian', 'vip', 'civilian', 'civilian', 'civilian'];
  return sides.map((side, i) => {
    const a = (i / sides.length) * Math.PI * 2 + 0.4;
    const lx = SMOKERS_CORNER.x + Math.cos(a) * 1.3;
    const lz = SMOKERS_CORNER.z + Math.sin(a) * 1.3;
    return smoker(side, rel(BANJO, lx, lz), relHeading(BANJO, SMOKERS_CORNER.x - lx, SMOKERS_CORNER.z - lz));
  });
}

const banjoFloor = (y: number) => ground(BANJO) + y + 0.03;

/** Civilians (no points, counted as civilian casualties), VIPs and the special target (bonus points), in and around the houses. */
const CIVILIANS: Post[] = [
  // Banjo's house: smokers out on the lawn, two on the balcony, one inside, two chatting out front.
  ...smokersRing(),
  stand('civilian', rel(BANJO, 4.1, BANJO_BALCONY.z), BANJO.headingDeg + 15, banjoFloor(BANJO_BALCONY.floorY)),
  stand('vip', rel(BANJO, 6.6, BANJO_BALCONY.z), BANJO.headingDeg - 10, banjoFloor(BANJO_BALCONY.floorY)),
  stand('civilian', rel(BANJO, 7.6, 4.0), relHeading(BANJO, 1, -0.7), banjoFloor(G0)),
  stand('civilian', rel(BANJO, -3.4, -4.4), relHeading(BANJO, 1, -0.6)),
  stand('civilian', rel(BANJO, -2.3, -5.0), relHeading(BANJO, -1, 0.6)),
  // Scrangini Banjo, pacing along the back of the supercars in the bays, on the street side.
  stroll('scrangini', rel(BANJO, 1.2, -9.6), rel(BANJO, 9.6, -9.6)),
  // Balconies of the two-storey houses.
  onBalcony(0, -0.8, 'civilian'),
  onBalcony(0, 0.9, 'vip'),
  onBalcony(2, 0.6, 'civilian'),
  // Front gardens and back yards.
  stand('civilian', rel(HOUSES[1]!, 2.5, -7), relHeading(HOUSES[1]!, 0.3, -1)),
  stroll('civilian', rel(HOUSES[3]!, -3.5, 7), rel(HOUSES[3]!, 3.5, 7)),
  stroll('civilian', rel(HOUSES[0]!, -3, -8), rel(HOUSES[0]!, 3, -8)),
  // The off-licence: the special target smoking and drinking out front, a customer coming and going.
  { kind: 'guard', side: 'special', ...rel(OFF_LICENCE, OFF_LICENCE_SPOT.x, OFF_LICENCE_SPOT.z), heading: OFF_LICENCE.headingDeg + 25, act: 'smokeDrink' },
  stroll('civilian', rel(OFF_LICENCE, 0.4, -4.4), rel(OFF_LICENCE, 6, -10.5)),
  // A Charva lingering out front, pacing a few steps back and forth.
  stroll('charva', rel(OFF_LICENCE, -5, -6), rel(OFF_LICENCE, -1.5, -6.5)),
  // The street in front of Banjo's.
  stroll('civilian', { x: -152, z: -24 }, { x: -110, z: -24 }),
  stroll('vip', { x: -112, z: -22.5 }, { x: -146, z: -22.5 }),
  // A Charva hanging about the same street.
  stroll('charva', { x: -150, z: -22.5 }, { x: -118, z: -22.5 }),
];

/**
 * Residents of the newer terraces (the first two rows by the off-licence have
 * their own crowd): someone walking past the front walls, two neighbours
 * chatting at a gate, and someone out in a back garden.
 */
function terraceFolk(): Post[] {
  const out: Post[] = [];
  TERRACES.slice(2).forEach((t, i) => {
    const half = (t.houses * TERRACE_HOUSE_WIDTH) / 2;
    const wall = -4 - 3 - 0.8;
    out.push(stroll('civilian', rel(t, -half + 1, wall), rel(t, half - 1, wall)));
    // The newer estates get a lighter crowd (a walker and one at the gate) to keep the frame rate up.
    if (t.seed >= 200) {
      out.push(i % 2 ? smoker('civilian', rel(t, 0.5, wall), relHeading(t, -1, 0.3)) : ({ kind: 'guard', side: 'civilian', ...rel(t, 0.5, wall), heading: relHeading(t, 0, -1), act: i % 3 ? 'call' : 'lean' } as Post));
      return;
    }
    const gx = ((i % 3) - 1) * TERRACE_HOUSE_WIDTH;
    out.push(stand(i % 3 === 1 ? 'vip' : 'civilian', rel(t, gx - 0.5, wall), relHeading(t, 1, 0.3)));
    out.push(i % 2 ? smoker('civilian', rel(t, gx + 0.5, wall), relHeading(t, -1, 0.3)) : stand('civilian', rel(t, gx + 0.5, wall), relHeading(t, -1, 0.3)));
    const bx = (((i + 1) % t.houses) - (t.houses - 1) / 2) * TERRACE_HOUSE_WIDTH;
    out.push(stand('civilian', rel(t, bx + 1, 7), relHeading(t, -0.4, 1)));
  });
  return out;
}

/**
 * Downtown pedestrians on the pavements (which are 0.3 m above the ground),
 * walking up and down the avenues or standing about outside the shops.
 */
const pave = (x: number, z: number) => ({ x, z });
const paveY = () => terrainHeight(DOWNTOWN.x, DOWNTOWN.z) + 0.3;
const walk = (side: Side, a: At, b: At): Post => patrol(a, b, paveY(), side);
/** The plazas are paved 0.12 m above the ground. */
const plazaY = () => terrainHeight(DOWNTOWN.x, DOWNTOWN.z) + 0.12;
const S = DOWNTOWN.south + 5.2;
const N = DOWNTOWN.north - 5.2;
const DOWNTOWN_PEOPLE: Post[] = [
  walk('civilian', pave(-100, S), pave(-55, S)),
  walk('civilian', pave(-58, S), pave(-98, S)),
  walk('vip', pave(-35, S), pave(10, S)),
  walk('civilian', pave(8, S), pave(-30, S)),
  walk('civilian', pave(-100, N), pave(-55, N)),
  walk('civilian', pave(-30, N), pave(12, N)),
  // Two Charvas loitering downtown.
  walk('charva', pave(-60, N), pave(-95, N)),
  walk('charva', pave(-20, S), pave(-50, S)),
  walk('civilian', pave(DOWNTOWN.east + 5.2, -205), pave(DOWNTOWN.east + 5.2, -255)),
  walk('civilian', pave(DOWNTOWN.west - 5.2, -255), pave(DOWNTOWN.west - 5.2, -205)),
  walk('vip', pave(DOWNTOWN.mid - 5.2, -205), pave(DOWNTOWN.mid - 5.2, -255)),
  stand('civilian', pave(-96, -189.5), 0, paveY()),
  stand('civilian', pave(-94.5, -189.8), 300, paveY()),
  stand('civilian', pave(-12, -189.6), 20, paveY()),
  stand('vip', pave(-60, -205), 180, plazaY()),
  // In the plazas. The delivery gremlin walks his dog up and down the east plaza, past the crane.
  patrol(pave(6, -250), pave(6, -212), plazaY(), 'gremlin'),
  // Dax Pumbleton wanders the west of the east plaza, eyes on his phone.
  patrol(pave(-33, -206), pave(-33, -232), plazaY(), 'hoodie'),
  patrol(pave(-98, -205), pave(-98, -224), plazaY(), 'civilian'),
  patrol(pave(-30, -200.2), pave(4, -200.2), paveY(), 'civilian'),
  { kind: 'guard', side: 'civilian', ...pave(-72, -222), y: plazaY(), heading: 200, act: 'smoke' },
  { kind: 'guard', side: 'civilian', ...pave(-71, -223.2), y: plazaY(), heading: 20, act: 'smoke' },
];

const SOLDIERS: Post[] = [
  // ---- Base: gate guards behind the sandbags, watchtowers, patrols, vehicle crews standing about.
  guard(at(BASE, -43, -9), 270),
  guard(at(BASE, -43, 9), 270),
  guard(at(BASE, -37, -29), 315, floorAt(BASE, 6.15)),
  guard(at(BASE, 37, 29), 135, floorAt(BASE, 6.15)),
  patrol(at(BASE, -20, -2), at(BASE, 10, -2)),
  patrol(at(BASE, -30, 13), at(BASE, -6, 13)),
  patrol(at(BASE, 34, -26), at(BASE, 34, 20)),
  guard(at(BASE, 20.5, 3), 230),
  guard(at(BASE, 21.5, 3.6), 120),
  guard(at(BASE, 8, 18), 90),
  guard(at(BASE, 12, -24), 0),
  // The new corner towers, the HQ door and roof, the gatehouse and the bunker.
  guard(at(BASE, -37, 29), 225, floorAt(BASE, 6.15)),
  guard(at(BASE, 37, -29), 45, floorAt(BASE, 6.15)),
  guard(at(BASE, 24.2, 18.8), 0),
  guard(at(BASE, 21, 22), 0, floorAt(BASE, 6.8)),
  guard(at(BASE, -38.4, -7.2), 270),
  guard(at(BASE, -4, -27.3), 0),
  // ---- Checkpoint: two in the road, two in the sandbag post, one by the truck.
  guard(cp(0, -4), 90),
  guard(cp(-1, 4), 270),
  guard(cp(6.5, -0.6), 180),
  guard(cp(7.3, 0.8), 90),
  guard(cp(-7, 13), 220),
  // ---- Warehouse: ground floor and the catwalk.
  guard(at(WAREHOUSE, -15, -3), 90),
  guard(at(WAREHOUSE, 15, 6), 300),
  patrol(at(WAREHOUSE, -12, -10.5), at(WAREHOUSE, 10, -10.5), floorAt(WAREHOUSE, 5.1)),
  guard(at(WAREHOUSE, 18, -10.5), 180, floorAt(WAREHOUSE, 5.1)),
  guard(at(WAREHOUSE, -16, 10), 20, floorAt(WAREHOUSE, 5.1)),
  patrol(at(WAREHOUSE, -18, 10.5), at(WAREHOUSE, 16, 10.5), floorAt(WAREHOUSE, 10.1)),
  guard(at(WAREHOUSE, 4, -9), 160, floorAt(WAREHOUSE, 10.1)),
  // ---- Bando: one on each storey.
  guard(at(BANDO, 2, -2), 180, floorAt(BANDO, 5.2)),
  guard(at(BANDO, -6, 2), 90, floorAt(BANDO, 8.8)),
  guard(at(BANDO, 7, 5), 0, floorAt(BANDO, 12.4)),
  guard(at(BANDO, -5, -6), 200),
  // ---- Downtown: a squad by the tank in the west plaza, a sniper team on the car park roof.
  guard(pave(-51.4, -235.4), 90),
  guard(pave(-51.4, -243.8), 120),
  patrol(pave(-66, -250), pave(-66, -230)),
  guard(pave(58, -214), 300, terrainHeight(62, -208) + 16),
  guard(pave(60, -200), 250, terrainHeight(62, -208) + 16),
  // ---- Hilltop missile site.
  guard(at(HILLTOP, 18, 2), 60),
  guard(at(HILLTOP, 24, 16), 200),
  // ---- Around the outlying houses (not Banjo's).
  patrol(at(HOUSES[2]!, 8, 6), at(HOUSES[2]!, 8, -8)),
  guard(at(HOUSES[3]!, -7, -8), 180),
];

/**
 * The woodland combat zone's defenders (see structures/combatZone.ts for the
 * layout). Unlike other soldiers, their bullets hit a pilot on foot.
 */
const zone = (lx: number, lz: number) => at(COMBAT_ZONE, lx, lz);
const fighter = (p: At, heading: number, y?: number): Post =>
  y === undefined ? { kind: 'guard', side: 'enemy', ...p, heading, lethal: true } : { kind: 'guard', side: 'enemy', ...p, heading, y, lethal: true };
const sweeper = (a: At, b: At): Post => ({ kind: 'patrol', side: 'enemy', a: [a.x, a.z], b: [b.x, b.z], lethal: true });
const WOODS: Post[] = [
  // In the sandbagged bunker, watching the clearing.
  fighter(zone(-17, -3), 95),
  fighter(zone(-17, 3), 80),
  // Up the watchtower.
  fighter(zone(-6, -20), 130, floorAt(COMBAT_ZONE, 4.58)),
  // In the cabin, by the east doorway.
  fighter(zone(0, -2), 90),
  // Behind the log pile, and two on the move.
  fighter(zone(-8, 11), 100),
  sweeper(zone(-9, -10.5), zone(7, -10.5)),
  sweeper(zone(-13, 2), zone(-13, 14)),
];

/**
 * The west road and its shops: Boss behind his counter, Charvas hanging about
 * outside, people queuing at the chippy, chatting, on the phone, jogging past
 * and pottering along to the shops.
 */
function westRoadFolk(): Post[] {
  const P0 = PARADE;
  const act = (side: Side, p: At, heading: number, a: 'chat' | 'lean' | 'call' | 'smoke'): Post => ({ kind: 'guard', side, ...p, heading, act: a });
  const face = (from: At, to: At) => Math.atan2(to.x - from.x, -(to.z - from.z)) / DEG;
  const pair = (side: Side, other: Side, a: At, b: At): Post[] => [act(side, a, face(a, b), 'chat'), act(other, b, face(b, a), 'chat')];
  const out: Post[] = [
    // Boss, behind the counter, facing the door.
    { kind: 'guard', side: 'boss', ...rel(P0, BOSS_SPOT.x, BOSS_SPOT.z), y: ground(P0) + 0.1, heading: P0.headingDeg },
    // A Charva hanging about outside the shops, and another further along the road.
    act('charva', rel(P0, SHOP_X - 3.5, -6.6), P0.headingDeg + 150, 'lean'),
    // Outside the chippy: a queue of two, someone leaning on the window, someone on the phone.
    stand('civilian', rel(P0, CHIPPY - 0.4, -6.0), P0.headingDeg + 180),
    stand('civilian', rel(P0, CHIPPY - 0.4, -6.9), P0.headingDeg + 180),
    act('civilian', rel(P0, CHIPPY + 2.6, -5.9), P0.headingDeg, 'lean'),
    act('civilian', rel(P0, CHIPPY - 6, -6.8), P0.headingDeg + 40, 'call'),
    act('civilian', rel(P0, CHIPPY - 9, -6.2), P0.headingDeg - 20, 'smoke'),
  ];
  // Along both pavements of the west road past the shops: short beats that follow the bend, so nobody
  // cuts across the road. One side has the second Charva, a jogger, a walker and a VIP; the other a
  // jogger and two walkers.
  const west = ROADS.find((r) => r.points[0]?.[0] === -190 && r.points[0]?.[1] === -18);
  if (west) {
    const curve = roadCurve(west);
    const off = west.width / 2 + 1.5;
    const pave = (t: number, s: number): At => {
      const p = curve.getPointAt(t);
      const d = curve.getTangentAt(t);
      return { x: p.x - d.z * off * s, z: p.z + d.x * off * s };
    };
    // The stretch beside the shops and the terraces either side (z between −74 and −121).
    let t0 = 1;
    let t1 = 0;
    for (let t = 0; t <= 1; t += 0.002) {
      const z = curve.getPointAt(t).z;
      if (z < -74 && z > -121) {
        t0 = Math.min(t0, t);
        t1 = Math.max(t1, t);
      }
    }
    const seg = (i: number) => [t0 + ((t1 - t0) * i) / 4, t0 + ((t1 - t0) * (i + 1)) / 4] as const;
    const beat = (side: Side, i: number, s: number, jog = false): Post => {
      const [a, b] = seg(i);
      const A = pave(a, s);
      const B = pave(b, s);
      return jog ? { kind: 'patrol', side, a: [A.x, A.z], b: [B.x, B.z], jog: true } : stroll(side, A, B);
    };
    out.push(beat('charva', 0, -1), beat('civilian', 1, -1, true), beat('civilian', 2, -1), beat('vip', 3, -1));
    out.push(beat('civilian', 0, 1, true), beat('civilian', 1, 1), beat('civilian', 3, 1));
  }
  // The Coach and Horses: regulars at the bar and round the pool table, on the sofas for the match,
  // smokers with their pints in the porch and out in the beer garden.
  const floor = ground(P0) + 0.17;
  for (const f of PUB_FOLK) {
    const at = rel(P0, PUB_AT + f.x, f.z);
    const heading = P0.headingDeg + f.face;
    const indoors = f.z > -5.5 && f.z < 8.5;
    const y = f.act === 'stool' ? floor + 0.3 : f.act === 'sit' ? (indoors ? floor : ground(P0) + 0.14) : indoors ? floor : undefined;
    const a = f.act === 'stool' ? 'sit' : f.act === 'stand' ? undefined : f.act;
    out.push({ kind: 'guard', side: 'civilian', ...at, y, heading, act: a });
  }
  // Coming and going: regulars walking up the pavement to the pub door and back off down the street.
  const pave = ground(P0) + 0.14;
  for (const [ax, az, bx, bz] of [
    [PUB_AT + 2.2, -7.6, PUB_AT + 15, -8.8],
    [PUB_AT - 2.2, -7.6, PUB_AT - 16, -8.6],
    [PUB_AT + 1.6, -8.4, PUB_AT - 26, -9.2],
  ] as const) {
    const a = rel(P0, ax, az);
    const b = rel(P0, bx, bz);
    out.push({ kind: 'patrol', side: 'civilian', a: [a.x, a.z], b: [b.x, b.z], y: pave });
  }
  // Spoons: the barman, drinkers at the bar and in the booths, people at the balustrade, diners in the hall, smokers outside.
  const g0 = ground(SPOONS);
  for (const f of SPOONS_FOLK) {
    const at = rel(SPOONS, f.x, f.z);
    const base = f.level === 'up' ? g0 + SPOONS_UP + 0.02 : g0 + 0.1;
    const y = f.act === 'stool' ? base + 0.3 : f.level === 'street' ? undefined : base;
    const a = f.act === 'stool' ? 'sit' : f.act === 'stand' ? undefined : f.act;
    out.push({ kind: 'guard', side: 'civilian', ...at, y, heading: SPOONS.headingDeg + f.face, act: a });
  }
  // The Glutton, at his table in Spoons with his pints.
  out.push({ kind: 'guard', side: 'glutton', ...rel(SPOONS, GLUTTON_SEAT.x, GLUTTON_SEAT.z), y: g0 + SPOONS_UP + 0.02, heading: SPOONS.headingDeg + GLUTTON_SEAT.face, act: 'sit' });
  // Neighbours chatting over the garden walls on the new rows, and someone on the phone at each.
  TERRACES.filter((t) => t.seed < 200).slice(-6).forEach((t, i) => {
    const wall = -7.8;
    out.push(...pair('civilian', i % 2 ? 'vip' : 'civilian', rel(t, -3, wall), rel(t, -1.9, wall - 0.6)));
    out.push(act('civilian', rel(t, 4, wall), relHeading(t, 0, -1), i % 2 ? 'call' : 'lean'));
  });
  return out;
}

/** The park, the petrol station and the cage pitch (all square to the map: offsets from each one's middle). */
function placesFolk(): Post[] {
  type Act = Extract<Post, { kind: 'guard' }>['act'];
  type Guard = Extract<Post, { kind: 'guard' }>;
  const out: Post[] = [];
  const by = (s: Spot, x: number, z: number, heading: number, act?: Act, more: Partial<Guard> = {}) =>
    out.push({ kind: 'guard', side: 'civilian', ...at(s, x, z), heading, act, ...more });
  const walk = (s: Spot, ax: number, az: number, bx: number, bz: number, jog = false) =>
    out.push({ kind: 'patrol', side: 'civilian', a: [s.x + ax, s.z + az], b: [s.x + bx, s.z + bz], jog });
  // The park: people on the benches by the water, a jogger, walkers, friends in the bandstand and somebody on the bridge.
  PARK_BENCHES.forEach(([x, z, face], i) => {
    const c = Math.cos(face * DEG) * 0.45;
    const s = Math.sin(face * DEG) * 0.45;
    if (i % 3 !== 1) by(PARK, x + c, z + s, face, 'sit');
    if (i % 3 === 0) by(PARK, x - c, z - s, face, 'sit');
  });
  walk(PARK, 22.4, -9, 22.4, 16, true);
  walk(PARK, -23.6, 15, -23.6, -14);
  walk(PARK, 2.5, -22.8, 18, -21.8);
  by(PARK, -14.9, -19.4, 100, 'chat', { y: ground(at(PARK, 24, -22)) + 0.78 });
  by(PARK, -13.6, -19.7, 280, 'chat', { y: ground(at(PARK, 24, -22)) + 0.78 });
  by(PARK, 0.95, -1.9, 90, undefined, { y: ground(at(PARK, 24, -22)) + 1.41 });
  by(PARK, 21.4, -3.6, 200, 'call');
  // The petrol station: the cashier, a customer paying and one at the fridges, two filling up, one on the phone.
  const shop = ground(PETROL) + 0.15;
  by(PETROL, 11.4, 4.0, 270, undefined, { y: shop, wear: 'cashier' });
  by(PETROL, 9.0, 3.8, 90, undefined, { y: shop });
  by(PETROL, 11.9, -3.0, 90, undefined, { y: shop });
  by(PETROL, -8.2, -2.7, 90);
  by(PETROL, 1.3, 3.9, 270);
  by(PETROL, 11.4, 12.9, 30, 'call');
  walk(PETROL, 5.9, 0.9, 5.9, 9.2);
  // The cage pitch: a game on, the coach shouting it on, a few watching from the bleachers.
  ([['keeperA', -18.6, 0], ['red', -9, -4.5], ['red', -7, 5], ['red', -2.2, 0.5], ['keeperB', 18.6, 0], ['green', 9, 4.5], ['green', 7, -5], ['green', 2.2, -0.5], ['ref', 0, 5.5]] as const)
    .forEach(([wear, x, z]) => by(PITCH, x, z, x < 0 ? 90 : 270, undefined, { wear }));
  by(PITCH, -6, 13.3, 0, 'call');
  const seat = ground(PITCH);
  for (const [x, row, act] of [[-4.2, 1, 'sit'], [-3.4, 1, 'sit'], [0.6, 2, 'sit'], [3.3, 1, 'sit'], [4.6, 2, 'sit']] as const)
    by(PITCH, x, -PITCH.hz - 1.6 - 2.0 + 0.9 - row * 0.72, 180, act, { y: seat + 0.045 + row * 0.38 });
  by(PITCH, 24.5, 1.5, 200, 'smoke');
  // The lock-ups: the mechanic and a mate, somebody in their garage, two lads in the alley, washing going out and people cutting through.
  const yard = ground(GARAGES);
  by(GARAGES, 21.2, -5.9, 10, undefined, { y: yard + 0.06, wear: 'mechanic' });
  by(GARAGES, 14.9, -8.4, 270, undefined, { y: yard + 0.06, wear: 'mechanic' });
  by(GARAGES, -15, -9.6, 185, 'call', { y: yard + 0.04 });
  by(GARAGES, 6.6, -5, 200, 'chat');
  by(GARAGES, 6.2, -3.7, 20, 'chat');
  by(GARAGES, -13.6, -20.4, 270);
  by(GARAGES, -4.4, -21.1, 180);
  by(GARAGES, 3.6, -18.0, 192, 'sit');
  out.push({ kind: 'guard', side: 'charva', ...at(GARAGES, -8.4, 5.6), heading: 280, act: 'smokeDrink' });
  out.push({ kind: 'guard', side: 'charva', ...at(GARAGES, -1.1, 4.2), heading: 170, act: 'smoke' });
  out.push({ kind: 'patrol', side: 'charva', a: [GARAGES.x - 15, GARAGES.z + 21.6], b: [GARAGES.x + 11, GARAGES.z + 22] });
  walk(GARAGES, -26, -1.6, 11, -2.6);
  walk(GARAGES, 26, 12.2, 16, 18);
  walk(GARAGES, -32, -1.4, -44, -2.2);
  return out;
}

/** The bank: tellers at the counter, the manager, customers, and its own security guards on their rounds (places in the bank's frame). */
function bankFolk(): Post[] {
  type Guard = Extract<Post, { kind: 'guard' }>;
  const out: Post[] = [];
  const up = ground(BANK) + BANK_FLOOR + 0.01;
  const low = ground(BANK) + BANK_BASEMENT + 0.01;
  const by = (x: number, z: number, face: number, more: Partial<Guard> = {}) =>
    out.push({ kind: 'guard', side: 'civilian', ...bankPoint(x, z), y: up, heading: BANK.headingDeg + face, ...more });
  const beat = (ax: number, az: number, bx: number, bz: number, y: number, wear?: Wear) => {
    const [a, b] = [bankPoint(ax, az), bankPoint(bx, bz)];
    out.push({ kind: 'patrol', side: 'civilian', a: [a.x, a.z], b: [b.x, b.z], y, wear });
  };
  for (const t of BANK_TELLERS) by(t.x, t.z, t.face, { wear: 'teller' });
  by(4.1, -1.45, 0, { act: 'sit', wear: 'teller' }); // enquiries
  by(11.65, -6.8, 270, { act: 'sit', wear: 'manager' });
  // Guards: by the doors, on the screens, round the hall, along the corridor, down at the vault.
  by(2.0, -9.3, 180, { wear: 'security' });
  by(9.2, -1.5, 0, { act: 'sit', wear: 'security' });
  beat(-13, -6.2, 4.8, -6.2, up, 'security');
  beat(-12.6, 2.9, 13.2, 2.9, up, 'security');
  beat(0.6, -5, 0.6, 6, low, 'security');
  // Customers: at the counter, in the queue, at the writing desk, waiting, and one just looking.
  by(-9.6, -2.75, 180);
  by(-0.6, -2.75, 180);
  by(-7.9, -4.9, 270);
  by(-9.2, -4.9, 270, { act: 'call' });
  by(-3.6, -7.45, 180);
  by(-13.95, -7.0, 90, { act: 'sit' });
  by(3.6, -3.5, 180, { act: 'sit' });
  // The staff room: someone on a break.
  by(-7.2, 9.5, 0, { act: 'sit', wear: 'teller' });
  // Outside: a smoke in the alley, friends on the steps.
  by(3.2, 12.6, 150, { y: ground(BANK) + 0.14, act: 'smoke', wear: 'teller' });
  by(4.6, -12.0, 60, { act: 'chat' });
  by(5.5, -11.5, 240, { act: 'chat' });
  return out;
}

export const PEOPLE: Post[] = [...SOLDIERS, ...CIVILIANS, ...terraceFolk(), ...westRoadFolk(), ...DOWNTOWN_PEOPLE, ...WOODS, ...placesFolk(), ...bankFolk()];

/** Banjo's supercars: two nosed into the bays under the balcony (the third is free for yours) and one in the garage. */
const BANJO_SUPERCARS = [
  { kind: 'supercar' as const, ...rel(BANJO, BANJO_BAYS.x[1]!, BANJO_BAYS.z), heading: BANJO.headingDeg + 180, paint: 0x8fd400 },
  { kind: 'supercar' as const, ...rel(BANJO, BANJO_BAYS.x[2]!, BANJO_BAYS.z), heading: BANJO.headingDeg + 180, paint: 0xff6a00 },
  { kind: 'supercar' as const, ...rel(BANJO, -8.8, 1.6), heading: BANJO.headingDeg, paint: 0x1a1a1c },
];

/** Parked vehicles. Crew stand nearby (above); these sit empty. */
export const PARKED: { kind: KindId; x: number; z: number; heading: number; paint?: number }[] = [
  ...BANJO_SUPERCARS,
  // Filling up at the pumps.
  { kind: 'car', ...at(PETROL, -9.9, -3.2), heading: 0, paint: 0x2c5fa8 },
  { kind: 'van', ...at(PETROL, 3.0, 3.2), heading: 180, paint: 0xe8e6e0 },
  ...POLICE_BAYS.filter((b) => b.parked).map((b, i) => ({ kind: i === 1 ? ('armedCar' as const) : ('police' as const), x: b.x, z: b.z, heading: b.headingDeg, paint: 0xeef0f1 })),
  { kind: 'tank', ...at(BASE, 16, 0.5), heading: 0 }, // out in the open in front of the vehicle park, ready to take
  { kind: 'apc', ...at(BASE, 24.5, 10), heading: 0 },
  { kind: 'truck', ...at(BASE, -30, 6), heading: 90 },
  { kind: 'truck', ...at(BASE, -30, 0), heading: 90 },
  { kind: 'truck', ...at(BASE, 30, -22), heading: 180 },
  { kind: 'truck', ...cp(-9, 10), heading: 90 },
  { kind: 'jeep', ...cp(5, -8), heading: 90 },
  { kind: 'technical', ...cp(-9, -6), heading: 90 },
  { kind: 'sam', ...at(BASE, 6, -20), heading: 90 },
  { kind: 'tanker', ...at(BASE, -32, -12), heading: 0 },
  { kind: 'mrap', ...at(BASE, 27, -8), heading: 0 },
  { kind: 'tank', x: -61.5, z: -253, heading: 90 }, // on the paving, clear of the road
  { kind: 'sam', ...at(HILLTOP, 22, 9), heading: 40 },
];

/**
 * The army's vehicle park: one of each, stood about the base for the taking
 * (and a motorbike up at the hilltop camp). There's never more than one of
 * each on the map: take one and it's gone from here until it comes back.
 */
export const VEHICLE_PARK: typeof PARKED = [
  // The light stuff in a row along the north wall, clear of the drone pad.
  { kind: 'moto', x: 223, z: 125, heading: 180 },
  { kind: 'buggy', x: 226.5, z: 125.5, heading: 180 },
  { kind: 'humvee', x: 231.5, z: 125.5, heading: 180 },
  { kind: 'humveeBed', x: 236.5, z: 125.5, heading: 180 },
  { kind: 'humveeArmour', x: 241.5, z: 125.5, heading: 180 },
  { kind: 'robot', x: 223, z: 142.5, heading: 200 },
  // The rockets by the tents, the guns in the back corner of the yard.
  { kind: 'mlrs', x: 254, z: 161.5, heading: 90 },
  { kind: 'flak', x: 284, z: 160, heading: 270 },
  // The bulldozer outside, by the transport.
  { kind: 'dozer', x: 262, z: 193, heading: 270 },
  { kind: 'moto', ...at(HILLTOP, 10, 6), heading: 130 },
];

/**
 * Vehicles driving the roads. Military ones carry an enemy crew in every
 * seat; civilian ones carry whoever `crew` lists (driver first). Each starts
 * on the road given and then roams the whole network (see the list's end).
 */
const START: { kind: KindId; route: Route; crew?: Side[]; paint?: number }[] = [
  // Main road between the base gate and the start area.
  { kind: 'jeep', route: { road: 0, from: 0.03, to: 0.62 } },
  // East road: warehouse to the base's north gate.
  { kind: 'truck', route: { road: 3, from: 0.04, to: 0.97 } },
  // Warehouse road.
  { kind: 'apc', route: { road: 2, from: 0.06, to: 0.82 } },
  // South ring road, the road from the houses to downtown, and downtown to the warehouse.
  { kind: 'technical', route: { road: 9, from: 0.04, to: 0.96 } },
  { kind: 'mrap', route: { road: 7, from: 0.05, to: 0.95 } },
  { kind: 'tanker', route: { road: 8, from: 0.08, to: 0.9 } },

  // ---- Civilian traffic. Downtown ring: cars both ways round, a van, two cyclists.
  { kind: 'car', route: { road: 5, from: 0, to: 1 }, crew: ['civilian', 'civilian'] },
  { kind: 'car', route: { road: 5, from: 0.33, to: 1 }, crew: ['civilian'] },
  { kind: 'car', route: { road: 5, from: 0.6, to: 1, reverse: true }, crew: ['vip', 'civilian'] },
  { kind: 'car', route: { road: 5, from: 0.1, to: 1, reverse: true }, crew: ['civilian'] },
  // (Each van's paint says whose it is: FIRMS in everydayCars.ts.)
  { kind: 'van', route: { road: 5, from: 0.8, to: 1 }, crew: ['civilian'], paint: 0xb02a2a },
  { kind: 'bike', route: { road: 5, from: 0.5, to: 1 }, crew: ['civilian'] },
  { kind: 'bike', route: { road: 5, from: 0.2, to: 1, reverse: true }, crew: ['civilian'] },
  { kind: 'bike', route: { road: 6, from: 0.05, to: 0.95 }, crew: ['vip'] },
  // Out of town.
  { kind: 'car', route: { road: 9, from: 0.5, to: 0.97 }, crew: ['civilian', 'civilian'] },
  { kind: 'car', route: { road: 9, from: 0.1, to: 0.6 }, crew: ['civilian'] },
  { kind: 'van', route: { road: 0, from: 0.65, to: 0.99 }, crew: ['civilian'], paint: 0x2a4f8c },
  { kind: 'car', route: { road: 1, from: 0.02, to: 0.98 }, crew: ['civilian'] },
  { kind: 'bike', route: { road: 1, from: 0.4, to: 0.95 }, crew: ['civilian'] },
  { kind: 'bike', route: { road: 10, from: 0.05, to: 0.95 }, crew: ['civilian'] },
  { kind: 'car', route: { road: 7, from: 0.3, to: 0.9 }, crew: ['civilian'] },
  // Through the tunnel (road 12): a supercar, a car each way and a van.
  { kind: 'supercar', route: { road: 12, from: 0.02, to: 0.98 }, crew: ['civilian'] },
  { kind: 'car', route: { road: 12, from: 0.3, to: 0.95 }, crew: ['civilian', 'civilian'] },
  { kind: 'car', route: { road: 12, from: 0.05, to: 0.7 }, crew: ['civilian'] },
  { kind: 'van', route: { road: 12, from: 0.5, to: 0.98 }, crew: ['civilian'], paint: 0x3d3d3d },
  // The new west road, the bando lane, and more on the older roads.
  { kind: 'car', route: { road: 13, from: 0.03, to: 0.97 }, crew: ['civilian'] },
  { kind: 'bike', route: { road: 13, from: 0.2, to: 0.8 }, crew: ['civilian'] },
  { kind: 'car', route: { road: 15, from: 0.05, to: 0.95 }, crew: ['civilian'] },
  { kind: 'car', route: { road: 0, from: 0.1, to: 0.9 }, crew: ['civilian', 'civilian'] },
  { kind: 'car', route: { road: 3, from: 0.1, to: 0.9 }, crew: ['civilian'] },
  { kind: 'van', route: { road: 2, from: 0.1, to: 0.8 }, crew: ['civilian'], paint: 0xe8e8e2 },
  { kind: 'car', route: { road: 8, from: 0.1, to: 0.85 }, crew: ['civilian'] },
  { kind: 'car', route: { road: 10, from: 0.05, to: 0.95 }, crew: ['civilian'] },
  { kind: 'supercar', route: { road: 9, from: 0.2, to: 0.8 }, crew: ['civilian'] },
];

/** Every vehicle roams: it turns off at junctions instead of shuttling up and down one road. */
export const CONVOYS: typeof START = [
  ...START.map((c) => ({ ...c, route: { ...c.route, roam: true } })),
  // The number 13: it keeps to its own route (world/busRoute.ts), starting out on the west road.
  { kind: 'bus', route: { road: 13, from: 0.03, to: 1 }, crew: ['civilian'] },
];
