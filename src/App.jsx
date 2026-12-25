import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, CaretDown, Check, MagnifyingGlass, SpinnerGap, Tag, Trash, X } from "@phosphor-icons/react";
import { WardrobeImportFlow } from "./import-flow.jsx";
import { OwnerAccess, ownerApi, ownerRequest, useOwnerSession } from "./owner.jsx";
import { Thumbnail } from "./OptimizedImage.jsx";
import { OutfitBuilder, OutfitFlatLay, OutfitGallery, OutfitViewer, PieceLooks, outfitPieces } from "./outfits.jsx";
import { SpinViewer } from "./spin.jsx";
import { SaleEditor, SaleListing, SaleTag } from "./sale.jsx";
import { saleStatus } from "../shared/sale.mjs";
import { matchesSearch } from "./gallery-search.mjs";
import { MIN_OUTFIT_PIECES } from "../shared/outfit-slots.mjs";

const DELETED_STORAGE_KEY = "open-wardrobe-deleted-v1";

const TYPES = [
  { id: "all", label: "All" },
  { id: "upperbody", label: "Tops", singular: "Top" },
  { id: "wholebody_up", label: "Jackets", singular: "Jacket" },
  { id: "lowerbody", label: "Bottoms", singular: "Bottom" },
  { id: "accessories_up", label: "Accessories", singular: "Accessory" },
  { id: "shoes", label: "Shoes", singular: "Shoes" },
];

const TYPE_MAP = Object.fromEntries(TYPES.map((type) => [type.id, type]));

// Outfits share the rail with the piece categories, but the view lists outfits instead of pieces.
const OUTFITS_VIEW = "outfits";
const SALE_VIEW = "for-sale";
const isForSale = (item) => saleStatus(item.sale) === SALE_VIEW;

// The gallery view lives in the URL as ?type=<id>&q=<search>, so a link reproduces the same filtered set.
// Ids are "import-<uuid>" for pieces and "outfit-<uuid>" for outfits; a link carries just the uuid.
const isOutfitId = (id) => id.startsWith("outfit-");
const idFromUrl = (prefix, value) => (value ? (value.startsWith(prefix) ? value : `${prefix}${value}`) : null);
const idParam = (id) => id.replace(/^(import|outfit)-/, "");

function readViewFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const type = params.get("type");
  const outfit = idFromUrl("outfit-", params.get("outfit"));
  const galleryType = type === SALE_VIEW || Object.hasOwn(TYPE_MAP, type) ? type : "all";
  return {
    type: outfit || type === OUTFITS_VIEW ? OUTFITS_VIEW : galleryType,
    query: params.get("q") || "",
    piece: idFromUrl("import-", params.get("piece")),
    outfit,
  };
}

function writeViewToUrl({ type, query, piece, outfit }) {
  const params = new URLSearchParams(window.location.search);
  if (type === "all") params.delete("type"); else params.set("type", type);
  if (query.trim()) params.set("q", query.trim()); else params.delete("q");
  if (piece) params.set("piece", idParam(piece)); else params.delete("piece");
  if (outfit) params.set("outfit", idParam(outfit)); else params.delete("outfit");
  const search = params.toString();
  const next = `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`;
  if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) window.history.replaceState(null, "", next);
}

const TYPE_ORDER = Object.fromEntries(TYPES.slice(1).map((type, index) => [type.id, index]));

function readDeletedItems() {
  try {
    const value = JSON.parse(localStorage.getItem(DELETED_STORAGE_KEY) || "[]");
    return new Set(Array.isArray(value) ? value : []);
  } catch {
    return new Set();
  }
}

function persistDeletedItem(id) {
  const deleted = readDeletedItems();
  deleted.add(id);
  localStorage.setItem(DELETED_STORAGE_KEY, JSON.stringify([...deleted]));
}

