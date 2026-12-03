"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  battlePrintFilename, battlePrintPages, battlePrintSignature, DEFAULT_PRINT_OPTIONS, PRINT_FIELDS,
  type BattlePrintPage, type PrintField
} from "@/src/battle-print";
import { downloadBattlePrintPdf, renderBattlePrintPage } from "@/src/battle-print-renderer";
import { createContestantQrLoader } from "@/src/contestant-qr";
import { activeContestantSides } from "@/src/session-mode";
import type { ZapBattleSession } from "@/src/types";

const FIELD_LABELS: Record<PrintField, { ja: string; en: string }> = {
  qr: { ja: "QRコード", en: "QR code" },
  color: { ja: "参加者の設定色", en: "Participant colors" },
  displayName: { ja: "参加者名", en: "Participant names" },
  lightningAddress: { ja: "ライトニングアドレス", en: "Lightning Address" },
  title: { ja: "バトル名・イベント名", en: "Battle / event title" },
  url: { ja: "バトルの公開URL", en: "Public display URL" }
};

export function BattlePrint({ session, savedSession, disabled, locale }: {
  session: ZapBattleSession;
  savedSession: ZapBattleSession | null;
  disabled: boolean;
  locale: "ja" | "en";
}) {
  const ja = locale === "ja";
  const [options, setOptions] = useState(DEFAULT_PRINT_OPTIONS);
  const [origin, setOrigin] = useState("");
  const [loadQr] = useState(() => createContestantQrLoader({ width: 1600, margin: 4 }));
  const [prepared, setPrepared] = useState<{ pages: BattlePrintPage[]; canvases: HTMLCanvasElement[] } | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [downloaded, setDownloaded] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);
  const printSession = savedSession ?? session;
  const signature = battlePrintSignature(printSession);
  const unsaved = !savedSession || battlePrintSignature(session) !== signature;
  const pages = useMemo(() => origin ? battlePrintPages(printSession, origin, options) : [], [signature, origin, options]);
  const canvases = useMemo(() => prepared?.pages === pages ? prepared.canvases : [], [prepared, pages]);
  const missingAddress = options.qr && pages.some(page => !printSession.contestants[page.side].lightningAddress.trim());
  const ready = !disabled && !unsaved && !missingAddress && !preparing && !failed && canvases.length > 0 && canvases.length === pages.length;

  useEffect(() => { setOrigin(window.location.origin); }, []);

  useEffect(() => {
    let cancelled = false;
    setPrepared(null);
    setFailed(false);
    setDownloaded(false);
    if (!pages.length || missingAddress || unsaved || disabled) {
      setPreparing(false);
      return;
    }
    setPreparing(true);
    async function prepare() {
      try {
        const next = await Promise.all(pages.map(async page => {
          const qr = page.qr ? await loadQr(printSession.id, printSession.contestants[page.side]) : undefined;
          return renderBattlePrintPage(page, qr);
        }));
        if (!cancelled) setPrepared({ pages, canvases: next });
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setPreparing(false);
      }
    }
    void prepare();
    return () => { cancelled = true; };
  }, [pages, missingAddress, unsaved, disabled, loadQr, retry]);

  useEffect(() => {
    const preview = previewRef.current;
    if (!preview) return;
    preview.replaceChildren(...canvases);
    for (const [index, canvas] of canvases.entries()) {
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", `${ja ? "印刷プレビュー" : "Print preview"}: ${printSession.contestants[pages[index].side].displayName}`);
    }
  }, [canvases, ja, pages]);

  async function download() {
    if (!ready || working) return;
    setWorking(true);
    setDownloaded(false);
    try {
      await downloadBattlePrintPdf(canvases, battlePrintFilename(printSession.id), printSession.title);
      setDownloaded(true);
    } catch {
      setFailed(true);
    } finally {
      setWorking(false);
    }
  }

  return (
    <section className="battle-print admin-card" aria-label={ja ? "印刷用PDF" : "Printable PDF"}>
      <div className="battle-print-heading">
        <div>
          <h2>{ja ? "印刷用PDF" : "Printable PDF"}</h2>
          <p>{ja ? "大きなQRを、客席やテーブルにも。参加者ごとにA4縦1枚で作成します。" : "Place large QR signs around the venue. One A4 portrait page per participant."}</p>
        </div>
        <span className="battle-print-format">A4 · {ja ? `${pages.length}枚` : `${pages.length} ${pages.length === 1 ? "page" : "pages"}`}</span>
      </div>
      <div className="battle-print-layout">
        <div className="battle-print-controls">
          <fieldset disabled={working}>
            <legend>{ja ? "掲載する項目" : "Include on each page"}</legend>
            <div className="battle-print-fields">
              {PRINT_FIELDS.map(field => <label className="checkbox-field" key={field}>
                <input type="checkbox" checked={options[field]} onChange={event => setOptions(current => ({ ...current, [field]: event.target.checked }))} />
                <span>{FIELD_LABELS[field][locale]}</span>
              </label>)}
            </div>
          </fieldset>
          <fieldset disabled={working}>
            <legend>{ja ? "印刷する参加者" : "Participants to print"}</legend>
            {activeContestantSides(printSession).map(side => <label className="checkbox-field" key={side}>
              <input type="checkbox" checked={options.sides[side]} onChange={event => setOptions(current => ({ ...current, sides: { ...current.sides, [side]: event.target.checked } }))} />
              <span>{printSession.contestants[side].displayName.trim() || (side === "left" ? "Player 1" : "Player 2")}</span>
            </label>)}
          </fieldset>
          <p className="battle-print-note">{ja
            ? "保存済みの設定を使用します。QRは公開画面と同じ送信先です。同じイベントID・参加者側なら、開始・終了しても変わりません。"
            : "Uses saved settings and the same QR destination as the display. QR codes stay fixed for the same event ID and participant side across starts and ends."}</p>
          <p className="battle-print-note">{ja
            ? "参加者を入れ替えた場合や、名前・色・URLを変更した場合は、配布済みの用紙も差し替えてください。"
            : "Replace printed signs when changing participants, names, colors or URLs."}</p>
          {unsaved ? <p className="battle-print-warning" role="status">{ja ? "印刷する内容に未保存の変更があります。先に「保存」を押してください。" : "Save your changes before creating the PDF."}</p>
            : missingAddress ? <p className="battle-print-warning" role="status">{ja ? "選択した参加者のライトニングアドレスを設定・保存してください。" : "Set and save a Lightning Address for each selected participant."}</p>
            : !pages.length ? <p className="battle-print-warning" role="status">{ja ? "参加者と、色以外の掲載項目を1つ以上選んでください。" : "Select a participant and at least one content item besides color."}</p> : null}
          {failed ? <p className="battle-print-warning" role="alert">{ja ? "PDFを準備できませんでした。接続とライトニングアドレスを確認してください。" : "Could not prepare the PDF. Check your connection and Lightning Addresses."} <button className="button" type="button" onClick={() => setRetry(value => value + 1)}>{ja ? "再試行" : "Retry"}</button></p> : null}
          <div className="battle-print-download">
            <button className="button primary" type="button" disabled={!ready || working} onClick={() => void download()}>
              {working ? ja ? "PDFを作成中…" : "Creating PDF…" : preparing ? ja ? "PDFを準備中…" : "Preparing PDF…" : ja ? "PDFをダウンロード" : "Download PDF"}
            </button>
            <span role="status">{downloaded ? ja ? "PDFを作成しました" : "PDF created" : ""}</span>
          </div>
        </div>
        <div className="battle-print-preview-area" aria-busy={preparing}>
          <p>{ja ? "印刷プレビュー" : "Print preview"}</p>
          <div className="battle-print-previews" ref={previewRef} />
          {!canvases.length ? <div className="battle-print-placeholder">{preparing ? ja ? "PDFを準備中…" : "Preparing PDF…" : ja ? "準備ができると、ここに用紙を表示します。" : "Your print preview will appear here."}</div> : null}
        </div>
      </div>
    </section>
  );
}
