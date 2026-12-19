// Types for doomsday.mjs (Kinsburg Doomsday: drawn residents pick HERO or VILLAIN and get a role).
export type Side = 'hero' | 'villain';
export interface DoomRole {
  /** which costume the map draws (src/city/doomsday-overlay.ts) */
  look: string;
  name: string;
  emoji: string;
  power: string;
}
export declare const DRAW_DEFAULT: number;
export declare const DRAW_MAX: number;
export declare const HOURS_DEFAULT: number;
export declare const HEROES: readonly DoomRole[];
export declare const VILLAINS: readonly DoomRole[];
export declare const BOSS: DoomRole;
export declare function castOf(side: Side): readonly DoomRole[];
export declare function roleOf(side: Side, i: number): DoomRole;
export declare function parseSide(text: unknown): Side | null;
