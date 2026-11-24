import {
  definePanelPlugin,
  PLUGIN_CONTEXT_KEY,
  type PanelComposerActivation,
} from "@abinest/plugin-sdk-panel";
import { ChartColumnIcon } from "@lucide/vue";
import { createApp } from "vue";

import { en } from "./locales/en";
import { tr } from "./locales/tr";
import PollCard from "./PollCard.vue";
import PollCreateDialog from "./PollCreateDialog.vue";

/** The host draws no dialog: the plugin mounts its own and closes it when the room changes. */
function openCreateDialog(activation: PanelComposerActivation): void {
  const container = document.createElement("div");
  document.body.append(container);

  const app = createApp(PollCreateDialog, {
    roomId: activation.roomId,
    insert: (embedId: string) => activation.insert(embedId),
    dark: document.documentElement.dataset.theme === "dark",
    onClose: close,
  });
  app.provide(PLUGIN_CONTEXT_KEY, activation);

  let closed = false;
  function close(): void {
    if (closed) {
      return;
    }
    closed = true;
    activation.signal.removeEventListener("abort", close);
    app.unmount();
    container.remove();
  }

  if (activation.signal.aborted) {
    return;
  }
  activation.signal.addEventListener("abort", close, { once: true });
  app.mount(container);
}

export default definePanelPlugin({
  setup(ctx) {
    ctx.i18n.register({ en, tr });
    ctx.composer.registerAction({
      id: "create-poll",
      label: "action.create",
      icon: ChartColumnIcon,
      roomKinds: ["CHAT", "GROUP"],
      onActivate: openCreateDialog,
    });
    ctx.embeds.registerRenderer({ kind: "poll", component: PollCard });
  },
});
