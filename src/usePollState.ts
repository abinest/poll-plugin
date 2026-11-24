import { usePluginContext } from "@abinest/plugin-sdk-panel";
import { onMounted, ref, watch, type Ref } from "vue";

import { liveDataSchema, pollStateSchema, type LiveData, type PollState } from "./contract";
import { pollErrorKey } from "./usePollErrors";

/**
 * Holds one poll card's state. Two sources feed it, the card's own responses and the live data the
 * host passes in. `revision` orders them, so a late response never rolls the counts back.
 */
export function usePollState(embedId: string, data: Ref<Readonly<Record<string, unknown>> | null>) {
  const { api } = usePluginContext();

  const state = ref<PollState | null>(null);
  const loadFailed = ref(false);
  const busy = ref(false);
  const errorKey = ref<ReturnType<typeof pollErrorKey> | null>(null);
  let lastLive: LiveData | null = null;

  async function load(): Promise<void> {
    try {
      const next = pollStateSchema.parse(await api.get("/state", { embedId }));
      loadFailed.value = false;
      applyState(next);
    } catch {
      if (!state.value) {
        loadFailed.value = true;
      }
    }
  }

  /** A response applies unless the card already shows a newer revision. */
  function applyState(next: PollState): void {
    if (state.value && next.revision < state.value.revision) {
      return;
    }
    state.value = next;
    if (lastLive) {
      applyLive(lastLive);
    }
  }

  function applyLive(live: LiveData): void {
    const current = state.value;
    if (!current || live.revision <= current.revision) {
      return;
    }
    const next: PollState = {
      ...current,
      revision: live.revision,
      voterCount: live.voterCount,
      closesAt: live.closesAt,
      closedAt: live.closedAt,
      counts: live.counts ?? (current.canSeeResults ? current.counts : null),
    };
    if (live.counts) {
      next.canSeeResults = true;
    }
    state.value = next;
    if (live.counts === null && current.canSeeResults) {
      void load();
    }
  }

  watch(data, (value) => {
    const parsed = liveDataSchema.safeParse(value);
    if (!parsed.success) {
      return;
    }
    lastLive = parsed.data;
    applyLive(parsed.data);
  });

  async function write(path: string, body: Record<string, unknown>): Promise<void> {
    busy.value = true;
    errorKey.value = null;
    try {
      applyState(pollStateSchema.parse(await api.post(path, { embedId, ...body })));
    } catch (error) {
      errorKey.value = pollErrorKey(error);
    } finally {
      busy.value = false;
    }
  }

  const vote = (optionIds: string[]): Promise<void> => write("/votes", { optionIds });
  const close = (): Promise<void> => write("/close", {});

  onMounted(() => {
    void load();
  });

  return { state, loadFailed, busy, errorKey, vote, close, reload: load };
}
