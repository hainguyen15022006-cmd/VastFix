// Compatibility alias for existing QA runbooks; same validation/audit as auth:grant-staff.
import { runGrantStaff } from "./lib/staff-provisioning";
await runGrantStaff("CP2 QA: verified development account provisioned by database operator");
