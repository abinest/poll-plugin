<script setup lang="ts">
import { NButton, NCheckbox, NElement, NPopover, NRadio, NSpin, NTag, NText } from "naive-ui";
import { computed, onBeforeUnmount, ref, toRef, watch } from "vue";

import PollVoters from "./PollVoters.vue";
import { usePollI18n } from "./usePollI18n";
import { usePollState } from "./usePollState";

const props = defineProps<{
  embedId: string;
  roomId: string;
  kind: string;
  embedRef: string;
  data: Readonly<Record<string, unknown>> | null;
}>();

const { t, locale } = usePollI18n();
const { state, loadFailed, busy, errorKey, vote, close } = usePollState(
  props.embedId,
  toRef(props, "data"),
);

const draft = ref<string[]>([]);
watch(
  () => state.value?.selected,
  (selected) => {
    draft.value = [...(selected ?? [])];
  },
  { immediate: true },
);

const formatter = computed(
  () => new Intl.DateTimeFormat(locale.value, { dateStyle: "medium", timeStyle: "short" }),
);
const formatDate = (iso: string): string => formatter.value.format(new Date(iso));

const closed = computed(() => {
  const current = state.value;
  if (!current) {
    return false;
  }
  return (
    current.closedAt !== null ||
    (current.closesAt !== null && new Date(current.closesAt).getTime() <= Date.now())
  );
});

const hasVoted = computed(() => (state.value?.selected.length ?? 0) > 0);
const locked = computed(
  () => closed.value || busy.value || (hasVoted.value && !state.value?.allowChange),
);
const canRetract = computed(
  () => !closed.value && hasVoted.value && state.value?.allowChange === true,
);
const draftChanged = computed(() => {
  const selected = state.value?.selected ?? [];
  return draft.value.length !== selected.length || draft.value.some((id) => !selected.includes(id));
});

const MAX_DOTS = 20;
const CHANGED_HOLD_MS = 2500;

interface DotRow {
  mine: boolean;
  others: number[];
  extra: number;
}

/** One dot per vote; the viewer's own dot leads, and a long row is capped with a "+n" tail. */
function dotsFor(optionId: string): DotRow | null {
  const current = state.value;
  if (!current?.counts) {
    return null;
  }
  const mine = current.selected.includes(optionId);
  const others = Math.max(0, (current.counts[optionId] ?? 0) - (mine ? 1 : 0));
  const shown = Math.min(others, MAX_DOTS - (mine ? 1 : 0));
  return { mine, others: Array.from({ length: shown }, (_, i) => i), extra: others - shown };
}

// A count moved by live data stays accented for a moment, so a change is noticed, not missed.
const changed = ref<ReadonlySet<string>>(new Set());
const holdTimers = new Map<string, ReturnType<typeof setTimeout>>();

function hold(optionId: string): void {
  clearTimeout(holdTimers.get(optionId));
  changed.value = new Set(changed.value).add(optionId);
  holdTimers.set(
    optionId,
    setTimeout(() => {
      const rest = new Set(changed.value);
      rest.delete(optionId);
      changed.value = rest;
      holdTimers.delete(optionId);
    }, CHANGED_HOLD_MS),
  );
}

watch(
  () => state.value?.counts,
  (next, previous) => {
    if (!next || !previous) {
      return;
    }
    for (const [optionId, count] of Object.entries(next)) {
      if (previous[optionId] !== count) {
        hold(optionId);
      }
    }
  },
);

onBeforeUnmount(() => {
  holdTimers.forEach((timer) => clearTimeout(timer));
});

function toggle(optionId: string, checked: boolean): void {
  const max = state.value?.maxChoices ?? 1;
  draft.value = checked
    ? [...draft.value, optionId].slice(0, max)
    : draft.value.filter((id) => id !== optionId);
}

function selectOption(optionId: string): void {
  if (!locked.value && !state.value?.selected.includes(optionId)) {
    void vote([optionId]);
  }
}

