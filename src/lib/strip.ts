// The phone version of the drive: the whole street, photographed ahead of time by tools/bake.mjs. Both sides must agree on these numbers.
/** The camera leans back this much, in radians. */
export const PITCH = 0.27;
const COS = Math.cos(PITCH);
export const STRIP = {
  /** Pixels per unit across. Up the road the lean makes everything a little shorter. */
  scale: 1.25, rows: 1.25 * COS,
  /** Each piece, in pixels. */
  wide: 1176, tall: 1280, pieces: 16,
  /** Extra rows at each end of a piece, repeated from its neighbours and never shown: some phones spoil the outermost rows of a picture. */
  spare: 32,
  /** Where the first piece starts along the road. */
  from: -60,
  /** Distance from the van to the middle of the screen. */
  back: 305.5,
};
export const LEAN = COS;
/** Length of road in one piece. */
export const PIECE = STRIP.tall / STRIP.rows;
/** Vehicle pictures: one row by night, one by day. */
export const CAR = { wide: 112, long: 256 };
export const CARS = [['van', 0xffffff], ['suv', 0x1f4674], ['suv', 0x8e1a14], ['sedan', 0xd8d4c8], ['sedan', 0x2a574b], ['sedan', 0xa8651f], ['truck', 0x858c93], ['truck', 0x1c2025]] as const;
