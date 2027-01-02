/**
 * Mallow's places, rendered ahead of time in Blender Cycles: one full picture per view, and the face area alone
 * for each expression (same camera), which drops exactly onto the picture. The first look (tools/mallow/mallow_places.py)
 * stands Mallow in the same spot in every place, so those share MALLOW_VIEWS; a place in the second look
 * (tools/mallow/mallow_v2.py) poses him in the scene, so it has its own positions in PLACE_VIEWS, copied from the
 * JSON its base render writes. Positions are pixels in the full picture. Re-render to change.
 */
export type MallowView = "wide" | "tall";
export const MALLOW_FACES = ["idle", "blink", "talk", "happy", "joy", "sad", "think"] as const;
export type MallowFace = (typeof MALLOW_FACES)[number];
type ViewMeta = { w: number; h: number; face: [number, number, number, number]; head: [number, number]; jar: [number, number] };

export const MALLOW_VIEWS: Record<MallowView, ViewMeta> = {
  wide: { w: 1920, h: 1080, face: [713, 181, 1184, 479], head: [1093, 193], jar: [924, 522] },
  tall: { w: 1080, h: 1920, face: [348, 475, 716, 719], head: [638, 494], jar: [519, 740] },
};

/** Places in the second look (now all of them), each with its own face, head and jar positions. */
const PLACE_VIEWS: Partial<Record<MallowPlace, Record<MallowView, ViewMeta>>> = {
  subway: {
    wide: { w: 1920, h: 1080, face: [818, 204, 1119, 418], head: [1073, 231], jar: [899, 469] },
    tall: { w: 1080, h: 1920, face: [282, 379, 643, 628], head: [591, 402], jar: [380, 702] },
  },
  meadow: {
    wide: { w: 1920, h: 1080, face: [818, 204, 1119, 418], head: [1073, 231], jar: [899, 469] },
    tall: { w: 1080, h: 1920, face: [282, 379, 643, 628], head: [591, 402], jar: [380, 702] },
  },
  forest: {
    wide: { w: 1920, h: 1080, face: [815, 207, 1113, 419], head: [1065, 230], jar: [902, 475] },
    tall: { w: 1080, h: 1920, face: [278, 382, 635, 629], head: [581, 400], jar: [384, 708] },
  },
  rain: {
    wide: { w: 1920, h: 1080, face: [818, 204, 1119, 418], head: [1073, 231], jar: [899, 469] },
    tall: { w: 1080, h: 1920, face: [282, 379, 643, 628], head: [591, 402], jar: [380, 702] },
  },
  beach: {
    wide: { w: 1920, h: 1080, face: [818, 204, 1119, 418], head: [1073, 231], jar: [899, 469] },
    tall: { w: 1080, h: 1920, face: [282, 379, 643, 628], head: [591, 402], jar: [380, 702] },
  },
};

export const mallowView = (place: MallowPlace, view: MallowView): ViewMeta => PLACE_VIEWS[place]?.[view] ?? MALLOW_VIEWS[view];

export const MALLOW_PLACES = ["meadow", "forest", "subway", "rain", "beach"] as const;
export type MallowPlace = (typeof MALLOW_PLACES)[number];

export const mallowSrc = (place: MallowPlace, view: MallowView, part: MallowFace | "base") => `/mallow/${place}/${view}-${part}.webp`;
