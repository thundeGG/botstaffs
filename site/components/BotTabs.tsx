"use client";

import { ReactNode, useEffect, useRef, useState, type KeyboardEvent } from "react";

const TABS = [
  ["overview", "概览"],
  ["fans", "粉丝团"],
  ["proposals", "共建提案"],
] as const;
type Anchor = (typeof TABS)[number][0];

const PANEL_ID = "bot-tab-panel";

export default function BotTabs({
  overview,
  fans,
  proposals,
}: {
  overview: ReactNode;
  fans: ReactNode;
  proposals: ReactNode;
}) {
  const [active, setActive] = useState<Anchor>("overview");
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const select = (anchor: Anchor) => {
    setActive(anchor);
    history.replaceState(null, "", `#${anchor}`);
    // replaceState does not fire hashchange; notify other listeners (e.g. LoginLink).
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  };

  useEffect(() => {
    const fromHash = () => {
      const hash = location.hash.slice(1);
      setActive(TABS.some(([a]) => a === hash) ? (hash as Anchor) : "overview");
    };
    fromHash();
    addEventListener("hashchange", fromHash);
    return () => removeEventListener("hashchange", fromHash);
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    const index = TABS.findIndex(([a]) => a === active);
    let next = index;
    if (e.key === "ArrowRight") next = (index + 1) % TABS.length;
    else if (e.key === "ArrowLeft") next = (index + TABS.length - 1) % TABS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = TABS.length - 1;
    else return;
    e.preventDefault();
    select(TABS[next][0]);
    refs.current[next]?.focus();
  };

  const panel = active === "overview" ? overview : active === "fans" ? fans : proposals;

  return (
    <>
      <div
        role="tablist"
        aria-label="Bot 详情"
        onKeyDown={onKeyDown}
        className="sticky top-0 z-20 -mx-4 border-b border-zinc-800 bg-zinc-950/90 px-4 backdrop-blur"
      >
        <div className="mx-auto flex max-w-6xl">
          {TABS.map(([anchor, label], i) => (
            <button
              key={anchor}
              ref={(el) => {
                refs.current[i] = el;
              }}
              id={anchor}
              type="button"
              role="tab"
              aria-selected={active === anchor}
              aria-controls={PANEL_ID}
              tabIndex={active === anchor ? 0 : -1}
              onClick={() => select(anchor)}
              className="flex-1 px-2 py-3 text-sm text-zinc-400 hover:text-white aria-selected:border-b-2 aria-selected:border-cyan-400 aria-selected:text-cyan-300"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <section
        id={PANEL_ID}
        role="tabpanel"
        aria-labelledby={active}
        tabIndex={0}
        className="mt-8"
      >
        {panel}
      </section>
    </>
  );
}
