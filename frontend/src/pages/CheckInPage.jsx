import { useLiveQuery } from "dexie-react-hooks";
import {
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";

import { useServices } from "../api/catalog.js";
import { canEnterDailySales, canWriteSubscriptions } from "../auth/roles.js";
import { useSessionStore } from "../auth/sessionStore.js";
import DoorSales from "../components/DoorSales.jsx";
import TillShortcut from "../components/TillShortcut.jsx";
import {
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  Select,
  StatusChip,
  useToastStore,
} from "../components/index.js";
import { t, translateErrorCode } from "../i18n/index.js";
import { db } from "../offline/db.js";
import { dismissAttentionItem, enqueueCheckin, evaluateLocalCheckin, flushCheckinQueue, pickScannedRow, refreshAllDoors } from "../offline/syncEngine.js";
import { formatDateDouala, formatDateTimeDouala } from "../utils/format.js";
import styles from "./CheckInPage.module.css";

const QrScannerView = lazy(() => import("../components/QrScannerView.jsx"));

function extractList(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
}

function getVerdictBannerMeta(verdictState) {
  if (!verdictState) return null;

  const { info, memberRecord } = verdictState;
  const memberName = memberRecord?.name || t("checkin.reasonLabels.unknown_member");

  if (info.verdict === "active") {
    return {
      toneClass: styles.verdictActive,
      Icon: CheckCircle2,
      title: t("checkin.verdictActive"),
      memberName,
      detail: memberRecord?.end_date
        ? t("checkin.verdictValidUntil", {
            date: formatDateDouala(memberRecord.end_date),
          })
        : "",
    };
  }

  if (info.verdict === "expiring_soon") {
    return {
      toneClass: styles.verdictExpiring,
      Icon: AlertTriangle,
      title:
        info.daysLeft === 0
          ? t("checkin.verdictExpiringToday")
          : t("checkin.verdictExpiring", { days: info.daysLeft }),
      memberName,
      detail: memberRecord?.end_date
        ? t("checkin.verdictValidUntil", {
            date: formatDateDouala(memberRecord.end_date),
          })
        : "",
    };
  }

  let title = t("checkin.verdictNoSubscription");
  if (info.status === "expired") title = t("checkin.verdictExpired");
  if (info.status === "frozen") title = t("checkin.verdictFrozen");

  return {
    toneClass: styles.verdictRejected,
    Icon: XCircle,
    title,
    memberName: memberRecord?.name || t("checkin.unknownQrHint"),
    detail:
      info.status === "expired" && memberRecord?.end_date
        ? t("checkin.verdictExpiredOn", {
            date: formatDateDouala(memberRecord.end_date),
          })
        : "",
  };
}

export default function CheckInPage() {
  const token = useSessionStore((state) => state.token);
  const user = useSessionStore((state) => state.user);
  const addToast = useToastStore((state) => state.addToast);

  const [selectedServiceId, setSelectedServiceId] = useState("");
  const [mode, setMode] = useState("scan");
  const autoSwitchedRef = useRef(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isRefreshingCache, setIsRefreshingCache] = useState(false);
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);
  const [lastVerdict, setLastVerdict] = useState(null);
  const [isAttentionOpen, setIsAttentionOpen] = useState(false);

  const servicesQuery = useServices({ type: "subscription", active: true });
  // Coaches and owners work the door but never take money here.
  const canSellAtDoor = canWriteSubscriptions(user);

  const doorServices = useMemo(() => {
    const apiServices = extractList(servicesQuery.data);
    if (apiServices.length > 0) return apiServices;
    const userServices = Array.isArray(user?.services) ? user.services : [];
    return userServices.filter((svc) => svc.type === "subscription");
  }, [servicesQuery.data, user]);

  const activeServiceId = useMemo(() => {
    if (
      selectedServiceId &&
      doorServices.some((svc) => String(svc.id) === String(selectedServiceId))
    ) {
      return Number(selectedServiceId);
    }
    return doorServices[0]?.id ?? null;
  }, [doorServices, selectedServiceId]);

  const syncMeta = useLiveQuery(
    () =>
      activeServiceId
        ? db.syncMeta.get(`service:${activeServiceId}`)
        : undefined,
    [activeServiceId]
  );

  const cachedMembers = useLiveQuery(
    () =>
      activeServiceId
        ? db.activeMembers.where("service_id").equals(activeServiceId).toArray()
        : [],
    [activeServiceId],
    []
  );

  const pendingCount = useLiveQuery(
    () => db.checkinQueue.where("status").equals("pending").count(),
    [],
    0
  );

  const attentionItems = useLiveQuery(
    () => db.checkinQueue.where("status").equals("attention").toArray(),
    [],
    []
  );

  // Every door this person works, as a stable key for the effect below.
  const doorIdsKey = doorServices.map((svc) => svc.id).join(",");

  // Download the lists of ALL doors when the page opens online: a member scanned
  // while another door is selected is still recognised (and checked in at theirs).
  useEffect(() => {
    if (!doorIdsKey || !token || (typeof navigator !== "undefined" && !navigator.onLine)) {
      return;
    }
    refreshAllDoors(doorIdsKey.split(",").map(Number), token).catch(() => {
      // Offline / network errors stay silent here so existing local cache still works.
    });
  }, [doorIdsKey, token]);

  const filteredMembers = useMemo(() => {
    const cleaned = searchQuery.trim().toLowerCase();
    const digitsOnly = cleaned.replace(/\D/g, "");
    const list = Array.isArray(cachedMembers) ? cachedMembers : [];

    if (!cleaned) {
      return list.slice(0, 20);
    }

    return list
      .filter((record) => {
        const nameMatch = String(record.name || "")
          .toLowerCase()
          .includes(cleaned);
        const memberDigits = String(record.phone || "").replace(/\D/g, "");
        const phoneMatch =
          String(record.phone || "").toLowerCase().includes(cleaned) ||
          (digitsOnly.length > 0 && memberDigits.includes(digitsOnly));
        return nameMatch || phoneMatch;
      })
      .slice(0, 20);
  }, [cachedMembers, searchQuery]);

  async function handleRefreshCache() {
    if (!activeServiceId || !token || isRefreshingCache) return;
    setIsRefreshingCache(true);

    try {
      const result = await refreshAllDoors(doorServices.map((svc) => svc.id), token);
      if (result) {
        addToast({
          title: t("checkin.cacheCount", { count: result.count }),
          variant: "success",
        });
      }
    } catch (err) {
      addToast({
        title: translateErrorCode(err?.code, err?.message),
        variant: "warning",
      });
    } finally {
      setIsRefreshingCache(false);
    }
  }

  async function handleManualSync() {
    if (!token || isSyncingQueue) return;
    setIsSyncingQueue(true);

    try {
      const result = await flushCheckinQueue(token);
      if (result.attention > 0) {
        addToast({
          title: t("checkin.syncAttentionToast", { count: result.attention }),
          variant: "warning",
        });
      } else if (result.synced > 0) {
        addToast({
          title: t("checkin.syncSuccessToast", { count: result.synced }),
          variant: "success",
        });
      }
    } catch {
      addToast({
        title: t("checkin.syncFailedToast"),
        variant: "warning",
      });
    } finally {
      setIsSyncingQueue(false);
    }
  }

  async function processCheckin(memberRecord, scannedToken = "", serviceId = activeServiceId) {
    if (!serviceId) return;

    const info = evaluateLocalCheckin(memberRecord);
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      if (info.verdict === "active" || info.verdict === "expiring_soon") {
        navigator.vibrate(80);
      } else {
        navigator.vibrate([120, 60, 120]);
      }
    }

    setLastVerdict({
      info,
      memberRecord,
      timestamp: new Date().toISOString(),
    });

    await enqueueCheckin({
      serviceId,
      memberRecord,
      qrToken: scannedToken,
      verdictInfo: info,
    });

    if (typeof navigator === "undefined" || navigator.onLine) {
      flushCheckinQueue(token).catch(() => {
        // Offline failure keeps the item queued locally in Dexie.
      });
    }
  }

  // Find a scanned pass on this phone: first on the selected door, then on the
  // other doors this person works (a member's room may not be the one selected).
  async function findScannedMember(qrToken) {
    const rows = await db.activeMembers.where("qr_token").equals(qrToken).toArray();
    return pickScannedRow(rows, activeServiceId, doorServices.map((svc) => svc.id));
  }

  async function handleQrScan(qrToken) {
    if (!activeServiceId) return;
    let match = await findScannedMember(qrToken);
    // Not on this phone yet (e.g. registered a minute ago): refresh once if online.
    if (!match && (typeof navigator === "undefined" || navigator.onLine)) {
      await refreshAllDoors(doorServices.map((svc) => svc.id), token).catch(() => {});
      match = await findScannedMember(qrToken);
    }
    const serviceId = match?.service_id || activeServiceId;
    if (serviceId !== activeServiceId) {
      // Check the member in at their own room and show it on screen.
      setSelectedServiceId(String(serviceId));
      const door = doorServices.find((svc) => svc.id === serviceId);
      if (door) addToast({ title: t("checkin.doorSwitched", { name: door.name }), variant: "info" });
    }
    await processCheckin(match || null, qrToken, serviceId);
  }

  const verdictBanner = getVerdictBannerMeta(lastVerdict);

  if (doorServices.length === 0 && !servicesQuery.isLoading) {
    return (
      <EmptyState
        icon={<QrCode size={24} aria-hidden="true" />}
        title={t("checkin.title")}
        description={t("checkin.noDoorServices")}
      />
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.titleGroup}>
          <h1 className={styles.title}>{t("checkin.title")}</h1>
          <p className={styles.cacheMeta}>
            {t("checkin.cacheCount", { count: cachedMembers.length })} ·{" "}
            {syncMeta?.synced_at
              ? t("checkin.cacheSyncedAt", {
                  time: formatDateTimeDouala(syncMeta.synced_at),
                })
              : t("checkin.cacheNotSynced")}
          </p>
        </div>

        <Button
          variant="ghost"
          size="md"
          loading={isRefreshingCache}
          icon={<RefreshCw size={16} aria-hidden="true" />}
          onClick={handleRefreshCache}
        >
          {isRefreshingCache
            ? t("checkin.refreshing")
            : t("checkin.refreshCache")}
        </Button>
      </header>

      <div className={styles.syncBar}>
        <div className={styles.syncPills}>
          {pendingCount > 0 ? (
            <span className={styles.pendingPill} data-testid="pending-sync-pill">
              <CloudUpload size={15} aria-hidden="true" />
              {t("checkin.pendingSyncPill", { count: pendingCount })}
            </span>
          ) : (
            <span className={styles.syncedPill}>
              <CheckCircle2 size={15} aria-hidden="true" />
              {t("checkin.allSynced")}
            </span>
          )}

          {attentionItems.length > 0 ? (
            <Button
              variant="secondary"
              size="md"
              icon={<ShieldAlert size={16} aria-hidden="true" />}
              onClick={() => setIsAttentionOpen(true)}
            >
              {t("checkin.attentionTitle", { count: attentionItems.length })}
            </Button>
          ) : null}
        </div>

        {pendingCount > 0 ? (
          <Button
            variant="primary"
            size="md"
            loading={isSyncingQueue}
            onClick={handleManualSync}
          >
            {isSyncingQueue ? t("common.syncing") : t("common.syncNow")}
          </Button>
        ) : null}
      </div>

      {doorServices.length > 1 ? (
        <Select
          label={t("checkin.serviceLabel")}
          value={String(activeServiceId || "")}
          options={doorServices.map((svc) => ({
            value: String(svc.id),
            label: svc.name,
          }))}
          onChange={(event) => {
            setSelectedServiceId(event.target.value);
            setLastVerdict(null);
          }}
        />
      ) : null}

      {verdictBanner ? (
        <div
          className={`${styles.verdictBanner} ${verdictBanner.toneClass}`}
          role="status"
          aria-live="assertive"
          data-testid="verdict-banner"
        >
          <verdictBanner.Icon
            size={28}
            className={styles.verdictIcon}
            aria-hidden="true"
          />
          <div className={styles.verdictText}>
            <h2 className={styles.verdictTitle}>{verdictBanner.title}</h2>
            <p className={styles.verdictMember}>{verdictBanner.memberName}</p>
            {verdictBanner.detail ? (
              <p className={styles.verdictMeta}>{verdictBanner.detail}</p>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className={styles.modeTabs} role="group" aria-label={t("checkin.title")}>
        <button
          type="button"
          className={[
            styles.modeButton,
            mode === "scan" ? styles.modeButtonActive : "",
          ]
            .filter(Boolean)
            .join(" ")}
          aria-pressed={mode === "scan"}
          onClick={() => setMode("scan")}
        >
          <QrCode size={18} aria-hidden="true" />
          <span>{t("checkin.modeScan")}</span>
        </button>

        <button
          type="button"
          className={[
            styles.modeButton,
            mode === "search" ? styles.modeButtonActive : "",
          ]
            .filter(Boolean)
            .join(" ")}
          aria-pressed={mode === "search"}
          onClick={() => setMode("search")}
        >
          <Search size={18} aria-hidden="true" />
          <span>{t("checkin.modeSearch")}</span>
        </button>
      </div>

      <Card padding="md">
        {mode === "scan" ? (
          <Suspense fallback={null}>
            <QrScannerView
              active={mode === "scan"}
              onScan={handleQrScan}
              onFallbackToSearch={() => setMode("search")}
              onNoCamera={() => {
                // Only the first time: if staff tap "Scan QR" again later,
                // they see the explanation instead of bouncing back.
                if (!autoSwitchedRef.current) {
                  autoSwitchedRef.current = true;
                  setMode("search");
                }
              }}
            />
          </Suspense>
        ) : (
          <div className={styles.searchPanel}>
            <Input
              aria-label={t("checkin.searchLabel")}
              placeholder={t("checkin.searchPlaceholder")}
              type="search"
              inputMode="search"
              autoFocus
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              prefix={<Search size={18} aria-hidden="true" />}
            />

            {filteredMembers.length === 0 ? (
              <p className={styles.mutedNote}>{t("checkin.noCachedMatches")}</p>
            ) : (
              <ul className={styles.memberList}>
                {filteredMembers.map((record) => {
                  const preview = evaluateLocalCheckin(record);
                  return (
                    <li key={record.key}>
                      <button
                        type="button"
                        className={styles.memberRowBtn}
                        onClick={() => processCheckin(record)}
                      >
                        <span className={styles.memberInfo}>
                          <span className={styles.memberName}>{record.name}</span>
                          <span className={styles.memberPhone}>
                            {record.phone}
                          </span>
                        </span>
                        <StatusChip size="sm" status={preview.status} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </Card>

      {canSellAtDoor ? (
        <DoorSales service={doorServices.find((svc) => svc.id === activeServiceId)} />
      ) : null}

      {canEnterDailySales(user) ? <TillShortcut /> : null}

      <Modal
        open={isAttentionOpen}
        onClose={() => setIsAttentionOpen(false)}
        title={t("checkin.attentionTitle", { count: attentionItems.length })}
        description={t("checkin.attentionDescription")}
      >
        {attentionItems.length === 0 ? (
          <p className={styles.mutedNote}>{t("checkin.attentionEmpty")}</p>
        ) : (
          <ul className={styles.attentionList}>
            {attentionItems.map((item) => {
              const reasonKey = `checkin.reasonLabels.${item.server_reason}`;
              const translatedReason = t(reasonKey);
              const displayReason =
                translatedReason === reasonKey
                  ? item.server_reason || t("errors.request_failed")
                  : translatedReason;

              return (
                <li key={item.client_uuid} className={styles.attentionItem}>
                  <div className={styles.attentionInfo}>
                    <p className={styles.attentionTitle}>
                      {item.member_name || item.qr_token}
                    </p>
                    <p className={styles.attentionMeta}>
                      {displayReason} · {formatDateTimeDouala(item.checked_at)}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={() => dismissAttentionItem(item.client_uuid)}
                  >
                    {t("checkin.dismissAction")}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </Modal>
    </div>
  );
}
