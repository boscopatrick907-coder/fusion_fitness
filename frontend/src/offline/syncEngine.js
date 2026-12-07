import { fetchActiveMembersApi, syncCheckinsApi } from "../api/checkins.js";
import { daysRemaining } from "../utils/format.js";
import { db } from "./db.js";

const EXPIRING_SOON_DAYS = 7;
const MAX_SYNC_BATCH = 500;

let activeFlushPromise = null;

/**
 * Generate an RFC-4122 UUID v4 for idempotent offline check-in synchronization.
 */
export function generateClientUuid() {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID();
  }

  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const rand = Math.floor(Math.random() * 16);
    const value = char === "x" ? rand : (rand & 0x3) | 0x8;
    return value.toString(16);
  });
}

/**
 * Download the lists of every door this person works, one after the other, so
 * a scan is recognised whatever door is selected. Returns the total count.
 */
export async function refreshAllDoors(serviceIds, token, opts = {}) {
  let total = 0;
  for (const id of serviceIds) {
    const result = await refreshActiveMembers(id, token, opts);
    total += result?.count || 0;
  }
  return { count: total };
}

/**
 * Download active (and recently-expired) members for one service into Dexie.
 */
export async function refreshActiveMembers(serviceId, token, opts = {}) {
  const numericServiceId = Number(serviceId);
  if (!numericServiceId || !token) {
    return null;
  }

  const data = await fetchActiveMembersApi(numericServiceId, token, opts);
  const syncedAt = new Date().toISOString();
  const rows = Array.isArray(data?.members) ? data.members : [];

  await db.transaction("rw", db.activeMembers, db.syncMeta, async () => {
    await db.activeMembers.where("service_id").equals(numericServiceId).delete();

    if (rows.length > 0) {
      await db.activeMembers.bulkPut(
        rows.map((row) => ({
          key: `${numericServiceId}:${row.member}`,
          service_id: numericServiceId,
          ...row,
          synced_at: syncedAt,
        }))
      );
    }

    await db.syncMeta.put({
      key: `service:${numericServiceId}`,
      service_id: numericServiceId,
      today: data?.today || "",
      generated_at: data?.generated_at || syncedAt,
      synced_at: syncedAt,
      count: rows.length,
    });
  });

  return {
    count: rows.length,
    synced_at: syncedAt,
    today: data?.today || "",
  };
}

/**
 * Evaluate check-in eligibility locally against cached subscription state.
 * Mirrors backend `decide()` + 7-day expiring-soon window in Africa/Douala.
 */
export function evaluateLocalCheckin(cachedRecord, referenceDate = new Date()) {
  if (!cachedRecord) {
    return {
      verdict: "rejected",
      status: "no_subscription",
      reason: "no_subscription",
      daysLeft: null,
    };
  }

  if (cachedRecord.status === "frozen") {
    return {
      verdict: "rejected",
      status: "frozen",
      reason: "frozen",
      daysLeft: null,
    };
  }

  const daysLeft = daysRemaining(cachedRecord.end_date, referenceDate);
  if (daysLeft === null || daysLeft < 0) {
    return {
      verdict: "rejected",
      status: "expired",
      reason: "expired",
      daysLeft,
    };
  }

  if (daysLeft <= EXPIRING_SOON_DAYS) {
    return {
      verdict: "expiring_soon",
      status: "expiring_soon",
      reason: "",
      daysLeft,
    };
  }

  return {
    verdict: "active",
    status: "active",
    reason: "",
    daysLeft,
  };
}

/**
 * Persist an offline/online door check-in event into Dexie's pending queue.
 */
export async function enqueueCheckin({
  serviceId,
  memberRecord = null,
  qrToken = "",
  verdictInfo,
  checkedAt,
}) {
  const entry = {
    client_uuid: generateClientUuid(),
    service: Number(serviceId),
    member: memberRecord?.member ?? null,
    member_name: memberRecord?.name ?? "",
    member_phone: memberRecord?.phone ?? "",
    qr_token: qrToken || memberRecord?.qr_token || "",
    checked_at: checkedAt || new Date().toISOString(),
    // Was the phone online at the moment of the scan? Sent to the server so
    // managers can tell real offline check-ins from ones sent straight away.
    source: typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "online",
    local_verdict: verdictInfo?.verdict || "rejected",
    local_reason: verdictInfo?.reason || "",
    status: "pending",
    server_outcome: null,
    server_result: null,
    server_reason: "",
  };

  await db.checkinQueue.put(entry);
  return entry;
}

