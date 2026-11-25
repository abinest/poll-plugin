<script setup lang="ts">
import { usePluginContext } from "@abinest/plugin-sdk-panel";
import { NButton, NElement, NSpin, NText } from "naive-ui";
import { onMounted, ref } from "vue";

import { votersPageSchema } from "./contract";
import { usePollI18n } from "./usePollI18n";

// The host user chip is not available in this iteration, so voters show as plain user ids.
const props = defineProps<{ embedId: string; optionId: string }>();

const { api } = usePluginContext();
const { t } = usePollI18n();

const userIds = ref<string[]>([]);
const nextCursor = ref<string | null>(null);
const loading = ref(false);
const failed = ref(false);
const loaded = ref(false);

async function loadPage(cursor: string | null): Promise<void> {
  loading.value = true;
  failed.value = false;
  try {
    const page = votersPageSchema.parse(
      await api.get("/voters", {
        embedId: props.embedId,
        optionId: props.optionId,
        ...(cursor === null ? {} : { cursor }),
      }),
    );
    userIds.value = [...userIds.value, ...page.userIds];
    nextCursor.value = page.nextCursor;
    loaded.value = true;
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void loadPage(null);
});
</script>

<template>
  <NElement class="poll-voters">
    <NText strong class="poll-voters-title">{{ t("voters.title") }}</NText>
    <ul v-if="userIds.length > 0" class="poll-voters-list">
      <li v-for="userId in userIds" :key="userId" class="poll-voters-row">
        <span class="poll-voters-dot" aria-hidden="true" />
        <NText>{{ userId }}</NText>
      </li>
    </ul>
    <NText v-else-if="loaded" depth="3" class="poll-voters-note">{{ t("voters.empty") }}</NText>
    <NText v-if="failed" type="error" class="poll-voters-note">{{ t("voters.failed") }}</NText>
    <NSpin v-if="loading" size="small" />
    <NButton
      v-else-if="nextCursor !== null"
      class="poll-voters-more"
      text
      @click="loadPage(nextCursor)"
    >
      {{ t("voters.loadMore") }}
    </NButton>
  </NElement>
</template>

<style scoped>
.poll-voters {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 180px;
  max-height: 280px;
  overflow-y: auto;
}

.poll-voters-title {
  font-size: var(--font-size-large, 16px);
  line-height: 1.35;
}

.poll-voters-note {
  font-size: var(--font-size-small, 13px);
}

.poll-voters-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.poll-voters-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
}

.poll-voters-row + .poll-voters-row {
  border-top: 1px solid var(--divider-color);
}

.poll-voters-dot {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--text-color-3);
}

.poll-voters-more {
  align-self: flex-start;
}
</style>
