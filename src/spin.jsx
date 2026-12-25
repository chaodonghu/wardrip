import { useRef, useState } from "react";

const TURNAROUND_VIEWS = ["Front", "Front left", "Left", "Back left", "Back", "Back right", "Right", "Front right"];
const TURNAROUND_ACTIONS = { ready: "Regenerate", failed: "Try again" };

function SpinPreview({ children, busy, title, detail }) {
  return (
    <div className="spin-preview">
      <div className="spin-preview__image">{children}</div>
      {busy && (
        <svg className="spin-preview__orbit" viewBox="0 0 180 24" fill="none" aria-hidden="true">
          <ellipse cx="90" cy="12" rx="88" ry="10" stroke="var(--line)" />
          <ellipse cx="90" cy="12" rx="88" ry="10" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" pathLength="100" strokeDasharray="16 84" />
        </svg>
      )}
      <div className="spin-preview__status" role="status">
        <strong>{title}</strong>
        {detail}
      </div>
    </div>
  );
}

function TurnaroundStrip({ frames, label, placeholder }) {
  const [selected, setSelected] = useState(0);
  const [downloads, setDownloads] = useState(() => frames.map(() => ({ attempt: 0, status: "loading" })));
  const dragRef = useRef(null);
  // Only step through complete images, even if the user starts dragging during download.
  const angles = downloads.flatMap(({ status }, i) => status === "ready" ? [i] : []);
  const count = angles.length;
  const index = Math.max(0, angles.indexOf(selected));
  const pending = downloads.some(({ status }) => status === "loading");
  const settle = (i, status) => setDownloads((current) => current.map((download, id) => id === i ? { ...download, status } : download));
  const retry = () => setDownloads((current) => current.map((download) => (
    download.status === "failed" ? { attempt: download.attempt + 1, status: "loading" } : download
  )));
  const step = (value, views) => setSelected(views[((value % views.length) + views.length) % views.length]);

  const startDrag = (event) => {
    if (event.button !== 0 || count < 2) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { x: event.clientX, index, angles, segment: event.currentTarget.clientWidth / count };
  };

  const drag = (event) => {
    const start = dragRef.current;
    if (!start) return;
    step(start.index + Math.round((start.x - event.clientX) / start.segment), start.angles);
  };

  const endDrag = () => { dragRef.current = null; };

  const onKeyDown = (event) => {
    const delta = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!delta) return;
    event.preventDefault();
    step(index + delta, angles);
  };

  const retryButton = <button className="turnaround-action" type="button" onClick={retry}>Retry download</button>;

  return (
    <>
      <div className="turnaround-strip" inert={!count}>
        <div
          className="turnaround-stage"
          role="slider"
          tabIndex={0}
          aria-label={label}
          aria-valuemin={1}
          aria-valuemax={count || 1}
          aria-valuenow={index + 1}
          aria-valuetext={TURNAROUND_VIEWS[angles[index]]}
          onPointerDown={startDrag}
          onPointerMove={drag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={onKeyDown}
        >
          {frames.map((frame, i) => (
            <img
              key={`${frame}-${downloads[i].attempt}`}
              className={i === angles[index] ? "active" : ""}
              src={frame}
              alt=""
              draggable={false}
              fetchPriority={i === 0 ? "high" : "low"}
              onLoad={(event) => event.currentTarget.decode().then(() => settle(i, "ready"), () => settle(i, "failed"))}
              onError={() => settle(i, "failed")}
            />
          ))}
        </div>
        {count > 0 && (
          <div className="turnaround-progress">
            {count < frames.length ? (
              <span role="status">{count} of {frames.length} angles {pending ? "loaded" : "available"} {!pending && retryButton}</span>
            ) : (
              <div className="turnaround-dots" aria-hidden="true">
                {frames.map((frame, i) => <span key={frame} className={i === angles[index] ? "active" : ""} />)}
              </div>
            )}
          </div>
        )}
      </div>
      {!count && (
        <SpinPreview
          busy={pending}
          title={pending ? "Loading 360° view" : "Couldn’t load the 360° view"}
          detail={pending ? "Drag left or right to rotate once it loads." : retryButton}
        >
          {placeholder}
        </SpinPreview>
      )}
    </>
  );
}

// A saved outfit can be shown here while generation and sharing still act on the original piece.
export function SpinViewer({ turnaround, look, label, placeholder, onGenerate, onCopyLink, canEdit }) {
  const [pending, setPending] = useState(false);
  const [requestError, setRequestError] = useState("");
  const status = turnaround?.status;
  const displayed = look || turnaround;
  const creating = (!look && pending) || displayed?.status === "processing";
  const frames = displayed?.frames;

  const generate = async () => {
    setPending(true);
    setRequestError("");
    try {
      await onGenerate();
    } catch (error) {
      setRequestError(error.message);
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <div className="spin-hero">
        {!creating && frames?.length ? (
          <TurnaroundStrip key={frames.join("|")} frames={frames} label={label} placeholder={placeholder} />
        ) : (
          <SpinPreview
            busy={creating}
            title={creating ? "Creating your 360° view" : status === "failed" ? "360° view unavailable" : "No 360° view yet"}
            detail={creating && "Rendering eight angles. You can keep browsing."}
          >
            {placeholder}
          </SpinPreview>
        )}
      </div>
      <section className="turnaround" aria-label="360 view controls">
        {!pending && !requestError && status === "failed" && <p className="turnaround-error" role="alert">{turnaround.error}</p>}
        <div className="turnaround-actions">
          {canEdit && status !== "processing" && turnaround?.errorCode !== "moderation_blocked" && (
            <button className="turnaround-action" type="button" onClick={generate} disabled={pending}>
              {pending ? "Starting…" : TURNAROUND_ACTIONS[status] || "Generate 360 view"}
            </button>
          )}
          <button className="turnaround-action" type="button" onClick={onCopyLink}>Copy link</button>
        </div>
        {requestError && <p className="turnaround-error" role="alert">{requestError}</p>}
      </section>
    </>
  );
}
