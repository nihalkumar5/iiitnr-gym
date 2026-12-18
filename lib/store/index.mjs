// Picks where the data lives: Firestore when a Firebase service account is
// configured (the live site), otherwise a local SQLite file.
const useFirestore =
  Boolean(String(process.env.FIREBASE_SERVICE_ACCOUNT || "").trim()) || Boolean(process.env.FIRESTORE_EMULATOR_HOST);

const mod = useFirestore ? await import("./firestore.mjs") : await import("./sqlite.mjs");

export const store = mod.createStore();