/**
 * Flush pending check-ins to `POST /api/v1/checkins/sync` in FIFO batches.
 * Accepted/repeat/duplicate items are removed cleanly; server-rejected or invalid
 * items move to `"attention"` so they are never discarded silently.
 */
export async function flushCheckinQueue(token, opts = {}) {
  if (!token) {
    const remaining = await db.checkinQueue
      .where("status")
      .equals("pending")
      .count();
    return { synced: 0, attention: 0, remaining };
  }

  if (activeFlushPromise) {
    return activeFlushPromise;
  }

  activeFlushPromise = (async () => {
    const pendingItems = await db.checkinQueue
      .where("status")
      .equals("pending")
      .sortBy("checked_at");

    if (pendingItems.length === 0) {
      return { synced: 0, attention: 0, remaining: 0 };
    }

    let syncedCount = 0;
    let attentionCount = 0;

    for (let i = 0; i < pendingItems.length; i += MAX_SYNC_BATCH) {
      const batch = pendingItems.slice(i, i + MAX_SYNC_BATCH);
      const payloadItems = batch.map((item) => {
        const mapped = {
          client_uuid: item.client_uuid,
          service: item.service,
          checked_at: item.checked_at,
          source: item.source || "offline", // items queued before this field existed
        };
        if (item.member) {
          mapped.member = item.member;
        }
        if (item.qr_token) {
          mapped.qr_token = item.qr_token;
        }
        return mapped;
      });

      const response = await syncCheckinsApi(payloadItems, token, opts);
      const results = Array.isArray(response?.results) ? response.results : [];
      const byUuid = new Map(results.map((res) => [res.client_uuid, res]));

      await db.transaction("rw", db.checkinQueue, async () => {
        for (const item of batch) {
          const serverRes = byUuid.get(item.client_uuid);
          if (!serverRes) {
            continue;
          }

          if (needsAttention(item, serverRes)) {
            await db.checkinQueue.update(item.client_uuid, {
              status: "attention",
              server_outcome: serverRes.outcome,
              server_result: serverRes.result ?? null,
              server_reason: serverRes.reason || "",
            });
            attentionCount += 1;
          } else if (
            serverRes.outcome === "created" ||
            serverRes.outcome === "repeat" ||
            serverRes.outcome === "duplicate"
          ) {
            await db.checkinQueue.delete(item.client_uuid);
            syncedCount += 1;
          }
        }
      });
    }

    const remaining = await db.checkinQueue
      .where("status")
      .equals("pending")
      .count();

    return {
      synced: syncedCount,
      attention: attentionCount,
      remaining,
    };
  })();

  try {
    return await activeFlushPromise;
  } finally {
    activeFlushPromise = null;
  }
}

/**
 * A synced item needs a manager's attention only when something went wrong:
 *  - the server could not process it (unknown member, service not yours), or
 *  - the door let the person in but the server refused (e.g. expired offline).
 * A refusal the door already gave is simply confirmed and cleared.
 */
export function needsAttention(item, serverRes) {
  if (serverRes.outcome === "invalid") return true;
  const doorLetThemIn = item.local_verdict === "active" || item.local_verdict === "expiring_soon";
  return serverRes.result === "rejected" && doorLetThemIn;
}

/**
 * Dismiss a server-rejected or invalid check-in item from the Needs Attention list.
 */
export function dismissAttentionItem(clientUuid) {
  return db.checkinQueue.delete(clientUuid);
}

/**
 * Which cached line a scanned pass belongs to. `rows` are the lines with that
 * QR code (one per door). Prefer the selected door if the subscription is
 * valid there; otherwise a valid one at another door this person works
 * (longest first); otherwise whatever is known, so the red screen says why
 * ("expired") instead of "unknown QR code". Null when the pass is not known.
 */
export function pickScannedRow(rows, selectedServiceId, doorServiceIds, referenceDate = new Date()) {
  const doors = new Set(doorServiceIds.map(Number));
  const mine = rows.filter((row) => doors.has(Number(row.service_id)));
  if (!mine.length) return null;
  const usable = (row) => evaluateLocalCheckin(row, referenceDate).verdict !== "rejected";
  const here = mine.find((row) => Number(row.service_id) === Number(selectedServiceId));
  if (here && usable(here)) return here;
  const elsewhere = mine.filter(usable).sort((a, b) => String(b.end_date).localeCompare(String(a.end_date)));
  return elsewhere[0] || here || mine[0];
}