/** Lets the whole option row, dot row included, act as the control; real controls handle their own clicks. */
function onRowClick(optionId: string, event: MouseEvent): void {
  const target = event.target;
  if (target instanceof Element && target.closest(".n-radio, .n-checkbox, button")) {
    return;
  }
  const current = state.value;
  if (!current || locked.value) {
    return;
  }
  if (!current.multiple) {
    selectOption(optionId);
    return;
  }
  const checked = draft.value.includes(optionId);
  if (checked || draft.value.length < current.maxChoices) {
    toggle(optionId, !checked);
  }
}

const hiddenNote = computed(() => {
  const current = state.value;
  if (!current || current.canSeeResults) {
    return null;
  }
  return current.resultsVisibility === "AFTER_VOTE"
    ? t("card.hiddenAfterVote")
    : t("card.hiddenAfterClose");
});

const voterCountText = computed(() =>
  state.value?.voterCount === 1
    ? t("card.voterCountOne")
    : t("card.voterCount", { count: state.value?.voterCount ?? 0 }),
);

const timeText = computed(() => {
  const current = state.value;
  if (!current) {
    return null;
  }
  if (current.closedAt) {
    return t("card.closedAt", { date: formatDate(current.closedAt) });
  }
  return current.closesAt ? t("card.closesAt", { date: formatDate(current.closesAt) }) : null;
});
</script>

<template>
  <NElement class="poll-card">
    <NSpin v-if="!state && !loadFailed" size="small">
      <NText depth="3">{{ t("card.loading") }}</NText>
    </NSpin>
    <NText v-else-if="!state" type="error">{{ t("card.loadFailed") }}</NText>
    <template v-else>
      <header class="poll-card-head">
        <NText strong class="poll-card-question">{{ state.question }}</NText>
        <NTag v-if="closed" size="small" round>{{ t("card.closed") }}</NTag>
      </header>

      <ul class="poll-card-options">
        <li
          v-for="option in state.options"
          :key="option.id"
          class="poll-card-option"
          :class="{ 'poll-card-option-active': !locked }"
          @click="onRowClick(option.id, $event)"
        >
          <div class="poll-card-option-row">
            <NRadio
              v-if="!state.multiple"
              class="poll-card-control"
              :checked="state.selected.includes(option.id)"
              :disabled="locked"
              @update:checked="selectOption(option.id)"
            >
              {{ option.label }}
            </NRadio>
            <NCheckbox
              v-else
              class="poll-card-control"
              :checked="draft.includes(option.id)"
              :disabled="locked || (!draft.includes(option.id) && draft.length >= state.maxChoices)"
              @update:checked="(checked: boolean) => toggle(option.id, checked)"
            >
              {{ option.label }}
            </NCheckbox>
            <template v-if="state.counts">
              <NPopover
                v-if="!state.anonymous && (state.counts[option.id] ?? 0) > 0"
                trigger="click"
                placement="bottom-end"
              >
                <template #trigger>
                  <NButton
                    text
                    :aria-label="
                      t('card.viewVoters', {
                        option: option.label,
                        count: state.counts[option.id] ?? 0,
                      })
                    "
                    class="poll-card-count poll-card-count-button"
                    :class="{ 'poll-card-count-changed': changed.has(option.id) }"
                  >
                    {{ state.counts[option.id] ?? 0 }}
                  </NButton>
                </template>
                <PollVoters :embed-id="embedId" :option-id="option.id" />
              </NPopover>
              <span
                v-else
                class="poll-card-count"
                :class="{ 'poll-card-count-changed': changed.has(option.id) }"
              >
                {{ state.counts[option.id] ?? 0 }}
              </span>
            </template>
          </div>
          <TransitionGroup
            v-if="dotsFor(option.id)"
            name="poll-dot"
            tag="div"
            class="poll-card-dots"
            aria-hidden="true"
          >
            <span v-if="dotsFor(option.id)?.mine" key="mine" class="poll-dot poll-dot-mine" />
            <span v-for="n in dotsFor(option.id)?.others" :key="n" class="poll-dot" />
            <span v-if="(dotsFor(option.id)?.extra ?? 0) > 0" key="extra" class="poll-dot-extra">
              +{{ dotsFor(option.id)?.extra }}
            </span>
          </TransitionGroup>
        </li>
      </ul>

      <NText v-if="hiddenNote" depth="3" class="poll-card-meta">{{ hiddenNote }}</NText>

      <div v-if="!closed" class="poll-card-actions">
        <NButton
          v-if="state.multiple"
          size="small"
          type="primary"
          :loading="busy"
          :disabled="locked || !draftChanged"
          @click="vote(draft)"
        >
          {{ t("card.vote") }}
        </NButton>
        <NButton
          v-if="canRetract && !state.multiple"
          size="small"
          text
          :disabled="busy"
          @click="vote([])"
        >
          {{ t("card.retract") }}
        </NButton>
        <NButton
          v-if="state.canClose"
          class="poll-card-close"
          size="small"
          text
          type="error"
          :disabled="busy"
          @click="close()"
        >
          {{ t("card.close") }}
        </NButton>
      </div>

      <NText v-if="errorKey" type="error">{{ t(errorKey) }}</NText>

      <footer class="poll-card-foot">
        <NText depth="3" class="poll-card-meta">{{ voterCountText }}</NText>
        <NText v-if="timeText" depth="3" class="poll-card-meta">{{ timeText }}</NText>
      </footer>
    </template>
  </NElement>