function GalleryItem({ item, selected, onOpen }) {
  const type = TYPE_MAP[item.part]?.singular || "wardrobe item";
  const ref = useRef(null);

  // A piece opened from a shared link may sit below the fold.
  useEffect(() => { if (selected) ref.current?.scrollIntoView({ block: "nearest" }); }, [selected]);

  return (
    <div className="gallery-piece">
      <button
        ref={ref}
        className={`gallery-item${selected ? " selected" : ""}`}
        type="button"
        onClick={() => onOpen(item.id)}
        aria-label={`View ${item.name || type}`}
        aria-pressed={selected}
        data-testid={`wardrobe-item-${item.id}`}
      >
        <Thumbnail
          src={item.thumbnail || item.image}
          alt=""
          sizes="(max-width: 520px) calc(50vw - 16px), (max-width: 860px) calc(33vw - 18px), 180px"
          breakpoints={[120, 180, 240, 320, 480]}
        />
      </button>
      {item.sale && <SaleTag item={item} onOpen={onOpen} />}
    </div>
  );
}

function ItemEditor({ id, draft, setDraft }) {
  const lookupButton = useRef(null);
  const [lookup, setLookup] = useState(null);
  const query = JSON.stringify({ name: draft.name.trim(), part: draft.part });
  // An answer for an earlier name or category must not replace a newer edit.
  const { result, error } = lookup?.query === query ? lookup : {};
  const busy = lookup?.pending;

  const identify = async () => {
    setLookup({ query, pending: true });
    try {
      const result = await ownerApi(`/api/import/wardrobe/${id}/identify`, { method: "POST", body: query });
      setLookup({ query, result });
    } catch (err) {
      setLookup({ query, error: err.message });
    }
  };

  const dismiss = () => {
    setLookup(null);
    lookupButton.current?.focus();
  };
  const apply = () => {
    setDraft((current) => ({ ...current, name: result.name, productUrl: result.productUrl }));
    dismiss();
  };
  const matched = result?.name && result.productUrl;
  const hasSuggestion = matched && (result.name !== draft.name.trim() || result.productUrl !== draft.productUrl);

  return (
    <div className="item-editor">
      <div className="field">
        <div className="name-heading">
          <label htmlFor="piece-name">Name</label>
          <button type="button" className="product-lookup" ref={lookupButton} onClick={identify} disabled={busy} aria-live="polite"
            title="Search using the garment image, current name and category">
            {busy ? <SpinnerGap size={15} className="import-spinner" aria-hidden="true" /> : <MagnifyingGlass size={15} aria-hidden="true" />}
            {busy ? "Searching…" : "Find product"}
          </button>
        </div>
        <input
          id="piece-name"
          value={draft.name}
          onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
          placeholder={TYPE_MAP[draft.part]?.singular || "Wardrobe item"}
        />
        {error && <div className="lookup-error" role="alert">{error}</div>}
        {result && (
          <div className="lookup-result">
            <div role="status">
              {hasSuggestion ? (
                <>Possible match<strong>{result.name}</strong></>
              ) : matched ? "Already linked" : "No exact match found"}
            </div>
            <button className="lookup-dismiss" type="button" onClick={dismiss} aria-label="Dismiss result">
              <X size={15} aria-hidden="true" />
            </button>
            {hasSuggestion && <div className="product-actions">
              <a href={result.productUrl} target="_blank" rel="noreferrer">Check source <ArrowUpRight size={13} aria-hidden="true" /></a>
              <button type="button" className="secondary-button" onClick={apply}>Use name and link</button>
            </div>}
          </div>
        )}
      </div>

      <label className="field category-field">
        <span>Category</span>
        <select value={draft.part} onChange={(event) => setDraft((current) => ({ ...current, part: event.target.value }))}>
          {TYPES.slice(1).map((type) => <option value={type.id} key={type.id}>{type.label}</option>)}
        </select>
        <CaretDown size={15} aria-hidden="true" />
      </label>
    </div>
  );
}

function itemDraft(item) {
  return { name: item.name || "", part: item.part, productUrl: item.productUrl || null, sale: item.sale ?? null };
}

