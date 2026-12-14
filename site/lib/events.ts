type EventKind = "comments" | "proposals";
type Listener = (kind: EventKind) => void;

type EventState = { listeners: Map<string, Set<Listener>> };
const KEY = "__botstaff_events__";
const globalState = globalThis as typeof globalThis & { [KEY]?: EventState };
const state = (globalState[KEY] ??= { listeners: new Map() });

export function publish(slug: string, kind: EventKind): void {
  for (const listener of state.listeners.get(slug) ?? []) {
    try {
      listener(kind);
    } catch {
      // A broken subscriber must not prevent other clients from receiving updates.
    }
  }
}

export function subscribe(slug: string, listener: Listener): () => void {
  let listeners = state.listeners.get(slug);
  if (!listeners) {
    listeners = new Set();
    state.listeners.set(slug, listeners);
  }
  listeners.add(listener);
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    listeners!.delete(listener);
    if (listeners!.size === 0) state.listeners.delete(slug);
  };
}
