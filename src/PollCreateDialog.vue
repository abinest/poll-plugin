<script setup lang="ts">
import { dateEnUS, dateTrTR, darkTheme, enUS, NConfigProvider, NModal, trTR } from "naive-ui";
import { computed, ref } from "vue";

import PollCreateForm from "./PollCreateForm.vue";
import { usePollI18n } from "./usePollI18n";

const props = defineProps<{
  roomId: string;
  insert: (embedId: string) => boolean;
  dark: boolean;
}>();
const emit = defineEmits<{ close: [] }>();

const { t, locale } = usePollI18n();

const show = ref(true);
const theme = computed(() => (props.dark ? darkTheme : undefined));
const isTurkish = computed(() => locale.value === "tr");

function onInsert(embedId: string): void {
  props.insert(embedId);
  emit("close");
}

function onUpdateShow(value: boolean): void {
  show.value = value;
  if (!value) {
    emit("close");
  }
}
</script>

<template>
  <NConfigProvider
    :theme="theme"
    :locale="isTurkish ? trTR : enUS"
    :date-locale="isTurkish ? dateTrTR : dateEnUS"
    abstract
  >
    <NModal
      :show="show"
      preset="card"
      class="poll-dialog"
      :title="t('dialog.title')"
      :mask-closable="false"
      @update:show="onUpdateShow"
    >
      <PollCreateForm :room-id="roomId" @insert="onInsert" @cancel="emit('close')" />
    </NModal>
  </NConfigProvider>
</template>

<style>
.poll-dialog {
  width: 520px;
  max-width: calc(100vw - 32px);
}
</style>
