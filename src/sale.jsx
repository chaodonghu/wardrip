import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpRight, Tag } from "@phosphor-icons/react";
import { listingUrl, MARKETPLACES, saleStatus } from "../shared/sale.mjs";
import "./sale.css";

const STATUS_LABELS = { none: "None", "for-sale": "For sale", sold: "Sold" };

function listings(sale) {
  return MARKETPLACES.map((market) => ({ name: market.name, url: listingUrl(sale[market.id], market) }))
    .filter(({ url }) => url);
}

function SaleDetails({ sale, links }) {
  return (
    <>
      <div className="sale-heading">
        <span>{STATUS_LABELS[saleStatus(sale)]}</span>
        {sale.size && <span className="sale-size">Size {sale.size}</span>}
      </div>
      {links.map(({ name, url }) => (
        <a key={name} className="sale-link" href={url} target="_blank" rel="noopener noreferrer">
          {name} <ArrowUpRight size={15} aria-hidden="true" />
        </a>
      ))}
    </>
  );
}

export function SaleTag({ item, onOpen }) {
  const [open, setOpen] = useState(null);
  const root = useRef(null);
  const trigger = useRef(null);
  const panel = useRef(null);
  const hoverTimer = useRef(null);
  const panelId = useId();
  const links = listings(item.sale);
  const name = item.name || "this piece";

  // Allow the pointer to cross the gap diagonally on the way to a listing.
  useEffect(() => () => clearTimeout(hoverTimer.current), []);
  const hover = (entering) => {
    clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => {
      setOpen((current) => {
        if (current === "pinned" || current === "focus") return current;
        return entering ? "hover" : null;
      });
    }, 130);
  };

  // Keep the garment visible when there's room beside it and keep the links on screen.
  useLayoutEffect(() => {
    if (!open) return;
    const popover = panel.current;
    const place = () => {
      const { right, top, bottom } = trigger.current.getBoundingClientRect();
      const beside = right + popover.offsetWidth < document.documentElement.clientWidth;
      popover.classList.toggle("beside", beside);
      const spaceBelow = window.innerHeight - (beside ? top : bottom);
      popover.classList.toggle("above", spaceBelow < popover.offsetHeight && top > spaceBelow);
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event) => {
      if (!root.current?.contains(event.target)) setOpen(null);
    };
    const escape = (event) => {
      if (event.key !== "Escape") return;
      clearTimeout(hoverTimer.current);
      if (root.current?.contains(document.activeElement)) trigger.current?.focus();
      setOpen(null);
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const label = STATUS_LABELS[saleStatus(item.sale)];
  const tag = <Tag size={20} weight={item.sale.sold ? "fill" : "regular"} aria-hidden="true" />;
  return (
    <div className="sale-tag" ref={root}
      onPointerEnter={(event) => { if (event.pointerType === "mouse") hover(true); }}
      onPointerLeave={(event) => { if (event.pointerType === "mouse") hover(false); }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(null); }}
    >
      {links.length === 1 ? (
        <a className="sale-trigger" ref={trigger} href={links[0].url} target="_blank" rel="noopener noreferrer"
          aria-label={`${label}, view ${name} on ${links[0].name}`}
          onFocus={(event) => { if (event.target.matches(":focus-visible")) setOpen("focus"); }}>
          {tag}
        </a>
      ) : (
        <button type="button" className="sale-trigger" ref={trigger}
          aria-label={links.length ? `${label}, listings for ${name}` : `${label}, view ${name}`}
          aria-expanded={links.length ? !!open : undefined} aria-controls={open ? panelId : undefined}
          onClick={() => {
            clearTimeout(hoverTimer.current);
            if (links.length) setOpen(open === "pinned" ? null : "pinned");
            else { setOpen(null); onOpen(item.id); }
          }}>
          {tag}
        </button>
      )}
      {open && <div className="sale-popover" ref={panel} id={panelId}>
        <SaleDetails sale={item.sale} links={links} />
      </div>}
    </div>
  );
}

export function SaleEditor({ sale, onChange }) {
  const previous = useRef(null);
  const status = saleStatus(sale);
  const update = (key, value) => onChange({ ...sale, [key]: value });
  const changeStatus = (choice) => {
    if (choice === "none") {
      previous.current = sale;
      onChange(null);
      return;
    }
    const next = { ...(sale ?? previous.current) };
    if (choice === "sold") next.sold = true;
    else delete next.sold;
    onChange(next);
  };

  return (
    <section className="piece-sale" aria-label="Sale settings">
      <div className="sale-status" role="radiogroup" aria-label="Sale tag">
        <span><Tag size={18} weight={sale?.sold ? "fill" : "regular"} aria-hidden="true" /> Sale tag</span>
        <div className="sale-choices">
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <label key={value}>
              <input type="radio" name="sale-tag" value={value} checked={status === value} onChange={() => changeStatus(value)} />
              {label}
            </label>
          ))}
        </div>
      </div>
      {sale && (
        <>
          <div className="sale-market">
            <label htmlFor="sale-size">Size</label>
            <input id="sale-size" placeholder="Optional" maxLength={32} value={sale.size || ""}
              onChange={(event) => update("size", event.target.value)} />
          </div>
          <p>Public listing links</p>
          {MARKETPLACES.map((market) => {
            const { id, name } = market;
            const url = listingUrl(sale[id], market);
            return (
              <div className="sale-market" key={id}>
                <label htmlFor={`listing-${id}`}>{name}</label>
                <input id={`listing-${id}`} type="url" placeholder="Paste listing link" maxLength={2048}
                  value={sale[id] || ""} onChange={(event) => update(id, event.target.value)} />
                {url && <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${name} listing`}>
                  <ArrowUpRight size={16} aria-hidden="true" />
                </a>}
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}

export function SaleListing({ sale }) {
  if (!sale) return null;
  return (
    <section className="piece-sale" aria-label={STATUS_LABELS[saleStatus(sale)]}>
      <SaleDetails sale={sale} links={listings(sale)} />
    </section>
  );
}
