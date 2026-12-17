"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

// A button that opens the seating-arrangement picture full screen (with zoom).
//   src = the image inside the /public folder, e.g. "/seating-plan.png"
export default function SeatingViewer({ src = "/seating-plan.png", label = "VIEW SEATING ARRANGEMENT", alt = "Seating arrangement" }) {
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState(false);

  // while open: lock page scroll and close with the Esc key
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, [open]);

  return (
    <>
      <button type="button" className="view-plan-btn" onClick={() => { setZoom(false); setOpen(true); }}>{label}</button>

      {/* rendered straight into <body> so the card around it can't clip or shrink it */}
      {open && createPortal(
        <div className="sv-overlay" role="dialog" aria-modal="true" aria-label={alt}>
          <div className="sv-bar">
            <button type="button" className="sv-btn" onClick={() => setZoom((z) => !z)}>{zoom ? "− FIT" : "+ ZOOM"}</button>
            <button type="button" className="sv-btn" onClick={() => setOpen(false)}>✕ CLOSE</button>
          </div>
          <div className="sv-scroll">
            <img className={"sv-img" + (zoom ? " zoom" : "")} src={src} alt={alt} draggable="false" />
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
