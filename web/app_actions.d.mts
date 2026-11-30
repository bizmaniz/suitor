export function extractJsonObjectAt(text: string, start: number): string;
export function extractAppActions(value: string): Array<Record<string, unknown> & { type?: string }>;
export function scanDecisionIsHidden(entry?: { decision?: string }): boolean;
export function hasUiScore(value: unknown): boolean;
export function fitLabel(card?: { score?: unknown }, shortlistFloor?: number): { label: string; tone: string };
