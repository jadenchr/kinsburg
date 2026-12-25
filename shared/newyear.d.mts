// Types for newyear.mjs (New Year resolutions: comments that go up on the wish wall).
export declare const RESOLUTIONS: { year: number; from: number; to: number };
export declare const RESOLUTION_MAX: number;
export declare function parseResolution(text: unknown): string | null;
export declare function asksResolution(text: unknown): boolean;
export declare function checkResolution(text: unknown): { ok: true; text: string } | { ok: false; why: 'rude' | 'personal' | 'unreadable' };
