import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpRight, Tag } from "@phosphor-icons/react";
import { listingUrl, MARKETPLACES } from "../shared/sale.mjs";
import "./sale.css";

function listings(sale) {
  return MARKETPLACES.map((market) => ({ name: market.name, url: listingUrl(sale[market.id], market) }))
    .filter(({ url }) => url);
}

function SaleDetails({ sale, links }) {
  return (
    <>
      <div className="sale-heading">
        <span>For sale</span>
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

export function SaleCaption({ item }) {
  const links = listings(item.sale);
  const marketplace = links.length > 1 ? `${links.length} listings` : links[0]?.name;
  const details = [item.sale.size && `Size ${item.sale.size}`, marketplace].filter(Boolean).join(" · ");
  return (
    <span className="sale-caption">
      <span>{item.name}</span>
      {details && <small>{details}</small>}
    </span>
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

  const icon = <Tag size={20} aria-hidden="true" />;
  return (
    <div className="sale-tag" ref={root}
      onPointerEnter={(event) => { if (event.pointerType === "mouse") hover(true); }}
      onPointerLeave={(event) => { if (event.pointerType === "mouse") hover(false); }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(null); }}
    >
      {links.length === 1 ? (
        <a className="sale-trigger" ref={trigger} href={links[0].url} target="_blank" rel="noopener noreferrer"
          aria-label={`View ${name} for sale on ${links[0].name}`}
          onFocus={(event) => { if (event.target.matches(":focus-visible")) setOpen("focus"); }}>
          {icon}
        </a>
      ) : (
        <button type="button" className="sale-trigger" ref={trigger}
          aria-label={links.length ? `Listings for ${name}` : `For sale, view ${name}`}
          aria-expanded={links.length ? !!open : undefined} aria-controls={open ? panelId : undefined}
          onClick={() => {
            clearTimeout(hoverTimer.current);
            if (links.length) setOpen(open === "pinned" ? null : "pinned");
            else { setOpen(null); onOpen(item.id); }
          }}>
          {icon}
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
  const update = (key, value) => onChange({ ...sale, [key]: value });
  const toggle = () => {
    if (sale) previous.current = sale;
    onChange(sale ? null : previous.current || {});
  };

  return (
    <section className="piece-sale" aria-label="Sale settings">
      <label className="sale-toggle">
        <Tag size={18} aria-hidden="true" /> For sale
        <input type="checkbox" role="switch" checked={!!sale} onChange={toggle} />
      </label>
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
    <section className="piece-sale" aria-label="For sale">
      <SaleDetails sale={sale} links={listings(sale)} />
    </section>
  );
}
