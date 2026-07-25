/** @type {import('next').NextConfig} */
const nextConfig = {
  // No special config needed. In real deployments this issue appears when
  // `assetPrefix` points to a CDN on a different eTLD+1 (cross-site) and
  // Chrome's LowPriorityAsyncScriptExecution intervention applies.
  // For a self-contained reproduction we instead force the intervention onto
  // same-origin scripts with a Chrome flag (see README).
};

module.exports = nextConfig;
