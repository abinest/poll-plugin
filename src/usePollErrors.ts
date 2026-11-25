import { PluginApiError } from "@abinest/plugin-sdk-panel";

import { POLL_ERROR_CODES, type PollErrorCode } from "./contract";

function isPollErrorCode(value: string): value is PollErrorCode {
  return (POLL_ERROR_CODES as readonly string[]).includes(value);
}

/** Catalog key under `errors` for a failed call; unknown codes and transport failures are generic. */
export function pollErrorKey(error: unknown): `errors.${PollErrorCode | "generic"}` {
  if (error instanceof PluginApiError && error.pluginCode && isPollErrorCode(error.pluginCode)) {
    return `errors.${error.pluginCode}`;
  }
  return "errors.generic";
}
