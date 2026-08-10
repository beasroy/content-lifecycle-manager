import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import { useInfiniteQuery } from "@tanstack/react-query";
import * as agenciesApi from "../api/agencies";
import { useDebounced } from "../lib/useDebounced";

const PAGE_SIZE = 8;
const MENU_ESTIMATE_H = 300;

type AgencyComboboxProps = {
  value: number | null;
  valueName: string | null;
  onSelect: (agencyId: number) => void;
  onSelectName?: (name: string) => void;
  disabled?: boolean;
  saving?: boolean;
  placeholder?: string;
};

/**
 * Searchable agency picker with infinite scroll.
 *
 * The menu is portaled to document.body with fixed positioning so table
 * `overflow-x-auto` / card `overflow-hidden` can't clip it ("under the hood").
 */
export function AgencyCombobox({
  value,
  valueName,
  onSelect,
  onSelectName,
  disabled = false,
  saving = false,
  placeholder = "Select agency",
}: Readonly<AgencyComboboxProps>) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [pickedName, setPickedName] = useState<string | null>(null);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const debouncedTerm = useDebounced(term, 250);

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listboxId = useId();

  const query = useInfiniteQuery({
    queryKey: ["agencies", "search", debouncedTerm],
    queryFn: ({ pageParam }) =>
      agenciesApi.listAgencies({
        q: debouncedTerm || undefined,
        page: pageParam,
        limit: PAGE_SIZE,
      }),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.page < last.totalPages ? last.page + 1 : undefined,
    enabled: open,
  });

  const options = query.data?.pages.flatMap((p) => p.data) ?? [];
  const total = query.data?.pages[0]?.total ?? 0;

  const resolvedName =
    valueName ??
    pickedName ??
    (value !== null ? (options.find((a) => a.id === value)?.name ?? null) : null);

  useEffect(() => {
    if (valueName) setPickedName(null);
  }, [valueName]);

  useEffect(() => {
    if (value === null) setPickedName(null);
  }, [value]);

  useEffect(() => setActiveIndex(0), [debouncedTerm, options.length]);

  function placeMenu() {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const width = Math.max(rect.width, 240);
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < MENU_ESTIMATE_H && rect.top > spaceBelow;
    const left = Math.min(
      Math.max(8, rect.left),
      Math.max(8, window.innerWidth - width - 8)
    );

    setMenuStyle({
      position: "fixed",
      left,
      width,
      zIndex: 80,
      ...(openUp
        ? { bottom: window.innerHeight - rect.top + 6, top: "auto" }
        : { top: rect.bottom + 6, bottom: "auto" }),
    });
  }

  useLayoutEffect(() => {
    if (!open) return;
    placeMenu();
    inputRef.current?.focus();

    function onDocClick(e: MouseEvent) {
      const t = e.target as Node;
      if (rootRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      setOpen(false);
    }
    function onReposition() {
      placeMenu();
    }

    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("resize", onReposition);
    // capture scroll from overflow containers (table wrap, page, etc.)
    window.addEventListener("scroll", onReposition, true);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [open]);

  function choose(id: number, name: string) {
    setPickedName(name);
    onSelect(id);
    onSelectName?.(name);
    setOpen(false);
    setTerm("");
  }

  function onListScroll() {
    const el = listRef.current;
    if (!el) return;
    const nearBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 48;
    if (nearBottom && query.hasNextPage && !query.isFetchingNextPage) {
      void query.fetchNextPage();
    }
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      setOpen(false);
      setTerm("");
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => {
        const next = Math.min(i + 1, Math.max(options.length - 1, 0));
        if (next >= options.length - 2 && query.hasNextPage && !query.isFetchingNextPage) {
          void query.fetchNextPage();
        }
        return next;
      });
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const picked = options[activeIndex];
      if (picked) choose(picked.id, picked.name);
    }
  }

  const triggerLabel =
    saving
      ? "Saving…"
      : resolvedName ?? (value === null ? placeholder : `Agency #${value}`);

  const menu = open
    ? createPortal(
        <div
          ref={panelRef}
          style={menuStyle}
          className="overflow-hidden rounded-xl border border-line bg-white shadow-[var(--shadow-lift)]"
        >
          <div className="border-b border-line p-2">
            <input
              ref={inputRef}
              type="text"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Search agencies…"
              aria-label="Search agencies"
              aria-controls={listboxId}
              aria-autocomplete="list"
              className="w-full rounded-lg border border-line px-2.5 py-1.5 text-sm focus:border-teal focus:outline-none"
            />
          </div>

          <ul
            id={listboxId}
            ref={listRef}
            role="listbox"
            onScroll={onListScroll}
            className="max-h-56 overflow-y-auto py-1"
          >
            {query.isPending && (
              <li className="px-3 py-2 text-sm text-ink-soft">Searching…</li>
            )}
            {query.isError && (
              <li className="px-3 py-2 text-sm text-danger">Could not load agencies</li>
            )}
            {query.isSuccess && options.length === 0 && (
              <li className="px-3 py-2 text-sm text-ink-soft">
                {term ? `No agency starts with “${term}”` : "No agencies yet"}
              </li>
            )}
            {options.map((a, i) => {
              const selected = a.id === value;
              return (
                <li key={a.id} role="option" aria-selected={selected}>
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(i)}
                    onClick={() => choose(a.id, a.name)}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm ${
                      i === activeIndex ? "bg-mist" : ""
                    } ${selected ? "font-semibold text-teal" : "text-ink"}`}
                  >
                    <span className="truncate">{a.name}</span>
                    {selected && <span aria-hidden>✓</span>}
                  </button>
                </li>
              );
            })}
            {query.isFetchingNextPage && (
              <li className="px-3 py-2 text-center text-xs text-ink-soft">Loading more…</li>
            )}
            {query.isSuccess &&
              !query.hasNextPage &&
              options.length > 0 &&
              total > PAGE_SIZE && (
                <li className="px-3 py-2 text-center text-xs text-ink-soft">End of list</li>
              )}
          </ul>
        </div>,
        document.body
      )
    : null;

  return (
    <div className="relative" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled || saving}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border border-line bg-white px-3 py-1.5 text-left text-sm transition hover:border-ink/25 disabled:cursor-not-allowed disabled:opacity-60 ${
          value === null && !resolvedName ? "text-ink-soft" : "text-ink"
        }`}
      >
        <span className="truncate">{triggerLabel}</span>
        <span className="shrink-0 text-[0.65rem] text-ink-soft" aria-hidden>
          ▾
        </span>
      </button>
      {menu}
    </div>
  );
}
