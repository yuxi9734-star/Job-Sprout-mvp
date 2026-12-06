import { setGlobalProxyFromEnv } from "node:http";

let proxyConfigured = false;

export function configureServerProxy() {
  if (proxyConfigured || !process.env.HTTPS_PROXY) return;
  setGlobalProxyFromEnv();
  proxyConfigured = true;
}
