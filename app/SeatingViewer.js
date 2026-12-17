"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const MAX_ZOOM = 6; // how far you can zoom in, relative to "fit the whole picture"

// A button that opens the seating-arrangement picture full screen.
//   Mouse : scroll wheel = zoom (towards the cursor) · drag = move · double-click = zoom in / back
//   Phone : pinch = zoom · drag = move · double-tap = zoom in / back
//   Keys  : + / - = zoom · 0 = fit · Esc = close
//   src   = the image inside the /public folder, e.g. "/seating-plan.png"
export default function SeatingViewer({ src = "/seating-plan.png", label = "VIEW SEATING ARRANGEMENT", alt = "Seating arrangement" }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 }); // picture position (x, y) and scale (k)
  const [ready, setReady] = useState(false);
  const [dragging, setDragging] = useState(false);

  const stage = useRef(null);
  const img = useRef(null);
  const fit = useRef(1); // scale at which the whole picture fits on screen
  const viewRef = useRef(view);
  const pointers = useRef(new Map()); // active fingers / mouse button
  const gesture = useRef(null);
  const lastTap = useRef({ t: 0, x: 0, y: 0 });

  // keep the picture on screen: centred when smaller than the screen, never dragged away when bigger
  const apply = useCallback((v) => {
    const el = stage.current, im = img.current;
    if (!el || !im || !im.naturalWidth) return;
    const W = el.clientWidth, H = el.clientHeight;
    const k = Math.min(Math.max(v.k, fit.current), fit.current * MAX_ZOOM);
    const iw = im.naturalWidth * k, ih = im.naturalHeight * k;
    const x = iw <= W ? (W - iw) / 2 : Math.min(0, Math.max(W - iw, v.x));
    const y = ih <= H ? (H - ih) / 2 : Math.min(0, Math.max(H - ih, v.y));
    const next = { x, y, k };
    viewRef.current = next;
    setView(next);
  }, []);

  const resetView = useCallback(() => {
    const el = stage.current, im = img.current;
    if (!el || !im || !im.naturalWidth) return;
    fit.current = Math.min((el.clientWidth - 24) / im.naturalWidth, (el.clientHeight - 96) / im.naturalHeight);
    apply({ x: 0, y: 0, k: fit.current });
    setReady(true);
  }, [apply]);

  // zoom by `factor`, keeping the point (cx, cy) of the screen where it is
  const zoomAt = useCallback((factor, cx, cy) => {
    const v = viewRef.current;
    const k = Math.min(Math.max(v.k * factor, fit.current), fit.current * MAX_ZOOM);
    const r = k / v.k;
    apply({ k, x: cx - (cx - v.x) * r, y: cy - (cy - v.y) * r });
  }, [apply]);

  const zoomCenter = (factor) => {
    const el = stage.current;
    if (el) zoomAt(factor, el.clientWidth / 2, el.clientHeight / 2);
  };

  // opening: lock page scroll, keyboard shortcuts, mouse wheel, window resize
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const el = stage.current;

    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
      else if (e.key === "+" || e.key === "=") zoomCenter(1.4);
      else if (e.key === "-" || e.key === "_") zoomCenter(1 / 1.4);
      else if (e.key === "0") resetView();
    };
    // wheel must be a non-passive native listener so we can stop the browser from zooming/scrolling the page
    const onWheel = (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      zoomAt(Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0018)), e.clientX - r.left, e.clientY - r.top);
    };
    const onResize = () => resetView();

    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    el.addEventListener("wheel", onWheel, { passive: false });
    // the image may already be cached (then onLoad has fired before we got here)
    const raf = requestAnimationFrame(() => { if (img.current && img.current.complete) resetView(); });
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      el.removeEventListener("wheel", onWheel);
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const pos = (e) => { const r = stage.current.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  const startPan = (p) => { gesture.current = { type: "pan", sx: p.x, sy: p.y, vx: viewRef.current.x, vy: viewRef.current.y }; };

  const onPointerDown = (e) => {
    try { stage.current.setPointerCapture(e.pointerId); } catch {}
    const p = pos(e);
    pointers.current.set(e.pointerId, { ...p, sx: p.x, sy: p.y, t: Date.now() });
    setDragging(true);
    if (pointers.current.size === 1) {
      startPan(p);
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const v = viewRef.current;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      gesture.current = {
        type: "pinch", dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, k0: v.k,
        px: (mid.x - v.x) / v.k, py: (mid.y - v.y) / v.k, // the picture point under the fingers
      };
    }
  };

  const onPointerMove = (e) => {
    if (!pointers.current.has(e.pointerId)) return;
    const p = pos(e);
    pointers.current.set(e.pointerId, { ...pointers.current.get(e.pointerId), ...p });
    const g = gesture.current;
    if (!g) return;
    if (g.type === "pan" && pointers.current.size === 1) {
      apply({ k: viewRef.current.k, x: g.vx + (p.x - g.sx), y: g.vy + (p.y - g.sy) });
    } else if (g.type === "pinch" && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const k = Math.min(Math.max(g.k0 * (Math.hypot(a.x - b.x, a.y - b.y) / g.dist), fit.current), fit.current * MAX_ZOOM);
      apply({ k, x: mid.x - g.px * k, y: mid.y - g.py * k });
    }
  };

  const onPointerUp = (e) => {
    const rec = pointers.current.get(e.pointerId);
    pointers.current.delete(e.pointerId);
    // a quick tap that barely moved? two of them in a row = double-tap / double-click
    if (rec && gesture.current && gesture.current.type === "pan" && Date.now() - rec.t < 300 && Math.hypot(rec.x - rec.sx, rec.y - rec.sy) < 8) {
      const now = Date.now(), lt = lastTap.current;
      if (now - lt.t < 320 && Math.hypot(rec.x - lt.x, rec.y - lt.y) < 30) {
        const v = viewRef.current;
        if (v.k > fit.current * 1.05) resetView(); else zoomAt(2.5, rec.x, rec.y);
        lastTap.current = { t: 0, x: 0, y: 0 };
      } else {
        lastTap.current = { t: now, x: rec.x, y: rec.y };
      }
    }
    if (pointers.current.size === 1) startPan([...pointers.current.values()][0]); // one finger left after a pinch
    if (pointers.current.size === 0) { gesture.current = null; setDragging(false); }
  };

  return (
    <>
      <button type="button" className="view-plan-btn" onClick={() => { setReady(false); setOpen(true); }}>{label}</button>

      {/* rendered straight into <body> so the card around it can't clip or shrink it */}
      {open && createPortal(
        <div className="sv-overlay" role="dialog" aria-modal="true" aria-label={alt}>
          <div className="sv-bar">
            <button type="button" className="sv-btn" onClick={() => setOpen(false)}>✕ CLOSE</button>
          </div>
          <div
            className={"sv-stage" + (dragging ? " drag" : "")}
            ref={stage}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            <img
              ref={img}
              className={"sv-img" + (ready ? " ready" : "")}
              src={src}
              alt={alt}
              draggable="false"
              onLoad={resetView}
              style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}
            />
          </div>
        </div>,
        document.body
      )}
    </>
  );
}