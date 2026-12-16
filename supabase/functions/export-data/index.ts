import { baseDeps, createRest } from '../_shared/deno/runtime.ts';
import { handleExportRequest } from '../_shared/handlers/account.ts';

const rest = createRest();
const deps = { ...baseDeps(rest), selectAllAsUser: (jwt: string, table: string) => rest.selectAllAsUser(jwt, table) };

Deno.serve((req) => handleExportRequest(req, deps));
