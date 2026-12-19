import { useEffect, useRef, useState } from "react";
import { UserCircle, X } from "@phosphor-icons/react";

const changeEvent = "wardrobe-session-change";

function sessionChanged() {
  window.dispatchEvent(new Event(changeEvent));
}

export async function ownerRequest(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", "X-Wardrobe-Request": "1", ...options.headers },
  });
  if (response.status === 401 && !path.startsWith("/api/import/auth/")) sessionChanged();
  return response;
}

export async function ownerApi(path, options) {
  const response = await ownerRequest(path, options);
  const value = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(value.error || "The request failed. Try again.");
  return value;
}

export function useOwnerSession() {
  const [session, setSession] = useState(null);
  useEffect(() => {
    // Remove the retired bearer credential from returning browsers.
    try { localStorage.removeItem("wardrobe-import-secret"); } catch {}
    let controller;
    let expiration;
    const refresh = async () => {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      try {
        const config = await ownerApi("/api/import/config", { signal, cache: "no-store" });
        if (signal.aborted) return;
        setSession(config);
        clearTimeout(expiration);
        if (config.canEdit) expiration = setTimeout(reset, Math.max(1000, config.expiresInMs));
      } catch {
        if (!signal.aborted) setSession({ error: true });
      }
    };
    const reset = () => {
      setSession(null);
      refresh();
    };
    const channel = "BroadcastChannel" in window ? new BroadcastChannel(changeEvent) : null;
    if (channel) channel.onmessage = reset;
    const sync = () => {
      channel?.postMessage("refresh");
      reset();
    };
    window.addEventListener(changeEvent, sync);
    window.addEventListener("pageshow", refresh);
    refresh();
    return () => {
      controller.abort();
      clearTimeout(expiration);
      channel?.close();
      window.removeEventListener(changeEvent, sync);
      window.removeEventListener("pageshow", refresh);
    };
  }, []);
  return session;
}

let googleScript;
function loadGoogle() {
  if (!googleScript) {
    googleScript = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.referrerPolicy = "strict-origin-when-cross-origin";
      script.onerror = () => {
        googleScript = null;
        script.remove();
        reject(new Error("Could not load Google sign-in. Check your connection and try again."));
      };
      script.onload = () => {
        const id = window.google?.accounts?.id;
        if (id) resolve(id);
        else script.onerror();
      };
      document.head.append(script);
    });
  }
  return googleScript;
}

// Google fires "load" at 0×0, then briefly stacks the frame below its placeholder.
// Show the dialog once the frame occupies the row by itself.
function waitForGoogleButton(host) {
  const frame = host.querySelector("iframe");
  if (!frame) return;
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timeout);
      observer.disconnect();
      resolve();
    };
    const observer = new ResizeObserver(() => {
      if (frame.offsetWidth && frame.offsetHeight && host.offsetHeight <= frame.offsetHeight) finish();
    });
    // Still allow Google's fallback button if the frame is blocked.
    const timeout = setTimeout(finish, 2000);
    observer.observe(frame);
    observer.observe(host);
  });
}

export function OwnerAccess({ session }) {
  const dialog = useRef(null);
  const button = useRef(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const signOut = async () => {
    setBusy(true);
    setError("");
    try {
      await ownerApi("/api/import/auth/logout", { method: "POST" });
      sessionChanged();
      window.google?.accounts?.id?.disableAutoSelect?.();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const signIn = async ({ credential }) => {
    if (!dialog.current?.open) return;
    setBusy(true);
    try {
      await ownerApi("/api/import/auth/login", { method: "POST", body: JSON.stringify({ credential }) });
      dialog.current?.close();
      sessionChanged();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const open = async () => {
    const modal = dialog.current;
    if (!session.googleClientId) {
      modal.showModal();
      return;
    }
    const retrying = modal.open;
    setError("");
    setBusy(true);
    button.current.replaceChildren();
    try {
      const [google, { nonce }] = await Promise.all([
        loadGoogle(), ownerApi("/api/import/auth/challenge", { method: "POST" }),
      ]);
      if (dialog.current !== modal || (retrying && !modal.open)) return;
      google.initialize({ client_id: session.googleClientId, nonce, callback: signIn });
      const host = button.current;
      google.renderButton(host, {
        theme: "outline", size: "large", shape: "pill", logo_alignment: "center", width: host.clientWidth,
      });
      await waitForGoogleButton(host);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
    // Show the finished button or error once. Never reopen a dismissed retry.
    if (!retrying && dialog.current === modal) modal.showModal();
  };

  if (session?.error) return <button className="owner-action" onClick={sessionChanged}>Retry sign-in</button>;
  if (session?.canEdit) return (
    <>
      <button className="owner-action" onClick={signOut} disabled={busy}>Sign out</button>
      {error && <p role="alert">{error}</p>}
    </>
  );
  if (!session) return null;
  const setup = !session.googleClientId;
  if (setup && (!import.meta.env.DEV || !["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname))) return null;
  const title = setup ? "Set up sign-in" : "Sign in";
  return (
    <>
      <button className="owner-action" onClick={open} disabled={busy} aria-busy={busy} aria-label={title} aria-haspopup="dialog">
        {setup ? title : <UserCircle size={17} aria-hidden="true" />}
      </button>
      <dialog className="owner-dialog" ref={dialog} aria-labelledby="owner-heading" aria-busy={busy}>
        <button className="import-icon-button" aria-label="Close sign-in" onClick={() => dialog.current.close()}><X size={18} /></button>
        <h2 id="owner-heading">{title}</h2>
        {setup ? (
          <>
            <p>Create a Web application client in <a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noreferrer">Google Auth Platform</a>. Add <code>{window.location.origin}</code> to its authorized JavaScript origins.</p>
            <p>Set <code>GOOGLE_CLIENT_ID</code> and <code>WARDROBE_OWNER_EMAIL</code> in <code>.env</code>, then restart the app.</p>
          </>
        ) : (
          <>
            <p>Sign in to import clothes, edit pieces and generate outfits.</p>
            <div className="owner-sign-in" hidden={!!error}>
              <div ref={button} className="owner-google-button" inert={busy} />
            </div>
            {error && <><p role="alert">{error}</p><button className="import-button" onClick={open}>Try again</button></>}
          </>
        )}
      </dialog>
    </>
  );
}
