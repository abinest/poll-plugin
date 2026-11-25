import { usePluginI18n } from "@abinest/plugin-sdk-panel";

import { type en } from "./locales/en";

/** `usePluginI18n` with `t` detached from its object so components can destructure it safely. */
export function usePollI18n() {
  const i18n = usePluginI18n<typeof en>();
  const t: typeof i18n.t = (key, values) => i18n.t(key, values);
  return { t, locale: i18n.locale };
}
