import Dexie from "dexie";

/**
 * Local IndexedDB store for offline-first door check-in, cached member passes,
 * pending sync queue, and cache metadata.
 */
export const db = new Dexie("FusionFitnessDB");

db.version(1).stores({
  activeMembers: "id, gym_id, phone, qr_token",
  checkinQueue: "client_uuid, member_id, service_id, status, checked_at",
});

db.version(2).stores({
  activeMembers: null,
  checkinQueue: "client_uuid, member, service, status, checked_at",
  syncMeta: "key",
});

db.version(3).stores({
  activeMembers: "key, service_id, member, phone, qr_token",
});

/**
 * Clear all offline check-in caches and queues (used on sign-out or test teardown).
 */
export async function clearOfflineCheckinData() {
  await Promise.all([
    db.activeMembers.clear(),
    db.checkinQueue.clear(),
    db.syncMeta.clear(),
  ]);
}
