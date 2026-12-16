// Metro configuration for FORM.
// - Resolves Node built-ins referenced by sql.js's inline build to empty modules on web
//   (the guarded Node branch never runs in the browser).
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

const NODE_ONLY_MODULES = new Set(['node:fs', 'node:crypto', 'fs', 'crypto', 'path']);

const upstreamResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web' && NODE_ONLY_MODULES.has(moduleName) && /sql\.js/.test(context.originModulePath)) {
    return { type: 'empty' };
  }
  if (upstreamResolve) {
    return upstreamResolve(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
