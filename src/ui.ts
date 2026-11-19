import { definePanelPlugin } from "@abinest/plugin-sdk-panel";

import PollPluginButton from "./PollPluginButton.vue";

export default definePanelPlugin({
  setup(ctx) {
    ctx.slots.register("room.header.actions", PollPluginButton);
  },
});
