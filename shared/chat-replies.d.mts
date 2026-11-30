export type ChatKind =
  | { kind: string; thing?: string; emoji?: string; home?: string; job?: number; pet?: string; stat?: string; friend?: string }
  | { skip: string };
export declare const CHAT: Record<string, string[]>;
export declare function chatKind(text: string | null | undefined, ownAccount?: string): ChatKind;
export declare function fillChat(tpl: string, v: Record<string, string | number | null | undefined>): string | null;
