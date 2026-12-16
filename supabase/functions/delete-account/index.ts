import { baseDeps, createRest } from '../_shared/deno/runtime.ts';
import { handleDeleteAccountRequest } from '../_shared/handlers/account.ts';

const rest = createRest();
const deps = {
  ...baseDeps(rest),
  listUserObjects: (bucket: string, userId: string) => rest.admin.listUserObjects(bucket, userId),
  removeObjects: (bucket: string, paths: readonly string[]) => rest.admin.removeObjects(bucket, paths),
  deleteAuthUser: (userId: string) => rest.admin.deleteAuthUser(userId),
};

Deno.serve((req) => handleDeleteAccountRequest(req, deps));
