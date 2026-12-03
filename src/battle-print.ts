import { normalizeTheme } from "@/src/battle-theme";
import { activeContestantSides } from "@/src/session-mode";
import type { BattleSide, ZapBattleSession } from "@/src/types";

export const PRINT_FIELDS = ["qr", "color", "displayName", "lightningAddress", "title", "url"] as const;
export type PrintField = typeof PRINT_FIELDS[number];
export type BattlePrintOptions = Record<PrintField, boolean> & { sides: Record<BattleSide, boolean> };
export const DEFAULT_PRINT_OPTIONS: BattlePrintOptions = {
  qr: true, color: true, displayName: true, lightningAddress: true, title: true, url: true,
  sides: { left: true, right: true }
};

export type BattlePrintPage = {
  side: BattleSide;
  qr: boolean;
  color?: string;
  displayName?: string;
  lightningAddress?: string;
  title?: string;
  url?: string;
};

export function hasPrintContent(options: BattlePrintOptions): boolean {
  return PRINT_FIELDS.some(field => field !== "color" && options[field]);
}

export function battlePrintPages(session: ZapBattleSession, origin: string, options: BattlePrintOptions): BattlePrintPage[] {
  if (!hasPrintContent(options)) return [];
  const theme = normalizeTheme(session.theme);
  // Construct a public URL from scratch: admin/create queries and fragments never belong on paper.
  const url = new URL(`/zap-battle/${encodeURIComponent(session.id)}/display`, origin).href;
  return activeContestantSides(session).filter(side => options.sides[side]).map(side => {
    const contestant = session.contestants[side];
    return {
      side,
      qr: options.qr,
      color: options.color ? theme[side] : undefined,
      displayName: options.displayName ? contestant.displayName.trim() || (side === "left" ? "Player 1" : "Player 2") : undefined,
      lightningAddress: options.lightningAddress ? contestant.lightningAddress.trim() : undefined,
      title: options.title ? session.title.trim() || session.id : undefined,
      url: options.url ? url : undefined
    };
  });
}

// Only changes affecting the printed sign need another save before export.
export function battlePrintSignature(session: ZapBattleSession): string {
  const theme = normalizeTheme(session.theme);
  return JSON.stringify({
    id: session.id, mode: session.mode ?? "battle", title: session.title,
    leftColor: theme.left, rightColor: theme.right,
    contestants: activeContestantSides(session).map(side => ({
      side, displayName: session.contestants[side].displayName,
      lightningAddress: session.contestants[side].lightningAddress
    }))
  });
}

export function battlePrintFilename(sessionId: string): string {
  return `${sessionId.replace(/[^a-zA-Z0-9_-]/g, "_") || "zap-battle"}-qr.pdf`;
}
