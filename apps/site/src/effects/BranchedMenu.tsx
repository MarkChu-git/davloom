/*
 * BranchedMenu, from React Bits (https://reactbits.dev/components/branched-menu) by David Haz, under the
 * MIT + Commons Clause license in apps/site/THIRD_PARTY.md, not the AGPL of the rest of the site.
 * Changes: no "use client" line; no icon library (an icon is a node, and the sample items have none);
 * a section or a row may be a link (href); the page may choose the selected row (value), which opens its
 * section and closes the others; the landmark may have a name; no ResizeObserver, no error. It is not
 * type-checked or linted here, as it is not ours to rewrite.
 */
// @ts-nocheck

import React, {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import "./BranchedMenu.css";

export interface BranchedMenuChild {
  value: string;
  label: string;
  icon?: ReactNode;
  href?: string;
}

export interface BranchedMenuItem {
  label: string;
  value?: string;
  href?: string;
  children?: BranchedMenuChild[];
}

export interface BranchedMenuProps {
  items?: BranchedMenuItem[];
  defaultOpen?: number | number[];
  defaultActive?: string;
  /** The selected row, chosen by the page; its section is opened and the others close (added). */
  value?: string;
  /** The name of the landmark (added). */
  label?: string;
  onSelect?: (value: string, item: BranchedMenuChild | BranchedMenuItem) => void;
  onToggle?: (index: number, open: boolean) => void;
  color?: string;
  accentColor?: string;
  lineColor?: string;
  width?: number;
  rowHeight?: number;
  indent?: number;
  trunk?: number;
  radius?: number;
  lineWidth?: number;
  fontSize?: number;
  drawDuration?: number;
  foldDuration?: number;
  className?: string;
}

const DEFAULT_ITEMS: BranchedMenuItem[] = [
  {
    label: "Getting started",
    children: [
      { value: "install", label: "Installation" },
      { value: "quick", label: "Quick start" },
      { value: "config", label: "Configuration" },
      { value: "theming", label: "Theming" },
    ],
  },
  {
    label: "Components",
    children: [
      { value: "buttons", label: "Buttons" },
      { value: "typography", label: "Typography" },
      { value: "overlays", label: "Overlays" },
      { value: "toasts", label: "Toasts" },
    ],
  },
];
const PAD = 6;
const MARK = 16;

const toSet = (open: number | number[]) =>
  new Set(Array.isArray(open) ? open : open >= 0 ? [open] : []);

/** A row is a link when it has an address and a button when it has none (added). */
const Row = ({
  href,
  children,
  ...rest
}: { href?: string } & React.HTMLAttributes<HTMLElement> & { tabIndex?: number }) =>
  href === undefined ? (
    <button type="button" {...rest}>
      {children}
    </button>
  ) : (
    <a href={href} {...rest}>
      {children}
    </a>
  );

const BranchedMenu: React.FC<BranchedMenuProps> = ({
  items = DEFAULT_ITEMS,
  defaultOpen = 0,
  defaultActive = "",
  value,
  label,
  onSelect,
  onToggle,
  color = "#f5f5f5",
  accentColor = "#f5f5f5",
  lineColor = "#3f3f46",
  width = 240,
  rowHeight = 36,
  indent = 40,
  trunk = 14,
  radius = 10,
  lineWidth = 1.5,
  fontSize = 14,
  drawDuration = 400,
  foldDuration = 300,
  className = "",
}) => {
  const sectionOf = (v: string | undefined) =>
    v === undefined
      ? -1
      : items.findIndex((it) => it.value === v || it.children?.some((kid) => kid.value === v));
  const [open, setOpen] = useState<Set<number>>(() =>
    sectionOf(value) >= 0 ? toSet(sectionOf(value)) : toSet(defaultOpen),
  );
  const [picked, setActive] = useState(() => {
    if (defaultActive) return defaultActive;
    const first = items.find((it, i) => it.children && toSet(defaultOpen).has(i));
    return first?.children?.[0]?.value ?? "";
  });
  const active = value ?? picked;
  const navRef = useRef<HTMLElement>(null);
  const heads = useRef<(HTMLButtonElement | HTMLAnchorElement | null)[]>([]);
  const markerRef = useRef<HTMLSpanElement>(null);
  const latest = useRef<{
    onSelect?: BranchedMenuProps["onSelect"];
    onToggle?: BranchedMenuProps["onToggle"];
  }>({});
  latest.current = { onSelect, onToggle };

  // A page that chooses the row opens that row's section when the choice moves, and closes the rest.
  useEffect(() => {
    const at = sectionOf(value);
    if (at >= 0) setOpen((prev) => (prev.size === 1 && prev.has(at) ? prev : new Set([at])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const activeSection = items.findIndex((it) => it.children?.some((kid) => kid.value === active));
  const markerShown = activeSection >= 0 && open.has(activeSection);
  useLayoutEffect(() => {
    const place = (glide: boolean) => {
      const m = markerRef.current;
      const el = heads.current[activeSection];
      if (!m) return;
      const on = markerShown && el;
      if (!glide) m.style.transition = "none";
      if (on) m.style.top = `${el.offsetTop + (el.offsetHeight - MARK) / 2}px`;
      m.toggleAttribute("data-on", Boolean(on));
      if (!glide) {
        void m.offsetHeight;
        m.style.transition = "";
      }
    };
    place(true);
    let first = true;
    // No ResizeObserver, no placing again on a resize (a guard, added).
    const ro =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(() => {
            if (first) {
              first = false;
              return;
            }
            place(false);
          })
        : null;
    if (navRef.current) ro?.observe(navRef.current);
    return () => ro?.disconnect();
  }, [activeSection, markerShown, items, fontSize, rowHeight]);

  const select = (value: string, item: BranchedMenuChild | BranchedMenuItem) => {
    setActive(value);
    latest.current.onSelect?.(value, item);
  };
  const toggle = (i: number) => {
    setOpen((prev) => {
      const next = new Set(prev);
      const isOpen = !next.has(i);
      if (isOpen) next.add(i);
      else next.delete(i);
      latest.current.onToggle?.(i, isOpen);
      return next;
    });
  };

  const r = Math.min(radius, rowHeight / 2 - 2);
  const endX = indent - 8;
  const rowY = (k: number) => PAD + k * rowHeight + rowHeight / 2;
  const branch = (k: number) =>
    `M ${trunk} ${rowY(k) - r} A ${r} ${r} 0 0 0 ${trunk + r} ${rowY(k)} H ${endX}`;
  const reach = (k: number) =>
    `M ${trunk} 0 V ${rowY(k) - r} A ${r} ${r} 0 0 0 ${trunk + r} ${rowY(k)} H ${endX}`;
  const length = (k: number) => rowY(k) - r + (Math.PI * r) / 2 + (endX - trunk - r);

  return (
    <nav
      ref={navRef}
      aria-label={label}
      className={`branched-menu${className ? ` ${className}` : ""}`}
      style={
        {
          "--bm-w": `${width}px`,
          "--bm-ink": color,
          "--bm-accent": accentColor,
          "--bm-line": lineColor,
          "--bm-font": `${fontSize}px`,
          "--bm-row": `${rowHeight}px`,
          "--bm-indent": `${indent}px`,
          "--bm-line-w": lineWidth,
          "--bm-draw": `${drawDuration}ms`,
          "--bm-fold": `${foldDuration}ms`,
        } as CSSProperties
      }
    >
      <span ref={markerRef} className="branched-menu__marker" aria-hidden="true" />
      {items.map((item, i) => {
        const kids = item.children;
        const isOpen = kids ? open.has(i) : false;
        const leafValue = item.value ?? item.label;
        const leafActive = !kids && leafValue === active;
        const bodyH = kids ? PAD * 2 + kids.length * rowHeight : 0;
        return (
          <div
            key={item.value ?? item.label}
            className="branched-menu__section"
            data-open={isOpen ? "" : undefined}
          >
            {item.href === undefined ? (
              <button
                ref={(el) => {
                  heads.current[i] = el;
                }}
                type="button"
                className="branched-menu__head"
                aria-expanded={kids ? isOpen : undefined}
                aria-current={leafActive ? "true" : undefined}
                data-active={leafActive ? "" : undefined}
                onClick={() => (kids ? toggle(i) : select(leafValue, item))}
              >
                {item.label}
              </button>
            ) : (
              <a
                ref={(el) => {
                  heads.current[i] = el;
                }}
                href={item.href}
                className="branched-menu__head"
                aria-expanded={kids ? isOpen : undefined}
                aria-current={leafActive || (kids && leafValue === active) ? "true" : undefined}
                data-active={leafActive || (kids && leafValue === active) ? "" : undefined}
                onClick={() => (kids ? toggle(i) : select(leafValue, item))}
              >
                {item.label}
              </a>
            )}
            {kids ? (
              <div className="branched-menu__body">
                <div className="branched-menu__fold">
                  <div className="branched-menu__tree" style={{ height: bodyH }}>
                    <svg
                      className="branched-menu__lines"
                      width={indent}
                      height={bodyH}
                      aria-hidden="true"
                    >
                      <path
                        className="branched-menu__base"
                        d={`M ${trunk} 0 V ${rowY(kids.length - 1) - r}`}
                      />
                      {kids.map((kid, k) => (
                        <path key={kid.value} className="branched-menu__base" d={branch(k)} />
                      ))}
                      {kids.map((kid, k) => (
                        <path
                          key={kid.value}
                          className="branched-menu__reach"
                          d={reach(k)}
                          style={{
                            strokeDasharray: length(k),
                            strokeDashoffset: kid.value === active ? 0 : length(k),
                          }}
                        />
                      ))}
                    </svg>
                    {kids.map((kid) => (
                      <Row
                        key={kid.value}
                        href={kid.href}
                        className="branched-menu__item"
                        aria-current={kid.value === active ? "true" : undefined}
                        data-active={kid.value === active ? "" : undefined}
                        tabIndex={isOpen ? 0 : -1}
                        onClick={() => select(kid.value, kid)}
                        title={kid.label}
                      >
                        {kid.icon ? (
                          <span className="branched-menu__icon" aria-hidden="true">
                            {kid.icon}
                          </span>
                        ) : null}
                        <span className="branched-menu__label">{kid.label}</span>
                      </Row>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        );
      })}
    </nav>
  );
};

export default BranchedMenu;
