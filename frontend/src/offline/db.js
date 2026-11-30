import Dexie from "dexie";

/**
 * Local IndexedDB store for offline-first door check-in (populated in Offline Check-in step).
 */
export const db = new Dexie("FusionFitnessDB");

db.version(1).stores({
  activeMembers: "id, gym_id, phone, qr_token",
  checkinQueue: "client_uuid, member_id, service_id, status, checked_at",
});
