import assert from "node:assert/strict";
import test, { mock } from "node:test";
import QRCode from "qrcode";
import { battlePrintFilename, battlePrintPages, battlePrintSignature, DEFAULT_PRINT_OPTIONS, PRINT_FIELDS } from "../src/battle-print";
import { DEFAULT_THEME } from "../src/battle-theme";
import { createContestantQrLoader } from "../src/contestant-qr";
import { encodeLnurl } from "../src/lnurl";
import { mockSession } from "../src/mock-session";

const session = {
  ...mockSession, id: "event-2026", title: "ビットコイン 応援バトル", theme: { ...DEFAULT_THEME, left: "#0067bb", right: "#ff0000" },
  contestants: {
    left: { side: "left" as const, displayName: "青チーム", lightningAddress: "blue@example.com" },
    right: { side: "right" as const, displayName: "赤チーム", lightningAddress: "red@example.com" }
  }
};

test("print uses each saved participant color and a public URL without admin parameters", () => {
  const pages = battlePrintPages(session, "https://example.com/zap-battle/event-2026/display?admin=1&create=1#private", DEFAULT_PRINT_OPTIONS);
  assert.equal(pages.length, 2);
  assert.equal(pages[0].color, "#0067bb");
  assert.equal(pages[1].color, "#ff0000");
  assert.equal(pages[0].url, "https://example.com/zap-battle/event-2026/display");
  assert.equal(pages[0].displayName, "青チーム");
});

test("checkboxes omit content, select one side, and never expose the inactive solo side", () => {
  const options = { ...DEFAULT_PRINT_OPTIONS, title: false, url: false, lightningAddress: false, color: false, sides: { left: false, right: true } };
  const pages = battlePrintPages(session, "https://example.com", options);
  assert.equal(pages.length, 1);
  assert.equal(pages[0].side, "right");
  for (const field of ["title", "url", "lightningAddress", "color"] as const) assert.equal(pages[0][field], undefined);
  assert.deepEqual(battlePrintPages({ ...session, mode: "solo" }, "https://example.com", options), []);
  assert.equal(battlePrintPages({ ...session, mode: "solo" }, "https://example.com", DEFAULT_PRINT_OPTIONS).length, 1);
  const empty = { ...DEFAULT_PRINT_OPTIONS };
  for (const field of PRINT_FIELDS) empty[field] = false;
  empty.color = true;
  assert.deepEqual(battlePrintPages(session, "https://example.com", empty), []);
});

test("print settings detect recipient and paper content changes but ignore live score updates", () => {
  const original = battlePrintSignature(session);
  assert.equal(battlePrintSignature({ ...session, startsAt: 100, status: "live", updatedAt: 200 }), original);
  assert.notEqual(battlePrintSignature({ ...session, title: "別のバトル" }), original);
  assert.notEqual(battlePrintSignature({ ...session, contestants: { ...session.contestants, left: { ...session.contestants.left, lightningAddress: "new@example.com" } } }), original);
  assert.notEqual(battlePrintSignature({ ...session, theme: { ...session.theme, left: "#ffffff" } }), original);
  assert.equal(battlePrintFilename("../../event?admin=1"), "______event_admin_1-qr.pdf");
});

test("print QR encodes exactly the display destination, with high resolution and a quiet zone", async () => {
  const lnurlPayUrl = "https://example.com/l?s=event-2026&side=left";
  const fetch = mock.method(globalThis, "fetch", async () => Response.json({ lnurlPayUrl }));
  try {
    const load = createContestantQrLoader({ width: 1600, margin: 4 });
    const data = await load(session.id, session.contestants.left);
    assert.equal(data, await QRCode.toDataURL(`lightning:${encodeLnurl(lnurlPayUrl)}`, {
      width: 1600, margin: 4, errorCorrectionLevel: "L", color: { dark: "#050505", light: "#ffffff" }
    }));
    assert.equal(await load(session.id, session.contestants.left), data);
    assert.equal(fetch.mock.callCount(), 1);
  } finally { fetch.mock.restore(); }
});
