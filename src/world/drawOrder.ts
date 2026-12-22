/**
 * The biggest surfaces are drawn after everything standing in front of them, so
 * the graphics card throws their hidden pixels away instead of shading them and
 * then painting over them. (Solid things only: see-through ones always come after.)
 */
export const LATE = { roads: 800, ground: 900, sky: 1000 };
