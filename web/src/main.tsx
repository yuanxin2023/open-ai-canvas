import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import { reportStartupLoadFailure } from "@/lib/chunk-recovery";
import { bootstrapAppearance } from "@/services/appearance-bootstrap";
import { isIsolatedPrevisRepro } from "@/lib/dev-repro";
import { migrateFirstPartyStorageKeys } from "@/lib/first-party-storage-migration";

migrateFirstPartyStorageKeys();

// The backend-free DEV lab must not make appearance requests.
const appearanceReady = isIsolatedPrevisRepro(import.meta.env.DEV, window.location.pathname) ? Promise.resolve() : bootstrapAppearance();
void import("./application").catch(reportStartupLoadFailure);
void appearanceReady.catch(() => undefined);
