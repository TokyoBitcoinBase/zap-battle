"use client";

import { BattleZapSettings } from "@/src/ui/battle-zap-settings";
import { BattleThemeEditor } from "@/src/ui/battle-theme-editor";
import { BattlePrint } from "@/src/ui/battle-print";
import Link from "next/link";
import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { verifyEvent } from "nostr-tools/pure";
import { SimplePool } from "nostr-tools/pool";
import { readBrowserStorage, writeBrowserStorage } from "@/src/browser-storage";
import { cleanupTemporaryProfile, createTemporaryProfile } from "@/src/nostr-temp-profile";
import { normalizeNostrPubkey } from "@/src/nostr-pubkey";
import { relaysFromEnv } from "@/src/relays";
import type { BattleSide, Contestant, ZapBattleSession } from "@/src/types";
import { activeContestantSides, sessionMode } from "@/src/session-mode";

type SessionResponse = {
  session: ZapBattleSession;
};

type NostrEvent = {
  id: string;
  pubkey: string;
  created_at: number;
  kind: number;
  tags: string[][];
  content: string;
  sig: string;
};

type AdminLocale = "en" | "ja";

const ADMIN_COPY = {
  en: {
    clearResultsConfirm: "Clear results and comments? Player info and Lightning Addresses will remain.",
    clearResultsSaved: "Results and comments were cleared. Player info remains.",
    clearPlayerConfirm: "Clear this player? Display name, Lightning Address, and Nostr profile link will be removed.",
    clearResults: "Clear results",
    clear: "Clear",
    copyIframeFailed: "Could not copy iframe code.",
    copied: "Copied",
    copyIframe: "Copy iframe",
    create: "Create",
    creatingTemp: "Creating temporary Nostr profile...",
    createTempFailed: "Could not create temporary Nostr profile.",
    createTempMissing: "Display name and Lightning Address are required for instant creation.",
    createTempSaved: "Temporary Nostr profile created and saved to the session.",
    createMissingTemps: "Create temporary Nostr profiles for players without Nostr accounts",
    createMissingTempsNote: "Uses the entered display name and Lightning Address, then stores the temporary keys only in this browser.",
    deleteConfirm: "Deactivate this display URL? The public display will become unavailable and app-created temporary profiles will be cleared when this browser still has their keys. The URL route remains reusable, and prior events or Zap receipts may remain on Nostr relays.",
    deleteFailed: "Could not deactivate this URL.",
    deleteSaved: "Display URL deactivated.",
    deleteSavedPartial: "Display URL deactivated, but one or more temporary Nostr profiles could not be cleared.",
    deleteUrlData: "Deactivate URL",
    deleting: "Deactivating URL...",
    displayName: "Display name",
    displayNameNote: "Use only a public nickname or stage name. Do not enter a legal name unless the contestant has approved public display.",
    iframeTitle: "WordPress iframe",
    lightningAddress: "Lightning Address",
    loadingFailed: "Could not load session.",
    loading: "Loading",
    minutes: "Minutes",
    nostrProfile: "Nostr public key / npub (optional)",
    nostrProfilePlaceholder: "npub1... or hex pubkey",
    profileLoad: "Load profile",
    profileLoadFailed: "Could not load Nostr profile.",
    profileLoadInvalid: "Enter a valid Nostr public key or npub.",
    profileLoadMissing: "No Nostr profile metadata was found.",
    profileLoadNoFields: "Nostr profile found, but it did not include a display name or Lightning Address.",
    profileLoaded: "Nostr profile loaded.",
    createDisabledExistingNostr: "Clear the Nostr public key before creating a temporary profile.",
    openDisplayTab: "Open display tab",
    productionTokenPlaceholder: "Required in production",
    resetConfirm: "Reset everything? Player info, Lightning Addresses, timer, and results will be cleared.",
    resetAll: "All Reset",
    resetting: "Resetting...",
    resetFailed: "Could not reset.",
    resetSaved: "Reset complete. Temporary profiles were cleared where possible.",
    save: "Save",
    saveFailed: "Could not save.",
    saveNeedsNostr: "Start will require a Nostr profile for {players}. Use Create or enter a Nostr profile link/pubkey before Start.",
    saveWithTempProfiles: "Save + Create Nostr Profiles",
    saving: "Saving...",
    saved: "Saved. The display screen will update.",
    savedWithTempProfiles: "Temporary Nostr profiles created and saved. The display screen will update.",
    seconds: "Seconds",
    setupDescription: "Enter public nicknames and Lightning Addresses, then use the display URL in WordPress.",
    setupTitle: "Battle setup",
    statusDraft: "Draft",
    statusEnded: "Ended",
    statusLive: "Live",
    statusPaused: "Paused",
    temporaryProfileNote: "App-created temporary profile. Clear will blank this player and publish blank metadata if this browser still has the key.",
    temporaryProfileMissingPubkey: "Temporary profile data is incomplete. Use Create again or enter a Nostr public key / npub before Start.",
    tempCleaned: "Temporary Nostr profile was cleared and removed from the session.",
    tempCleanedLocalOnly: "No temporary key was found in this browser, so it was only removed from the session.",
    tempCleaning: "Clearing temporary Nostr profile...",
    tempCleanFailed: "Could not clear temporary Nostr profile.",
    title: "Battle title",
    time: "Battle time",
    token: "管理トークン",
    working: "Working..."
  },
  ja: {
    clearResultsConfirm: "集計とコメントをリセットしますか？参加者情報とライトニングアドレスは残ります。",
    clearResultsSaved: "集計とコメントをリセットしました。参加者情報は残しています。",
    clearPlayerConfirm: "このプレイヤー欄をクリアしますか？表示名、ライトニングアドレス、Nostrプロフィール連携が消えます。",
    clearResults: "集計をリセット",
    clear: "クリア",
    copyIframeFailed: "iframeコードをコピーできませんでした。",
    copied: "コピーしました",
    copyIframe: "iframeをコピー",
    create: "作成",
    creatingTemp: "一時Nostrプロフィールを作成しています...",
    createTempFailed: "一時Nostrプロフィールを作成できませんでした。",
    createTempMissing: "作成には表示名とライトニングアドレスが必要です。",
    createTempSaved: "一時Nostrプロフィールを作成し、セッションへ保存しました。",
    createMissingTemps: "Nostrアカウントがないプレイヤー用に一時Nostrプロフィールを作成する",
    createMissingTempsNote: "入力済みの表示名とライトニングアドレスを使います。一時鍵はこのブラウザにのみ保存されます。",
    deleteConfirm: "この表示URLを無効化しますか？公開画面は利用できなくなり、このブラウザに鍵がある一時Nostrプロフィールは可能な範囲で空にします。URLのルートは再利用できますが、過去イベントやZap履歴がNostrリレーから完全に消える保証はありません。",
    deleteFailed: "URLを無効化できませんでした。",
    deleteSaved: "表示URLを無効化しました。",
    deleteSavedPartial: "表示URLを無効化しましたが、一部の一時Nostrプロフィールを空にできませんでした。",
    deleteUrlData: "URLを無効化",
    deleting: "URLを無効化しています...",
    displayName: "表示名",
    displayNameNote: "公開可能なニックネームまたはステージネームを使ってください。本人が公開を許可していない本名は入力しないでください。",
    iframeTitle: "WordPress iframe",
    loadingFailed: "セッションを読み込めませんでした。",
    loading: "読み込み中",
    minutes: "分",
    lightningAddress: "ライトニングアドレス",
    nostrProfile: "Nostr公開鍵 / npub（任意）",
    nostrProfilePlaceholder: "npub1... または hex公開鍵",
    profileLoad: "プロフィール読込",
    profileLoadFailed: "Nostrプロフィールを読み込めませんでした。",
    profileLoadInvalid: "有効なNostr公開鍵またはnpubを入力してください。",
    profileLoadMissing: "Nostrプロフィール情報が見つかりませんでした。",
    profileLoadNoFields: "Nostrプロフィールは見つかりましたが、表示名またはライトニングアドレスが含まれていません。",
    profileLoaded: "Nostrプロフィールを読み込みました。",
    createDisabledExistingNostr: "一時プロフィールを作成するには、先にNostr公開鍵をクリアしてください。",
    openDisplayTab: "表示タブを開く",
    productionTokenPlaceholder: "本番環境では必須",
    resetConfirm: "すべてリセットしますか？参加者情報、ライトニングアドレス、タイマー、集計が消えます。",
    resetAll: "全リセット",
    resetting: "リセットしています...",
    resetFailed: "リセットできませんでした。",
    resetSaved: "リセットしました。一時プロフィールは可能な範囲で空にしました。",
    save: "保存",
    saveFailed: "保存できませんでした。",
    saveNeedsNostr: "{players} は開始前にNostrプロフィールが必要です。作成を押すか、Nostr公開鍵 / npubを入力してください。",
    saveWithTempProfiles: "保存 + Nostrプロフィール作成",
    saving: "保存しています...",
    saved: "保存しました。表示画面に反映されます。",
    savedWithTempProfiles: "一時Nostrプロフィールを作成して保存しました。表示画面に反映されます。",
    seconds: "秒",
    setupDescription: "公開可能なニックネームとライトニングアドレスを入力して、WordPressに貼る表示URLを作ります。",
    setupTitle: "バトル設定",
    statusDraft: "開始待ち",
    statusEnded: "終了",
    statusLive: "ライブ",
    statusPaused: "停止中",
    temporaryProfileNote: "アプリが作成した一時プロフィールです。クリアするとこのプレイヤー欄を空にし、このブラウザに鍵がある場合は空のプロフィール情報を公開します。",
    temporaryProfileMissingPubkey: "一時プロフィール情報が不完全です。開始前にもう一度作成を押すか、Nostr公開鍵 / npubを入力してください。",
    tempCleaned: "一時Nostrプロフィールを空にし、セッションから外しました。",
    tempCleanedLocalOnly: "このブラウザに一時鍵がないため、セッションからのみ外しました。",
    tempCleaning: "一時Nostrプロフィールを空にしています...",
    tempCleanFailed: "一時Nostrプロフィールを空にできませんでした。",
    title: "バトル名",
    time: "バトル時間",
    token: "Admin token",
    working: "処理中..."
  }
} satisfies Record<AdminLocale, Record<string, string>>;

