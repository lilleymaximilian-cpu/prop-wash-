/**
 * The circuit of Race for Slips: a purpose-built track on the open fields south
 * and west of the town. It exists only while you race, in the race's own
 * scene: nothing of the map is moved, covered or changed for it.
 *
 * Each row is a point on the middle of the road: x, z, half the road's width
 * (m), and the camber (rad, + = leaning in for a right-hander). The road's height isn't
 * given: it's worked out from the land under it (see track.ts).
 */
export const LAYOUT: readonly (readonly [x: number, z: number, half: number, bank: number])[] = [
  // The Pulse: the start straight, heading west.
  [140, 268, 7.5, 0], [90, 268, 7.5, 0], [40, 268, 7.5, 0], [-10, 268, 7.5, 0], [-60, 268, 7.5, 0], [-110, 268, 7.5, 0], [-160, 268, 7.8, 0], [-200, 268, 8, 0],
  // Last Breath: flat out to hard on the brakes under the flyover, then right.
  [-230, 266, 8, 0.03], [-254, 252, 7.8, 0.06], [-266, 228, 7.4, 0.05],
  // The Arteries: fast sweepers climbing over the hill.
  [-276, 196, 7, 0], [-296, 160, 7, -0.05], [-316, 122, 7, 0.02], [-318, 84, 7, 0.06], [-304, 48, 7, 0], [-300, 10, 7, -0.05], [-314, -28, 7, -0.03], [-328, -66, 7, 0.03], [-332, -108, 7.2, 0.07], [-331, -142, 7.6, 0.13],
  // Heartbreak: the great banked bowl.
  [-324, -174, 7.8, 0.22], [-303, -194, 7.8, 0.24], [-278, -190, 7.8, 0.24], [-262, -168, 7.6, 0.2],
  // The Ribcage: downhill and flat out through the ribs.
  [-260, -134, 7, 0.08], [-266, -92, 7, 0], [-275, -46, 7, 0], [-279, 0, 7, 0], [-274, 46, 7, 0], [-263, 92, 7, -0.03], [-248, 134, 7, 0],
  // The Bypass: over the start straight on the bridge.
  [-234, 176, 7, 0], [-220, 218, 7, 0], [-208, 258, 7, 0], [-198, 296, 7, -0.03],
  // The Ward: the technical part, left, right, and the chicane.
  [-182, 334, 6.6, -0.05], [-152, 358, 6.4, -0.06], [-116, 356, 6.4, 0.02], [-90, 338, 6.4, 0.05], [-60, 330, 6.4, 0.06], [-32, 344, 6.3, 0.03], [-14, 368, 6.3, -0.03], [14, 380, 6.4, -0.06], [44, 370, 6.6, -0.04], [74, 354, 7, 0.02], [112, 350, 7.4, 0.01], [152, 354, 7.6, -0.02],
  // Flatline: the hairpin back to the start.
  [190, 354, 7.8, -0.05], [219, 342, 7.8, -0.08], [232, 316, 7.8, -0.1], [225, 288, 7.8, -0.08], [200, 272, 7.6, -0.04], [172, 268, 7.5, 0],
];

/** The parts of the lap, each with its own look, by the row they start from. */
export const SECTIONS = [
  { id: 'pulse', name: 'THE PULSE', row: 0 },
  { id: 'breath', name: 'LAST BREATH', row: 6 },
  { id: 'artery', name: 'THE ARTERIES', row: 10 },
  { id: 'heart', name: 'HEARTBREAK', row: 19 },
  { id: 'ribs', name: 'THE RIBCAGE', row: 25 },
  { id: 'bypass', name: 'THE BYPASS', row: 32 },
  { id: 'ward', name: 'THE WARD', row: 36 },
  { id: 'flat', name: 'FLATLINE', row: 47 },
] as const;
export type SectionId = (typeof SECTIONS)[number]['id'];
