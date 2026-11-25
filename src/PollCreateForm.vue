<script setup lang="ts">
import { usePluginContext } from "@abinest/plugin-sdk-panel";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from "@lucide/vue";
import {
  NButton,
  NDatePicker,
  NElement,
  NForm,
  NIcon,
  NInput,
  NRadio,
  NRadioGroup,
  NSelect,
  NSwitch,
  NText,
} from "naive-ui";
import { computed, ref, watch } from "vue";

import {
  createPollIssues,
  createPollResponseSchema,
  OPTIONS_MAX,
  OPTIONS_MIN,
  type CreatePollInput,
  type ResultsVisibility,
} from "./contract";
import { pollErrorKey } from "./usePollErrors";
import { usePollI18n } from "./usePollI18n";

const props = defineProps<{ roomId: string }>();
const emit = defineEmits<{ insert: [embedId: string]; cancel: [] }>();

const { api } = usePluginContext();
const { t } = usePollI18n();

let nextKey = 0;
const newOption = () => ({ key: nextKey++, label: "" });

const question = ref("");
const options = ref([newOption(), newOption()]);
const multiple = ref(false);
const maxChoices = ref(2);
const anonymous = ref(false);
const resultsVisibility = ref<ResultsVisibility>("ALWAYS");
const allowChange = ref(true);
const closesAt = ref<number | null>(null);

const submitting = ref(false);
const submitted = ref(false);
const serverError = ref<ReturnType<typeof pollErrorKey> | null>(null);

const filledCount = computed(
  () => options.value.filter((option) => option.label.trim().length > 0).length,
);
const maxChoiceOptions = computed(() =>
  Array.from({ length: Math.max(1, filledCount.value - 1) }, (_, i) => ({
    label: String(i + 2),
    value: i + 2,
  })),
);

watch([multiple, filledCount], () => {
  const upper = Math.max(2, filledCount.value);
  if (maxChoices.value > upper) {
    maxChoices.value = upper;
  }
  if (maxChoices.value < 2) {
    maxChoices.value = 2;
  }
});

function toInput(): CreatePollInput {
  return {
    question: question.value,
    options: options.value.map((option) => option.label),
    multiple: multiple.value,
    maxChoices: multiple.value ? maxChoices.value : 1,
    anonymous: anonymous.value,
    resultsVisibility: resultsVisibility.value,
    allowChange: allowChange.value,
    closesAt: closesAt.value === null ? null : new Date(closesAt.value).toISOString(),
  };
}

const issues = computed(() => createPollIssues(toInput(), new Date()));
const visibleIssues = computed(() => (submitted.value ? issues.value : []));

function addOption(): void {
  if (options.value.length < OPTIONS_MAX) {
    options.value.push(newOption());
  }
}

function removeOption(index: number): void {
  if (options.value.length > OPTIONS_MIN) {
    options.value.splice(index, 1);
  }
}

function move(index: number, delta: -1 | 1): void {
  const target = index + delta;
  const list = options.value;
  const [a, b] = [list[index], list[target]];
  if (a && b) {
    list[index] = b;
    list[target] = a;
  }
}