const DEFAULT_SESSION: ZapBattleSession = {
  id: "",
  title: "Dance Battle",
  status: "draft",
  startsAt: null,
  endsAt: null,
  durationSeconds: 10 * 60,
  graceSeconds: 30,
  contestants: {
    left: {
      side: "left",
      displayName: "",
      lightningAddress: ""
    },
    right: {
      side: "right",
      displayName: "",
      lightningAddress: ""
    }
  }
};

export function BattleAdminEditor({
  compact = false,
  locale = "en",
  onSessionChange,
  onSessionDelete,
  sessionId
}: {
  compact?: boolean;
  locale?: AdminLocale;
  onSessionChange?(session: ZapBattleSession): void;
  onSessionDelete?(message: string): void;
  sessionId: string;
}) {
  const copy = ADMIN_COPY[locale];
  const [session, setSession] = useState<ZapBattleSession>({ ...DEFAULT_SESSION, id: sessionId });
  const [savedSession, setSavedSession] = useState<ZapBattleSession | null>(null);
  const solo = sessionMode(session) === "solo";
  const ja = locale === "ja";
  const [durationDraft, setDurationDraft] = useState(() => durationInputParts(DEFAULT_SESSION.durationSeconds));
  const [loading, setLoading] = useState(true);
  const [zapSettingsValid, setZapSettingsValid] = useState(true);
  const [imageUploading, setImageUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const [iframeCopied, setIframeCopied] = useState(false);
  const [adminToken, setAdminToken] = useState("");
  const [adminTokenLoaded, setAdminTokenLoaded] = useState(false);
  const [createMissingTemporaryProfiles, setCreateMissingTemporaryProfiles] = useState(true);
  const [profileLoadingSide, setProfileLoadingSide] = useState<BattleSide | null>(null);
  const displayUrl = `/zap-battle/${encodeURIComponent(sessionId)}/display`;
  const absoluteDisplayUrl = useAbsoluteUrl(displayUrl);
  const iframeCode = `<iframe src="${absoluteDisplayUrl}" style="width:100%;min-height:900px;border:0;" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" title="${solo ? "Solo Zap" : "Zap Battle"}"></iframe>`;
  const missingTemporaryProfileSides = temporaryProfileCandidateSides(session);
  const shouldCreateMissingTemporaryProfiles = createMissingTemporaryProfiles && missingTemporaryProfileSides.length > 0;

  useEffect(() => {
    setAdminTokenLoaded(false);
    setSavedSession(null);
    const storedToken = readStoredAdminToken(sessionId);
    setAdminToken(storedToken);
    setAdminTokenLoaded(true);
    let cancelled = false;
    async function loadSession() {
      try {
        setLoading(true);
        const response = await fetch(`/api/zap-live/sessions/${encodeURIComponent(sessionId)}`, {
          cache: "no-store",
          headers: adminHeaders(storedToken)
        });
        if (!response.ok) throw new Error("Could not load battle data.");
        const json = await response.json() as SessionResponse;
        if (!cancelled) {
          setSession(json.session);
          setSavedSession(json.session);
          setDurationDraft(durationInputParts(json.session.durationSeconds));
        }
      } catch (error) {
        if (!cancelled) setStatus(error instanceof Error ? error.message : "Could not load battle data.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadSession();
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  useEffect(() => {
    if (!adminTokenLoaded) return;
    writeStoredAdminToken(adminToken, sessionId);
  }, [adminToken, adminTokenLoaded, sessionId]);

  async function saveSession(
    nextSession = session,
    successMessage = copy.saved,
    options: { createMissingTemporaryProfiles?: boolean } = {}
  ) {
    setSaving(true);
    setStatus(copy.saving);
    try {
      let sessionToSave = nextSession;
      const createMissing = options.createMissingTemporaryProfiles ?? false;
      if (createMissing) {
        sessionToSave = await withTemporaryProfilesForMissingContestants(nextSession);
      }
      const response = await fetch(`/api/zap-live/sessions/${encodeURIComponent(sessionId)}`, {
        method: "PUT",
        headers: adminHeaders(adminToken),
        body: JSON.stringify(sessionToSave)
      });
      const json = await response.json().catch(() => ({})) as Partial<SessionResponse> & { errors?: string[] };
      if (!response.ok) throw new Error(json.errors?.join(" / ") || copy.saveFailed);
      if (!json.session) throw new Error(copy.saveFailed);
      setSession(json.session);
      setSavedSession(json.session);
      onSessionChange?.(json.session);
      setStatus(saveStatusMessage(json.session, successMessage, copy));
    } catch (error) {
      setStatus(error instanceof Error ? error.message : copy.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  async function createInstantContestant(side: BattleSide) {
    const contestant = session.contestants[side];
    if (!contestant.displayName.trim() || !contestant.lightningAddress.trim()) {
      setStatus(copy.createTempMissing);
      return;
    }
    setSaving(true);
    setStatus(copy.creatingTemp);
    try {
      const { pubkey } = await createTemporaryProfile({ sessionId, contestant });
      const nextSession = updateContestant(session, side, {
        ...contestant,
        nostrPubkey: pubkey,
        temporaryProfile: true
      });
      setSession(nextSession);
      await saveSession(nextSession, copy.saved);
      setStatus(copy.createTempSaved);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : copy.createTempFailed);
    } finally {
      setSaving(false);
    }
  }

  async function loadNostrProfile(side: BattleSide) {
    const contestant = session.contestants[side];
    const pubkey = normalizeNostrPubkey(contestant.nostrPubkey);
    if (!pubkey) {
      setStatus(copy.profileLoadInvalid);
      return;
    }
    setProfileLoadingSide(side);
    setStatus("");
    try {
      const profile = await fetchNostrProfile(pubkey);
      if (!profile) {
        setStatus(copy.profileLoadMissing);
        return;
      }
      if (!profile.displayName && !profile.lightningAddress && !profile.profileImageUrl) {
        setStatus(copy.profileLoadNoFields);
        setContestant(setSession, side, { ...contestant, nostrPubkey: pubkey, temporaryProfile: false });
        return;
      }
      const nextContestant: Contestant = {
        ...contestant,
        displayName: profile.displayName || contestant.displayName,
        lightningAddress: profile.lightningAddress || contestant.lightningAddress,
        nostrPubkey: pubkey,
        profileImageUrl: profile.profileImageUrl || contestant.profileImageUrl,
        temporaryProfile: false
      };
      setContestant(setSession, side, nextContestant);
      setStatus(copy.profileLoaded);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : copy.profileLoadFailed);
    } finally {
      setProfileLoadingSide(null);
    }
  }

  async function withTemporaryProfilesForMissingContestants(nextSession: ZapBattleSession): Promise<ZapBattleSession> {
    let updatedSession = nextSession;
    for (const side of temporaryProfileCandidateSides(nextSession)) {
      const contestant = updatedSession.contestants[side];
      const { pubkey } = await createTemporaryProfile({ sessionId, contestant });
      updatedSession = updateContestant(updatedSession, side, {
        ...contestant,
        nostrPubkey: pubkey,
        temporaryProfile: true
      });
    }
    setSession(updatedSession);
    return updatedSession;
  }

  async function cleanupInstantContestant(side: BattleSide) {
    const contestant = session.contestants[side];
    const confirmed = window.confirm(copy.clearPlayerConfirm);
    if (!confirmed) return;
    setSaving(true);
    setStatus(copy.tempCleaning);
    try {
      const result = await cleanupTemporaryProfile({
        sessionId,
        side,
        expectedPubkey: contestant.temporaryProfile ? contestant.nostrPubkey : undefined
      });
      const nextSession = updateContestant(session, side, {
        side,
        displayName: "",
        lightningAddress: "",
        nostrPubkey: undefined,
        profileImageUrl: undefined,
        temporaryProfile: false
      });
      setSession(nextSession);
      await saveSession(nextSession);
      setStatus(result === "cleaned"
        ? copy.tempCleaned
        : copy.tempCleanedLocalOnly);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : copy.tempCleanFailed);
    } finally {
      setSaving(false);
    }
  }

  async function resetBattle() {
    const confirmed = window.confirm(copy.resetConfirm);
    if (!confirmed) return;
    setSaving(true);
    setStatus(copy.resetting);
    try {
      await Promise.all((["left", "right"] as BattleSide[]).map(async (side) => {
        const contestant = session.contestants[side];
        if (!contestant.temporaryProfile) return;
        await cleanupTemporaryProfile({
          sessionId,
          side,
          expectedPubkey: contestant.nostrPubkey
        }).catch(() => undefined);
      }));
      const nextSession: ZapBattleSession = {
        ...DEFAULT_SESSION,
        id: sessionId,
        mode: sessionMode(session),
        title: solo ? "Solo Zap" : DEFAULT_SESSION.title,
        updatedAt: Math.floor(Date.now() / 1000)
      };
      setSession(nextSession);
      setDurationDraft(durationInputParts(nextSession.durationSeconds));
      await saveSession(nextSession);
      setStatus(copy.resetSaved);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : copy.resetFailed);
    } finally {
      setSaving(false);
    }
  }

  async function clearResults() {
    const confirmed = window.confirm(copy.clearResultsConfirm);
    if (!confirmed) return;
    const nextSession: ZapBattleSession = {
      ...session,
      status: "draft",
      startsAt: null,
      endsAt: null,
      finalResult: undefined,
      updatedAt: Math.floor(Date.now() / 1000)
    };
    setSession(nextSession);
    await saveSession(nextSession, copy.clearResultsSaved);
  }

  async function deleteBattleSession() {
    const confirmed = window.confirm(copy.deleteConfirm);
    if (!confirmed) return;
    setSaving(true);
    setStatus(copy.deleting);
    try {
      const response = await fetch(`/api/zap-live/sessions/${encodeURIComponent(sessionId)}`, {
        method: "DELETE",
        headers: adminHeaders(adminToken)
      });
      const json = await response.json().catch(() => ({})) as { errors?: string[] };
      if (!response.ok) throw new Error(json.errors?.join(" / ") || copy.deleteFailed);
      const cleanupResults = await Promise.all((["left", "right"] as BattleSide[])
        .filter((side) => session.contestants[side].temporaryProfile)
        .map(async (side) => {
          const contestant = session.contestants[side];
          try {
            return await cleanupTemporaryProfile({
              sessionId,
              side,
              expectedPubkey: contestant.nostrPubkey
            });
          } catch {
            return "failed" as const;
          }
        }));
      const tempCleanupIncomplete = cleanupResults.some((result) => result !== "cleaned");
      const inactiveSession = { ...DEFAULT_SESSION, id: sessionId };
      const finalStatus = tempCleanupIncomplete ? copy.deleteSavedPartial : copy.deleteSaved;
      setSession(inactiveSession);
      setSavedSession(null);
      if (onSessionDelete) onSessionDelete(finalStatus);
      else onSessionChange?.(inactiveSession);
      setDurationDraft(durationInputParts(DEFAULT_SESSION.durationSeconds));
      setStatus(finalStatus);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : copy.deleteFailed);
    } finally {
      setSaving(false);
    }
  }

  async function copyIframe() {
    try {
      await navigator.clipboard.writeText(iframeCode);
      setIframeCopied(true);
      window.setTimeout(() => setIframeCopied(false), 1600);
    } catch {
      setStatus(copy.copyIframeFailed);
    }
  }

  return (
    <main className={`admin-page ${compact ? "compact" : ""}`}>
      {!compact ? (
        <section className="admin-head">
          <div>
          <p className="eyebrow">Zap Battle Admin</p>
          <h1>{solo ? ja ? "ソロ設定" : "Solo setup" : copy.setupTitle}</h1>
          <p>{solo ? ja ? "出演者の公開可能なニックネームとライトニングアドレスを入力してください。" : "Enter the performer's public stage name and Lightning Address." : copy.setupDescription}</p>
          </div>
          <div className={`status ${session.status === "live" ? "live" : ""}`}>
            <span className="status-dot" aria-hidden="true" />
            <strong>{loading ? copy.loading : adminStatusLabel(session.status, copy)}</strong>
          </div>
        </section>
      ) : null}

      <section className={`admin-grid ${solo ? "solo" : ""}`}>
        <div className="admin-card">
          <label className="field">
            <span>{copy.token}</span>
            <input
              value={adminToken}
              onChange={(event) => setAdminToken(event.target.value)}
              placeholder={copy.productionTokenPlaceholder}
              type="password"
            />
          </label>
          <label className="field mode-field">
            <span>{ja ? "モード" : "Mode"}</span>
            <select
              value={sessionMode(session)}
              disabled={loading || saving || imageUploading || session.status !== "draft" || session.startsAt !== null}
              onChange={(event) => setSession((current) => ({ ...current, mode: event.target.value === "solo" ? "solo" : "battle" }))}
            >
              <option value="battle">{ja ? "バトル — 二人で対戦" : "Battle — two contestants"}</option>
              <option value="solo">{ja ? "ソロ — 一人を応援" : "Solo — support one performer"}</option>
            </select>
          </label>
          <p className="field-note">{session.status !== "draft" || session.startsAt !== null
            ? ja ? `モードを変更するには、先に「${copy.clearResults}」を押してください。` : "Clear results before changing the mode."
            : solo ? ja ? "一人へのZapを集計します。勝敗は表示しません。" : "Collect Zaps for one performer, with no winner or loser."
            : ja ? "二人へのZapを比べます。" : "Compare Zaps for two contestants."}</p>
          <label className="field">
            <span>{solo ? ja ? "イベント名" : "Event title" : copy.title}</span>
            <input
              value={session.title}
              onChange={(event) => setSession((current) => ({ ...current, title: event.target.value }))}
              placeholder={solo ? ja ? "お笑いライブ" : "Comedy live" : "Dance Battle Final"}
            />
          </label>
          <label className="field">
            <span>{solo ? ja ? "受付時間" : "Session time" : copy.time}</span>
            <div className="time-grid">
              <label>
                <small>{copy.minutes}</small>
                <input
                  inputMode="numeric"
                  min={0}
                  onFocus={(event) => event.currentTarget.select()}
                  onChange={(event) => updateDuration(setSession, setDurationDraft, durationDraft, "minutes", event.target.value)}
                  placeholder="10"
                  pattern="[0-9]*"
                  type="text"
                  value={durationDraft.minutes}
                />
              </label>
              <label>
                <small>{copy.seconds}</small>
                <input
                  inputMode="numeric"
                  max={59}
                  min={0}
                  onFocus={(event) => event.currentTarget.select()}
                  onChange={(event) => updateDuration(setSession, setDurationDraft, durationDraft, "seconds", event.target.value)}
                  placeholder="0"
                  pattern="[0-9]*"
                  type="text"
                  value={durationDraft.seconds}
                />
              </label>
            </div>
          </label>
        </div>

        <ContestantForm
          copy={copy}
          label={solo ? ja ? "出演者" : "Performer" : undefined}
          contestant={session.contestants.left}
          onChange={(contestant) => setContestant(setSession, "left", contestant)}
          onCreateTemporaryProfile={() => void createInstantContestant("left")}
          onCleanupTemporaryProfile={() => void cleanupInstantContestant("left")}
          onLoadNostrProfile={() => void loadNostrProfile("left")}
          profileLoading={profileLoadingSide === "left"}
          working={saving || imageUploading}
        />
        {!solo ? <ContestantForm
          copy={copy}
          contestant={session.contestants.right}
          onChange={(contestant) => setContestant(setSession, "right", contestant)}
          onCreateTemporaryProfile={() => void createInstantContestant("right")}
          onCleanupTemporaryProfile={() => void cleanupInstantContestant("right")}
          onLoadNostrProfile={() => void loadNostrProfile("right")}
          profileLoading={profileLoadingSide === "right"}
          working={saving || imageUploading}
        /> : null}
      </section>

      {missingTemporaryProfileSides.length > 0 ? (
        <section className="admin-profile-options" aria-label="Nostr profile options">
          <label className="checkbox-field">
            <input
              checked={createMissingTemporaryProfiles}
              onChange={(event) => setCreateMissingTemporaryProfiles(event.target.checked)}
              type="checkbox"
            />
            <span>{copy.createMissingTemps}</span>
          </label>
          <p>{copy.createMissingTempsNote}</p>
        </section>
      ) : null}

      <BattleZapSettings session={session} onChange={setSession} disabled={saving || loading || imageUploading} locale={locale} onValidChange={setZapSettingsValid} />

      <BattleThemeEditor session={session} onChange={setSession} adminToken={adminToken} disabled={saving || loading} locale={locale} onBusyChange={setImageUploading} />

      <section className="admin-actions">
        <button
          className="button primary"
          type="button"
          onClick={() => void saveSession(
            session,
            shouldCreateMissingTemporaryProfiles ? copy.savedWithTempProfiles : copy.saved,
            { createMissingTemporaryProfiles: shouldCreateMissingTemporaryProfiles }
          )}
          disabled={saving || imageUploading || !zapSettingsValid}
        >
          {saving ? copy.working : shouldCreateMissingTemporaryProfiles ? copy.saveWithTempProfiles : copy.save}
        </button>
        <button className="button gold" type="button" onClick={() => void clearResults()} disabled={saving || imageUploading || !zapSettingsValid}>
          {copy.clearResults}
        </button>
        <Link className="button" href={displayUrl} rel="noopener noreferrer" target="_blank">
          {copy.openDisplayTab}
        </Link>
        <button className="button" type="button" onClick={() => void copyIframe()}>
          {iframeCopied ? copy.copied : copy.copyIframe}
        </button>
        <div className="admin-danger-actions">
          <button className="button danger" type="button" onClick={() => void resetBattle()} disabled={saving || imageUploading || !zapSettingsValid}>
            {copy.resetAll}
          </button>
          <button className="button danger" type="button" onClick={() => void deleteBattleSession()} disabled={saving || imageUploading || !zapSettingsValid}>
            {copy.deleteUrlData}
          </button>
        </div>
      </section>

      {status ? <p className="admin-status">{status}</p> : null}

      <BattlePrint session={session} savedSession={savedSession} disabled={loading || saving || imageUploading} locale={locale} />

      <section className="admin-card">
        <h2>{copy.iframeTitle}</h2>
        <textarea className="iframe-code" readOnly value={iframeCode} />
      </section>
    </main>
  );
}

function ContestantForm({
  copy,
  label,
  contestant,
  onChange,
  onCreateTemporaryProfile,
  onCleanupTemporaryProfile,
  onLoadNostrProfile,
  profileLoading,
  working
}: {
  copy: typeof ADMIN_COPY[AdminLocale];
  label?: string;
  contestant: Contestant;
  onChange(contestant: Contestant): void;
  onCreateTemporaryProfile(): void;
  onCleanupTemporaryProfile(): void;
  onLoadNostrProfile(): void;
  profileLoading: boolean;
  working: boolean;
}) {
  const hasNostrPubkey = Boolean(contestant.nostrPubkey?.trim());
  return (
    <div className={`admin-card contestant-form ${contestant.side}`}>
      <h2>{label || (contestant.side === "left" ? "PLAYER 1" : "PLAYER 2")}</h2>
      <label className="field">
        <span>{copy.displayName}</span>
        <input
          value={contestant.displayName}
          onChange={(event) => onChange({ ...contestant, displayName: event.target.value })}
          placeholder={label || (contestant.side === "left" ? "Player 1" : "Player 2")}
        />
      </label>
      <p className="field-note">{copy.displayNameNote}</p>
      <label className="field">
        <span>{copy.lightningAddress}</span>
        <input
          value={contestant.lightningAddress}
          onChange={(event) => onChange({ ...contestant, lightningAddress: event.target.value })}
          placeholder={contestant.side === "left" ? "player1@example.com" : "player2@example.com"}
        />
      </label>
      <div className="inline-actions">
        <button className="button gold" type="button" onClick={onCreateTemporaryProfile} disabled={working || hasNostrPubkey}>
          {copy.create}
        </button>
        <button className="button" type="button" onClick={onCleanupTemporaryProfile} disabled={working}>
          {copy.clear}
        </button>
      </div>
      {hasNostrPubkey && !contestant.temporaryProfile ? <p className="field-note">{copy.createDisabledExistingNostr}</p> : null}
      {contestant.temporaryProfile ? (
        <p className="field-note">{contestant.nostrPubkey?.trim() ? copy.temporaryProfileNote : copy.temporaryProfileMissingPubkey}</p>
      ) : null}
      <label className="field">
        <span>{copy.nostrProfile}</span>
        <input
          value={contestant.nostrPubkey ?? ""}
          onChange={(event) => onChange({ ...contestant, nostrPubkey: event.target.value || undefined })}
          onBlur={() => {
            if (normalizeNostrPubkey(contestant.nostrPubkey)) onLoadNostrProfile();
          }}
          placeholder={copy.nostrProfilePlaceholder}
        />
      </label>
      <div className="inline-actions">
        <button className="button" type="button" onClick={onLoadNostrProfile} disabled={working || profileLoading || !contestant.nostrPubkey?.trim()}>
          {profileLoading ? copy.working : copy.profileLoad}
        </button>
      </div>
    </div>
  );
}

function saveStatusMessage(session: ZapBattleSession, successMessage: string, copy: typeof ADMIN_COPY[AdminLocale]): string {
  const missingSides = missingNostrProfileSides(session);
  if (missingSides.length === 0) return successMessage;
  const players = missingSides.map((side) => sessionMode(session) === "solo" ? session.contestants.left.displayName : side === "left" ? "PLAYER 1" : "PLAYER 2").join(", ");
  return `${successMessage} ${copy.saveNeedsNostr.replace("{players}", players)}`;
}

function missingNostrProfileSides(session: ZapBattleSession): BattleSide[] {
  return activeContestantSides(session).filter((side) => {
    const contestant = session.contestants[side];
    return Boolean(contestant.displayName.trim() && contestant.lightningAddress.trim() && !contestant.nostrPubkey?.trim());
  });
}

function adminStatusLabel(status: ZapBattleSession["status"], copy: typeof ADMIN_COPY[AdminLocale]): string {
  if (status === "live") return copy.statusLive;
  if (status === "paused") return copy.statusPaused;
  if (status === "ended") return copy.statusEnded;
  return copy.statusDraft;
}

type NostrProfile = {
  displayName?: string;
  lightningAddress?: string;
  profileImageUrl?: string;
};

async function fetchNostrProfile(pubkey: string): Promise<NostrProfile | null> {
  const pool = new SimplePool();
  try {
    const events = await pool.querySync(readProfileRelays(), {
      kinds: [0],
      authors: [pubkey],
      limit: 8
    }, { maxWait: 2500 });
    const latest = events
      .map((event) => event as NostrEvent)
      .filter((event) => event.kind === 0 && event.pubkey === pubkey && verifyEvent(event))
      .sort((a, b) => b.created_at - a.created_at)[0];
    return latest ? profileFromMetadata(latest.content) : null;
  } finally {
    pool.close(readProfileRelays());
  }
}

function profileFromMetadata(content: string): NostrProfile {
  let metadata: Record<string, unknown>;
  try {
    metadata = JSON.parse(content) as Record<string, unknown>;
  } catch {
    return {};
  }
  const displayName = firstString(metadata.display_name, metadata.name, metadata.username)?.slice(0, 80);
  const lightningAddress = firstString(metadata.lud16)?.slice(0, 160);
  const profileImageUrl = firstString(metadata.picture, metadata.image)?.slice(0, 600);
  return {
    ...(displayName ? { displayName } : {}),
    ...(lightningAddress ? { lightningAddress } : {}),
    ...(profileImageUrl ? { profileImageUrl } : {})
  };
}

function firstString(...values: unknown[]): string | undefined {
  return values.find((value): value is string => typeof value === "string" && value.trim().length > 0)?.trim();
}

function readProfileRelays(): string[] {
  return relaysFromEnv(process.env.NEXT_PUBLIC_NOSTR_SESSION_RELAYS, process.env.NEXT_PUBLIC_NOSTR_RELAYS);
}

function updateContestant(session: ZapBattleSession, side: BattleSide, contestant: Contestant): ZapBattleSession {
  return {
    ...session,
    contestants: {
      ...session.contestants,
      [side]: contestant
    }
  };
}

function setContestant(
  setSession: Dispatch<SetStateAction<ZapBattleSession>>,
  side: BattleSide,
  contestant: Contestant
) {
  setSession((current) => ({
    ...current,
    contestants: {
      ...current.contestants,
      [side]: contestant
    }
  }));
}

function temporaryProfileCandidateSides(session: ZapBattleSession): BattleSide[] {
  return activeContestantSides(session).filter((side) => {
    const contestant = session.contestants[side];
    return Boolean(
      contestant.displayName.trim() &&
      contestant.lightningAddress.trim() &&
      !contestant.nostrPubkey?.trim()
    );
  });
}

function updateDuration(
  setSession: Dispatch<SetStateAction<ZapBattleSession>>,
  setDurationDraft: Dispatch<SetStateAction<ReturnType<typeof durationInputParts>>>,
  currentDraft: ReturnType<typeof durationInputParts>,
  unit: "minutes" | "seconds",
  rawValue: string
) {
  const nextValue = normalizeDurationInput(unit, rawValue);
  const nextDraft = {
    ...currentDraft,
    [unit]: nextValue
  };
  const minutes = Number.parseInt(nextDraft.minutes || "0", 10) || 0;
  const seconds = Number.parseInt(nextDraft.seconds || "0", 10) || 0;
  setDurationDraft(nextDraft);
  setSession((session) => ({
    ...session,
    durationSeconds: Math.max(1, minutes * 60 + seconds)
  }));
}

function normalizeDurationInput(unit: "minutes" | "seconds", rawValue: string): string {
  if (rawValue.trim() === "") return "";
  const numericOnly = rawValue.replace(/\D/g, "");
  if (!numericOnly) return "";
  const value = Math.max(0, Number.parseInt(numericOnly, 10) || 0);
  return String(unit === "seconds" ? Math.min(59, value) : value);
}

function durationInputParts(durationSeconds: number) {
  const parts = durationParts(durationSeconds);
  return {
    minutes: parts.minutes ? String(parts.minutes) : "",
    seconds: parts.seconds ? String(parts.seconds) : ""
  };
}

function durationParts(durationSeconds: number) {
  const totalSeconds = Math.max(0, Math.round(durationSeconds));
  return {
    minutes: Math.floor(totalSeconds / 60),
    seconds: totalSeconds % 60
  };
}

function useAbsoluteUrl(path: string): string {
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);
  return origin ? new URL(path, origin).toString() : path;
}

function adminHeaders(adminToken: string): HeadersInit {
  return {
    "content-type": "application/json",
    ...(adminToken.trim() ? { "x-admin-token": adminToken.trim() } : {})
  };
}

function readStoredAdminToken(sessionId?: string): string {
  const keys = [
    ...(sessionId ? [adminTokenStorageKey(sessionId)] : []),
    globalAdminTokenStorageKey()
  ];
  for (const key of keys) {
    const value = readBrowserStorage(key);
    if (value) return value;
  }
  return "";
}

function writeStoredAdminToken(adminToken: string, sessionId?: string): void {
  const keys = [
    ...(sessionId ? [adminTokenStorageKey(sessionId)] : []),
    globalAdminTokenStorageKey()
  ];
  keys.forEach((key) => {
    writeBrowserStorage(key, adminToken);
  });
}

function adminTokenStorageKey(sessionId: string): string {
  return `zap-battle:admin-token:${sessionId}`;
}

function globalAdminTokenStorageKey(): string {
  return "zap-battle:admin-token";
}
