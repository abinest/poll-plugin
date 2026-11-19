<script setup lang="ts">
import { usePluginContext } from "@abinest/plugin-sdk-panel";
import { PuzzleIcon } from "@lucide/vue";
import { NButton, NIcon, NPopover, NSpin, NText } from "naive-ui";
import { ref } from "vue";

import { pingResponseSchema } from "./contract";

const { api } = usePluginContext();

const loading = ref(false);
const failed = ref(false);
const userId = ref<string | null>(null);

async function load(): Promise<void> {
  loading.value = true;
  failed.value = false;
  try {
    userId.value = pingResponseSchema.parse(await api.get("/ping")).userId;
  } catch {
    userId.value = null;
    failed.value = true;
  } finally {
    loading.value = false;
  }
}

function onShowChange(show: boolean): void {
  if (show) {
    void load();
  }
}
</script>

<template>
  <NPopover trigger="click" placement="bottom-end" @update:show="onShowChange">
    <template #trigger>
      <NButton quaternary circle aria-label="Poll Plugin">
        <template #icon>
          <NIcon><PuzzleIcon /></NIcon>
        </template>
      </NButton>
    </template>
    <NSpin v-if="loading" size="small" />
    <NText v-else-if="failed" type="error"> Could not reach the plugin. </NText>
    <NText v-else> Signed in as {{ userId }} </NText>
  </NPopover>
</template>