async function submit(): Promise<void> {
  submitted.value = true;
  serverError.value = null;
  if (issues.value.length > 0) {
    return;
  }
  submitting.value = true;
  try {
    const response = createPollResponseSchema.parse(
      await api.post("/polls", { roomId: props.roomId, ...toInput() }),
    );
    emit("insert", response.embedId);
  } catch (error) {
    serverError.value = pollErrorKey(error);
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <NElement class="poll-form-root">
    <NForm class="poll-form" :disabled="submitting" @submit.prevent="submit">
      <section class="poll-form-section">
        <NText strong class="poll-form-title">{{ t("form.question") }}</NText>
        <NInput
          v-model:value="question"
          :placeholder="t('form.questionPlaceholder')"
          :maxlength="300"
          :input-props="{ 'aria-label': t('form.question') }"
        />
      </section>

      <section class="poll-form-section">
        <NText strong class="poll-form-title">{{ t("form.options") }}</NText>
        <ul class="poll-form-options">
          <li v-for="(option, index) in options" :key="option.key" class="poll-form-option">
            <span
              class="poll-form-dot"
              :class="{ 'poll-form-dot-filled': option.label.trim().length > 0 }"
              aria-hidden="true"
            />
            <NInput
              v-model:value="option.label"
              class="poll-form-option-input"
              :placeholder="t('form.optionPlaceholder', { n: index + 1 })"
              :maxlength="100"
              :input-props="{ 'aria-label': t('form.optionPlaceholder', { n: index + 1 }) }"
            />
            <NButton
              quaternary
              circle
              size="small"
              :disabled="index === 0"
              :aria-label="t('form.moveUp')"
              @click="move(index, -1)"
            >
              <template #icon><NIcon :component="ArrowUpIcon" /></template>
            </NButton>
            <NButton
              quaternary
              circle
              size="small"
              :disabled="index === options.length - 1"
              :aria-label="t('form.moveDown')"
              @click="move(index, 1)"
            >
              <template #icon><NIcon :component="ArrowDownIcon" /></template>
            </NButton>
            <NButton
              quaternary
              circle
              size="small"
              :disabled="options.length <= OPTIONS_MIN"
              :aria-label="t('form.removeOption')"
              @click="removeOption(index)"
            >
              <template #icon><NIcon :component="Trash2Icon" /></template>
            </NButton>
          </li>
        </ul>
        <NButton
          class="poll-form-add"
          text
          :disabled="options.length >= OPTIONS_MAX"
          @click="addOption"
        >
          <template #icon><NIcon :component="PlusIcon" /></template>
          {{ t("form.addOption") }}
        </NButton>
      </section>

      <section class="poll-form-section poll-form-settings">
        <div class="poll-form-setting">
          <NText class="poll-form-setting-label">{{ t("form.choice") }}</NText>
          <div class="poll-form-setting-control">
            <NRadioGroup v-model:value="multiple">
              <NRadio :value="false">{{ t("form.single") }}</NRadio>
              <NRadio :value="true">{{ t("form.multiple") }}</NRadio>
            </NRadioGroup>
            <NSelect
              v-if="multiple"
              v-model:value="maxChoices"
              size="small"
              :options="maxChoiceOptions"
              :aria-label="t('form.maxChoices')"
            />
          </div>
        </div>

        <div class="poll-form-setting">
          <NText class="poll-form-setting-label">{{ t("form.voters") }}</NText>
          <div class="poll-form-setting-control">
            <NRadioGroup v-model:value="anonymous">
              <NRadio :value="false">{{ t("form.votersVisible") }}</NRadio>
              <NRadio :value="true">{{ t("form.votersAnonymous") }}</NRadio>
            </NRadioGroup>
          </div>
        </div>

        <div class="poll-form-setting">
          <NText class="poll-form-setting-label">{{ t("form.results") }}</NText>
          <div class="poll-form-setting-control">
            <NRadioGroup v-model:value="resultsVisibility">
              <NRadio value="ALWAYS">{{ t("form.resultsAlways") }}</NRadio>
              <NRadio value="AFTER_VOTE">{{ t("form.resultsAfterVote") }}</NRadio>
              <NRadio value="AFTER_CLOSE">{{ t("form.resultsAfterClose") }}</NRadio>
            </NRadioGroup>
          </div>
        </div>

        <div class="poll-form-setting poll-form-setting-inline">
          <NText class="poll-form-setting-label">{{ t("form.allowChange") }}</NText>
          <NSwitch v-model:value="allowChange" :aria-label="t('form.allowChange')" />
        </div>

        <div class="poll-form-setting">
          <NText class="poll-form-setting-label">{{ t("form.closesAt") }}</NText>
          <div class="poll-form-setting-control">
            <NDatePicker
              v-model:value="closesAt"
              type="datetime"
              clearable
              :placeholder="t('form.closesAtPlaceholder')"
            />
          </div>
        </div>
      </section>

      <div v-if="visibleIssues.length > 0 || serverError" class="poll-form-errors">
        <NText v-for="issue in visibleIssues" :key="issue" type="error">
          {{ t(`issues.${issue}`) }}
        </NText>
        <NText v-if="serverError" type="error">{{ t(serverError) }}</NText>
      </div>

      <div class="poll-form-actions">
        <NButton :disabled="submitting" @click="emit('cancel')">{{ t("form.cancel") }}</NButton>
        <NButton type="primary" attr-type="submit" :loading="submitting" :disabled="submitting">
          {{ t("form.submit") }}
        </NButton>
      </div>
    </NForm>
  </NElement>
</template>

<style scoped>
.poll-form {
  display: flex;
  flex-direction: column;
}

.poll-form-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 0;
}

.poll-form-section + .poll-form-section {
  border-top: 1px solid var(--divider-color);
}

.poll-form-title {
  font-size: var(--font-size-large, 16px);
  line-height: 1.35;
}

.poll-form-options {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.poll-form-option {
  display: flex;
  align-items: center;
  gap: 4px;
}

.poll-form-option-input {
  flex: 1;
  min-width: 0;
  margin-left: 8px;
}

.poll-form-dot {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--text-color-3);
  opacity: 0.4;
  transition: background-color 240ms cubic-bezier(0.16, 1, 0.3, 1);
}

.poll-form-dot-filled {
  background: var(--primary-color);
  opacity: 1;
}

.poll-form-add {
  align-self: flex-start;
}

.poll-form-settings {
  gap: 0;
  padding: 0;
}

.poll-form-setting {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 0;
}

.poll-form-setting + .poll-form-setting {
  border-top: 1px solid var(--divider-color);
}

.poll-form-setting-inline {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
}

.poll-form-setting-label {
  color: var(--text-color-2);
  font-size: var(--font-size-small, 13px);
}

.poll-form-setting-control {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.poll-form-errors {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 0;
}

.poll-form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 12px;
  border-top: 1px solid var(--divider-color);
}

@media (prefers-reduced-motion: reduce) {
  .poll-form-dot {
    transition: none;
  }
}
</style>