</template>

<style scoped>
.poll-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  box-sizing: border-box;
  width: 100%;
  min-width: 260px;
  max-width: 420px;
  padding: 12px 14px;
  border: 1px solid var(--divider-color);
  border-radius: 8px;
}

.poll-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.poll-card-question {
  font-size: var(--font-size-large, 16px);
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.poll-card-meta {
  font-size: var(--font-size-small, 13px);
  font-variant-numeric: tabular-nums;
}

.poll-card-options {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.poll-card-option {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 0;
}

.poll-card-option + .poll-card-option {
  border-top: 1px solid var(--divider-color);
}

.poll-card-option-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.poll-card-option-active {
  cursor: pointer;
}

.poll-card-control {
  flex: 1;
  min-width: 0;
}

/* The host disables the label colour on closed or final polls; the result stays readable. */
.poll-card :deep(.n-radio--disabled .n-radio__label),
.poll-card :deep(.n-checkbox--disabled .n-checkbox__label) {
  color: var(--text-color-2);
}

span.poll-card-count:not(.poll-card-count-changed) {
  color: var(--text-color-2);
}

.poll-card-count-button {
  min-width: 24px;
  min-height: 24px;
  justify-content: flex-end;
  text-decoration: underline dotted;
  text-underline-offset: 4px;
}

.poll-card-close {
  margin-left: auto;
}

.poll-card-count {
  min-width: 2ch;
  text-align: right;
  font-variant-numeric: tabular-nums;
  transition:
    color 400ms ease-out,
    font-weight 400ms ease-out;
}

.poll-card-count-changed {
  color: var(--primary-color);
  font-weight: 600;
}

.poll-card-dots {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  min-height: 10px;
  padding-left: 26px;
}

.poll-dot {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--text-color-3);
}

.poll-dot-mine {
  background: var(--primary-color);
}

.poll-dot-extra {
  color: var(--text-color-3);
  font-size: var(--font-size-mini, 12px);
  font-variant-numeric: tabular-nums;
  line-height: 10px;
}

.poll-dot-enter-from {
  opacity: 0;
  transform: scale(0.4);
}

.poll-dot-enter-active {
  transition:
    opacity 240ms cubic-bezier(0.16, 1, 0.3, 1),
    transform 240ms cubic-bezier(0.16, 1, 0.3, 1);
}

.poll-card-actions,
.poll-card-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
}

.poll-card-foot {
  justify-content: space-between;
}

@media (prefers-reduced-motion: reduce) {
  .poll-dot-enter-active,
  .poll-card-count {
    transition: none;
  }
}
</style>
