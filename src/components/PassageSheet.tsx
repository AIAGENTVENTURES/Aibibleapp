import { useEffect, useState } from "react";
import { getPassage, type Passage } from "../lib/bible";
import { goToRef, nav, showPassage } from "../lib/nav";
import { formatRef } from "../lib/ref";
import { settings, useStore } from "../lib/store";
import { Sheet } from "./Sheet";

export function PassageSheet() {
  const { passage } = useStore(nav);
  const { translation } = useStore(settings);
  const [p, setP] = useState<Passage | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    setP(null);
    setErr("");
    if (passage) getPassage(translation, passage).then((x) => setP(x ?? null), (e) => setErr(String(e.message ?? e)));
  }, [passage, translation]);
  if (!passage) return null;
  return (
    <Sheet open onClose={() => showPassage(undefined)} title={`${formatRef(passage)} · ${translation}`}>
      <div className="passage-text reading">
        {err && <p className="muted">{err}</p>}
        {!p && !err && <p className="muted">Loading…</p>}
        {p?.verses.map((v) => (
          <span key={v.n} className="verse">
            <sup className="vnum">{v.n}</sup>
            {v.text || <span className="muted">This verse is not in the earliest manuscripts this translation follows.</span>}{" "}
          </span>
        ))}
      </div>
      <button className="btn btn-primary btn-block" onClick={() => goToRef(passage)}>
        Open in reader
      </button>
    </Sheet>
  );
}