function ItemViewer({ item, outfits, itemsById, onClose, onSave, onDelete, onGenerateTurnaround, onCopyLink, onOpenPiece, onOpenOutfit, canEdit }) {
  const closeButtonRef = useRef(null);
  const shakeTimerRef = useRef(null);
  const [draft, setDraft] = useState(() => itemDraft(item));
  const [shaking, setShaking] = useState(false);
  const [closeBlocked, setCloseBlocked] = useState(false);
  const [lookId, setLookId] = useState(null);
  const type = TYPE_MAP[item.part]?.singular || "Wardrobe item";
  const outfitCount = outfits.length;
  // The piece's own spin dresses it from the wardrobe. A saved outfit it is part of can stand in for that spin.
  const looks = outfits.filter(({ outfit }) => outfit.turnaround?.frames?.length);
  const shown = looks.find(({ outfit }) => outfit.id === lookId) || null;
  const wornWith = Object.values(shown ? shown.pieces : outfitPieces(item.turnaround?.styledWith || {}, itemsById)).filter((piece) => piece.id !== item.id);

  const saleChanged = JSON.stringify(draft.sale) !== JSON.stringify(item.sale ?? null);
  const isDirty = canEdit && (saleChanged || draft.name.trim() !== (item.name || "").trim() || draft.part !== item.part || draft.productUrl !== (item.productUrl || null));

  const nudgeUnsaved = useCallback(() => {
    setCloseBlocked(true);
    setShaking(false);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => setShaking(true));
    });
    clearTimeout(shakeTimerRef.current);
    shakeTimerRef.current = setTimeout(() => setShaking(false), 420);
  }, []);

  const requestClose = useCallback(() => {
    if (isDirty) nudgeUnsaved();
    else onClose();
  }, [isDirty, nudgeUnsaved, onClose]);

  // Leaving for another piece or an outfit drops the draft the same way closing does.
  const leave = (go) => { if (isDirty) nudgeUnsaved(); else go(); };

  useEffect(() => {
    document.body.classList.add("viewer-open");
    closeButtonRef.current?.focus({ preventScroll: true });
    return () => {
      document.body.classList.remove("viewer-open");
      clearTimeout(shakeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === "Escape") requestClose();
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [requestClose]);

  useEffect(() => {
    if (!isDirty) setCloseBlocked(false);
  }, [isDirty]);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const saveEditing = async () => {
    setSaving(true);
    setSaveError("");
    try {
      const saved = await onSave({
        id: item.id, name: draft.name.trim(), part: draft.part, productUrl: draft.productUrl,
        ...(saleChanged && { sale: draft.sale }),
      });
      setDraft((current) => current === draft ? itemDraft(saved) : current);
    } catch (error) {
      setSaveError(error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="viewer-overlay" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && requestClose()}>
    <div className="viewer-entry">
    <aside className={`viewer has-spin${shaking ? " shake" : ""}`} role="dialog" aria-modal="true" aria-label="Selected wardrobe item">
      <button className="viewer-icon-close" type="button" onClick={requestClose} aria-label="Close viewer" ref={closeButtonRef}>
        <X size={24} weight="light" aria-hidden="true" />
      </button>

      <SpinViewer
        turnaround={item.turnaround}
        look={shown?.outfit.turnaround}
        label={`${draft.name || type} 360 view${shown ? `, in ${shown.outfit.name}` : ""}`}
        placeholder={shown ? <OutfitFlatLay pieces={shown.pieces} /> : <Thumbnail src={item.thumbnail || item.image} priority />}
        onGenerate={() => { setLookId(null); return onGenerateTurnaround(item.id); }}
        onCopyLink={() => onCopyLink(item.id)}
        canEdit={canEdit}
      />

      <PieceLooks
        item={item}
        looks={looks}
        shown={shown}
        wornWith={wornWith}
        onPick={setLookId}
        onOpenPiece={(id) => leave(() => onOpenPiece(id))}
        onOpenOutfit={(id) => leave(() => onOpenOutfit(id))}
      />

      <div className="viewer-details">
        <div className="item-summary">
          <Thumbnail src={item.thumbnail || item.image} alt="" sizes="80px" breakpoints={[80, 160, 240]} priority />
          {canEdit ? <ItemEditor id={item.id} draft={draft} setDraft={setDraft} /> : (
            <div>
              <h2>{item.name || type}</h2>
              <p>{TYPE_MAP[item.part]?.label || "Uncategorized"}</p>
            </div>
          )}
          {draft.productUrl && (
            <div className="product-actions">
              <a href={draft.productUrl} target="_blank" rel="noreferrer">View product <ArrowUpRight size={13} aria-hidden="true" /></a>
              {canEdit && <button type="button" className="product-unlink" onClick={() => setDraft((current) => ({ ...current, productUrl: null }))}>Remove link</button>}
            </div>
          )}
        </div>
        {canEdit
          ? <SaleEditor key={item.sale ? "listed" : "unlisted"} sale={draft.sale} onChange={(sale) => setDraft((current) => ({ ...current, sale }))} />
          : <SaleListing sale={item.sale} />}
        {canEdit && <>
          {closeBlocked && <p className="unsaved-notice" role="status">Save or cancel changes before closing.</p>}
          {saveError && <p className="unsaved-notice" role="alert">{saveError}</p>}
          {outfitCount > 0 && <p className="outfit-usage">In {outfitCount} {outfitCount === 1 ? "outfit" : "outfits"}. Deleting this piece deletes {outfitCount === 1 ? "it" : "them"} too.</p>}

          <div className="viewer-actions">
            <button className="delete-button" type="button" onClick={() => onDelete(item.id)}>
              <Trash size={15} weight="regular" aria-hidden="true" /> Delete
            </button>
            <span className="action-spacer" />
            <button className="secondary-button" type="button" onClick={onClose}>Cancel</button>
            <button className="primary-button" type="button" onClick={saveEditing} disabled={!isDirty || saving}>
              {saving ? <SpinnerGap size={15} className="import-spinner" aria-hidden="true" /> : <Check size={15} weight="bold" aria-hidden="true" />} {saving ? "Saving" : "Save"}
            </button>
          </div>
        </>}
      </div>
    </aside>
    </div>
    </div>
  );
}

// Fresh records only replace a spin that changed, so everything else keeps its identity and unsaved edits survive a poll.
function mergeTurnarounds(current, records) {
  const byId = new Map(records.map((record) => [record.id, record]));
  const next = current.map((item) => {
    const record = byId.get(item.id);
    if (!record || JSON.stringify(record.turnaround) === JSON.stringify(item.turnaround)) return item;
    return { ...item, turnaround: record.turnaround };
  });
  return next.some((item, index) => item !== current[index]) ? next : current;
}

// Polls a list while any of its spins is still being prepared.
function useTurnaroundPolling(url, records, setRecords) {
  const processing = records.some((record) => record.turnaround?.status === "processing");
  useEffect(() => {
    if (!processing) return undefined;
    const timer = setInterval(() => {
      fetch(url, { cache: "no-store" })
        .then((response) => response.ok ? response.json() : null)
        .then((fresh) => fresh && setRecords((current) => mergeTurnarounds(current, fresh)))
        .catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, [processing, url, setRecords]);
}

// Keep the initial block over the mounted grid until the first screen can paint.
// A stalled image falls back to its own placeholder without blocking the whole wardrobe.
function useGalleryReveal(waiting, activeType, query) {
  const galleryRef = useRef(null);
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    if (waiting || revealed) return;
    const visible = [...galleryRef.current.querySelectorAll(".gallery-grid img")].filter((image) => {
      const bounds = image.getBoundingClientRect();
      return bounds.top < window.innerHeight && bounds.bottom > 0;
    });
    let cancelled = false;
    const reveal = () => { if (!cancelled) setRevealed(true); };
    const timeout = setTimeout(reveal, 2500);
    // Once someone scrolls past the block, the individual placeholders take over.
    window.addEventListener("scroll", reveal, { once: true });
    Promise.allSettled(visible.map((image) => {
      image.loading = "eager";
      return image.decode();
    })).then(reveal);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
      window.removeEventListener("scroll", reveal);
    };
  }, [waiting, revealed, activeType, query]);
  return { galleryRef, loadingGallery: waiting || !revealed };
}

export function App() {
  const [items, setItems] = useState([]);
  const [outfits, setOutfits] = useState([]);
  const [initialView] = useState(readViewFromUrl);
  const session = useOwnerSession();
  const canEdit = Boolean(session?.canEdit);
  const [activeType, setActiveType] = useState(initialView.type);
  const [query, setQuery] = useState(initialView.query);
  const [selectedId, setSelectedId] = useState(initialView.piece);
  const [selectedOutfitId, setSelectedOutfitId] = useState(initialView.outfit);
  const [building, setBuilding] = useState(false);
  useEffect(() => { if (!canEdit) setBuilding(false); }, [canEdit]);
  const [loading, setLoading] = useState(true);
  const [outfitsLoading, setOutfitsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/import/wardrobe", { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error("Could not load the wardrobe.");
        return response.json();
      })
      .then((loadedItems) => {
        const deleted = readDeletedItems();
        const visibleItems = loadedItems.filter((item) => !deleted.has(item.id));
        setItems(visibleItems);
      })
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
    fetch("/api/import/outfits", { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error("Could not load the outfits.");
        return response.json();
      })
      .then(setOutfits)
      .catch((requestError) => setError(requestError.message))
      .finally(() => setOutfitsLoading(false));
  }, []);

  useTurnaroundPolling("/api/import/wardrobe", items, setItems);
  useTurnaroundPolling("/api/import/outfits", outfits, setOutfits);

  const generateTurnaround = async (id) => {
    const response = await ownerRequest(`/api/import/${isOutfitId(id) ? "outfits" : "wardrobe"}/${id}/turnaround`, { method: "POST" });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "Could not start the 360 view.");
    (isOutfitId(id) ? setOutfits : setItems)((current) => mergeTurnarounds(current, [result]));
  };

  const showingOutfits = activeType === OUTFITS_VIEW;
  const showingSale = activeType === SALE_VIEW;
  const saleCount = items.filter(isForSale).length;
  const categoryLabel = showingSale ? "For sale" : TYPE_MAP[activeType]?.label;
  // The outfits view needs both lists: an outfit shows its pieces.
  const waiting = loading || (showingOutfits && outfitsLoading);
  const { galleryRef, loadingGallery } = useGalleryReveal(waiting, activeType, query);
  const selectedItem = items.find((item) => item.id === selectedId) || null;
  const selectedOutfit = outfits.find((outfit) => outfit.id === selectedOutfitId) || null;
  const itemsById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const canBuild = canEdit && items.length >= MIN_OUTFIT_PIECES;
  const selectedItemOutfits = useMemo(() => (selectedItem
    ? outfits.filter((outfit) => Object.values(outfit.pieces).includes(selectedItem.id)).map((outfit) => ({ outfit, pieces: outfitPieces(outfit.pieces, itemsById) }))
    : []), [selectedItem, outfits, itemsById]);

  useEffect(() => { writeViewToUrl({ type: activeType, query, piece: selectedId, outfit: selectedOutfitId }); }, [activeType, query, selectedId, selectedOutfitId]);

  // Keep the shared link's server-rendered title while its selection loads.
  const titlePending = (selectedId && loading) || (!selectedItem && selectedOutfitId && outfitsLoading);
  const viewerName = selectedItem ? selectedItem.name || "Wardrobe piece"
    : selectedOutfit ? selectedOutfit.name || "Outfit" : null;
  useEffect(() => {
    if (!titlePending) document.title = viewerName ? `${viewerName} · Drip` : "Drip";
  }, [titlePending, viewerName]);

  // An outfit answers to its own name and to anything that finds one of its pieces. Newest first.
  const visibleOutfits = useMemo(() => outfits
    .map((outfit) => ({ outfit, pieces: outfitPieces(outfit.pieces, itemsById) }))
    .filter(({ outfit, pieces }) => matchesSearch(query, [outfit, ...Object.values(pieces)], TYPE_MAP))
    .sort((a, b) => b.outfit.createdAt.localeCompare(a.outfit.createdAt)), [outfits, itemsById, query]);

  const visibleItems = useMemo(() => {
    const filtered = items.filter((item) => {
      const inCategory = showingSale ? isForSale(item) : activeType === "all" || item.part === activeType;
      return inCategory && matchesSearch(query, [item], TYPE_MAP);
    });
    return [...filtered].sort((a, b) => {
      if (activeType === "all" || showingSale) {
        const typeDifference = (TYPE_ORDER[a.part] ?? 99) - (TYPE_ORDER[b.part] ?? 99);
        if (typeDifference) return typeDifference;
      }
      return a.id.localeCompare(b.id);
    });
  }, [activeType, items, query, showingSale]);

  const chooseType = (typeId) => {
    setActiveType(typeId);
    setSelectedId(null);
    setSelectedOutfitId(null);
  };

  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  const announce = useCallback((text) => {
    setToast({ text, key: Date.now() });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  }, []);

  const copyLink = useCallback(async (id) => {
    const link = `${window.location.origin}${window.location.pathname}?${isOutfitId(id) ? "outfit" : "piece"}=${idParam(id)}`;
    try {
      await navigator.clipboard.writeText(link);
      announce("Link copied");
    } catch {
      announce("Copy failed. The link is in the address bar.");
    }
  }, [announce]);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const saveItem = async ({ id, ...changes }) => {
    const response = await ownerRequest(`/api/import/wardrobe/${id}`, {
      method: "PATCH",
      body: JSON.stringify(changes),
    });
    const saved = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(saved.error || "The piece could not be saved.");
    setItems((current) => current.map((item) => item.id === saved.id ? { ...item, ...saved } : item));
    announce("Saved");
    return saved;
  };

  const deleteItem = async (id) => {
    if (id.startsWith("import-")) {
      try {
        const response = await ownerRequest(`/api/import/wardrobe/${id}`, { method: "DELETE" });
        if (!response.ok && response.status !== 404) throw new Error("Could not delete the imported item.");
        const orphaned = new Set((await response.json().catch(() => ({}))).outfits || []);
        setOutfits((current) => current.filter((outfit) => !orphaned.has(outfit.id)));
        setSelectedOutfitId((current) => orphaned.has(current) ? null : current);
      } catch (requestError) {
        setError(requestError.message);
        return;
      }
    }
    setItems((current) => current.filter((item) => item.id !== id));
    persistDeletedItem(id);
    setSelectedId(null);
    announce("Deleted");
  };

  const createOutfit = async (pieces, name) => {
    const response = await ownerRequest("/api/import/outfits", {
      method: "POST",
      body: JSON.stringify({ pieces, name }),
    });
    const outfit = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(outfit.error || "The outfit could not be started.");
    setOutfits((current) => current.some((existing) => existing.id === outfit.id) ? current : [...current, outfit]);
    setBuilding(false);
    setSelectedOutfitId(outfit.id);
  };

  const renameOutfit = async (id, name) => {
    const response = await ownerRequest(`/api/import/outfits/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ name }),
    });
    const saved = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(saved.error || "The outfit could not be renamed.");
    setOutfits((current) => current.map((outfit) => outfit.id === saved.id ? { ...outfit, name: saved.name } : outfit));
    announce("Saved");
  };

  const deleteOutfit = async (id) => {
    try {
      const response = await ownerRequest(`/api/import/outfits/${id}`, { method: "DELETE" });
      if (!response.ok && response.status !== 404) throw new Error("Could not delete the outfit.");
    } catch (requestError) {
      setError(requestError.message);
      return;
    }
    setOutfits((current) => current.filter((outfit) => outfit.id !== id));
    setSelectedOutfitId(null);
    announce("Deleted");
  };

  const addImportedItem = useCallback((newItem) => {
    setItems((current) => current.some((item) => item.id === newItem.id) ? current : [...current, newItem]);
  }, []);

  return (
    <div className={`app-shell${selectedItem || selectedOutfit || building ? " has-selection" : ""}`}>
      <main className="gallery-pane">
        <aside className="gallery-rail">
          <label className="gallery-search">
            <MagnifyingGlass size={15} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => { setQuery(event.target.value); setSelectedId(null); }}
              placeholder="Search"
              aria-label={showingOutfits ? "Search outfits by name or piece" : "Search pieces by name, color or detail"}
              autoComplete="off"
              spellCheck={false}
            />
            {query && <button type="button" onClick={() => setQuery("")} aria-label="Clear search"><X size={14} aria-hidden="true" /></button>}
          </label>
          <nav className="category-nav" aria-label="Filter wardrobe by item type">
            {TYPES.map((type) => (
              <button
                key={type.id}
                type="button"
                className={activeType === type.id ? "active" : ""}
                onClick={() => chooseType(type.id)}
                aria-pressed={activeType === type.id}
              >
                {type.label}
              </button>
            ))}
            <button
              type="button"
              className={`category-nav__sale${showingSale ? " active" : ""}`}
              onClick={() => chooseType(SALE_VIEW)}
              aria-pressed={showingSale}
            >
              <Tag size={16} aria-hidden="true" /> For sale <span>{saleCount}</span>
            </button>
            <button
              type="button"
              className={`category-nav__outfits${showingOutfits ? " active" : ""}`}
              onClick={() => chooseType(OUTFITS_VIEW)}
              aria-pressed={showingOutfits}
            >
              Outfits
            </button>
          </nav>
          <div className={canEdit ? "gallery-account is-signed-in" : "gallery-account"}>
            <OwnerAccess session={session} />
          </div>
        </aside>

        <div className="gallery-main" ref={galleryRef}>
          {error && <p className="status error">{error}</p>}
          {!error && loadingGallery && (
            <div className="gallery-skeleton" role="status" aria-label="Loading wardrobe" aria-busy="true" />
          )}
          {showingOutfits && !waiting && !(error && !outfits.length) && (
            <OutfitGallery
              outfits={visibleOutfits}
              total={outfits.length}
              query={query}
              canEdit={canEdit}
              canBuild={canBuild}
              selectedId={selectedOutfitId}
              onOpen={setSelectedOutfitId}
              onNew={() => setBuilding(true)}
              onClearSearch={() => setQuery("")}
            />
          )}
          {!showingOutfits && !error && !loading && !items.length && (
            <div className="gallery-empty">
              <p className="gallery-empty__title">Your wardrobe is empty.</p>
              {canEdit && <p className="gallery-empty__hint">Drop a photo here, paste one, or use the button in the corner to import your first piece.</p>}
            </div>
          )}
          {!showingOutfits && !!items.length && !visibleItems.length && (
            <div className="gallery-empty">
              <p className="gallery-empty__title">
                {query.trim()
                  ? <>No pieces match “{query.trim()}”{activeType !== "all" ? ` in ${categoryLabel}` : ""}.</>
                  : showingSale ? "No pieces for sale right now." : <>Nothing in {categoryLabel} yet.</>}
              </p>
              <p className="gallery-empty__hint">
                {query.trim()
                  ? "Try a brand, a color or a shorter word. Details like “hood” or “logo” work too."
                  : canEdit && showingSale ? "Open a piece and choose For sale to list it here."
                  : canEdit ? "Import one from the button in the corner, or look through everything." : "Look through all pieces."}
              </p>
              <button type="button" className="gallery-empty__action" onClick={() => { setQuery(""); setActiveType("all"); }}>
                {query.trim() && activeType === "all" ? "Clear search" : "Show everything"}
              </button>
            </div>
          )}

          {!showingOutfits && !!items.length && (
            <section className={`gallery-grid${showingSale ? " sale-grid" : ""}`} aria-label={`${categoryLabel} wardrobe items`}>
              {visibleItems.map((item) => (
                <GalleryItem
                  key={item.id}
                  item={item}
                  selected={selectedId === item.id}
                  onOpen={setSelectedId}
                />
              ))}
            </section>
          )}
        </div>
      </main>

      {toast && <div className="toast" role="status" key={toast.key}>{toast.text}</div>}
      {selectedItem && <ItemViewer key={selectedItem.id} item={selectedItem} outfits={selectedItemOutfits} itemsById={itemsById} onClose={() => setSelectedId(null)} onSave={saveItem} onDelete={deleteItem} onGenerateTurnaround={generateTurnaround} onCopyLink={copyLink} onOpenPiece={setSelectedId} onOpenOutfit={(id) => { setSelectedId(null); setSelectedOutfitId(id); }} canEdit={canEdit} />}
      {/* A piece opened from an outfit sits on top of it, so closing the piece returns to the outfit. */}
      {!selectedItem && selectedOutfit && <OutfitViewer outfit={selectedOutfit} pieces={outfitPieces(selectedOutfit.pieces, itemsById)} canEdit={canEdit} onClose={() => setSelectedOutfitId(null)} onGenerate={generateTurnaround} onCopyLink={copyLink} onRename={renameOutfit} onDelete={deleteOutfit} onOpenPiece={setSelectedId} />}
      {!selectedItem && !selectedOutfit && canEdit && building && <OutfitBuilder items={items} outfits={outfits} onCreate={createOutfit} onOpen={(id) => { setBuilding(false); setSelectedOutfitId(id); }} onClose={() => setBuilding(false)} />}
      {canEdit && <WardrobeImportFlow setup={session} onGarmentApproved={addImportedItem} />}
    </div>
  );
}
