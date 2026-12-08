import { useState } from "react";
import { Icon } from "../components/Icon";
import { goToRef } from "../lib/nav";
import { PLANS, planRefs, type Plan } from "../lib/plans";
import { formatRef } from "../lib/ref";
import { planProgress, useStore } from "../lib/store";

export function Plans() {
  const progress = useStore(planProgress);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = PLANS.find((p) => p.id === openId);
  if (open) return <PlanView plan={open} onBack={() => setOpenId(null)} />;
  const active = PLANS.filter((p) => progress[p.id] && progress[p.id].done.length < p.days.length);
  return (
    <div className="screen">
      <header className="topbar">
        <span className="screen-title">Plans</span>
      </header>
      <div className="page">
        {active.map((p) => {
          const next = p.days.findIndex((_, i) => !progress[p.id].done.includes(i));
          return (
            <div key={p.id} className="continue-card">
              <div className="muted small">Pick up where you left off</div>
              <strong>{p.title}</strong>
              <div className="continue-row">
                <span>
                  Day {next + 1}: {p.days[next].title}
                </span>
                <button className="btn btn-primary btn-sm" onClick={() => goToRef(planRefs(p.days[next])[0])}>
                  Read
                </button>
              </div>
              <Bar value={progress[p.id].done.length} max={p.days.length} />
            </div>
          );
        })}
        <div className="section-label">Reading plans</div>
        <div className="cards">
          {PLANS.map((p) => (
            <button key={p.id} className="plan-card" onClick={() => setOpenId(p.id)}>
              <span className="plan-days">
                <strong>{p.days.length}</strong>
                <span>days</span>
              </span>
              <span className="card-row-main">
                <strong>{p.title}</strong>
                <span className="muted small">{p.blurb}</span>
                {progress[p.id] && <Bar value={progress[p.id].done.length} max={p.days.length} />}
              </span>
              <Icon name="chevronRight" />
            </button>
          ))}
        </div>
        <p className="fine center">No streaks here. Missed a day? Just pick up where you left off.</p>
      </div>
    </div>
  );
}

function Bar({ value, max }: { value: number; max: number }) {
  return (
    <span className="bar" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max} aria-label={`${value} of ${max} days read`}>
      <span style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }} />
    </span>
  );
}

function PlanView({ plan, onBack }: { plan: Plan; onBack: () => void }) {
  const progress = useStore(planProgress)[plan.id];
  const done = progress?.done ?? [];
  const toggle = (i: number) =>
    planProgress.set((p) => {
      const cur = p[plan.id] ?? { started: Date.now(), done: [] };
      const d = cur.done.includes(i) ? cur.done.filter((x) => x !== i) : [...cur.done, i];
      return { ...p, [plan.id]: { ...cur, done: d } };
    });
  return (
    <div className="screen">
      <header className="topbar">
        <button className="back-title" onClick={onBack}>
          <Icon name="back" size={20} /> Plans
        </button>
      </header>
      <div className="page">
        <h1 className="doc-title">{plan.title}</h1>
        <p className="muted">{plan.blurb}</p>
        <Bar value={done.length} max={plan.days.length} />
        <p className="muted small">
          {done.length} of {plan.days.length} days read
        </p>
        <div className="day-list">
          {plan.days.map((d, i) => {
            const refs = planRefs(d);
            const isDone = done.includes(i);
            return (
              <div key={i} className={"day-row" + (isDone ? " done" : "")}>
                <button className="check" onClick={() => toggle(i)} aria-label={isDone ? `Mark day ${i + 1} unread` : `Mark day ${i + 1} read`} aria-pressed={isDone}>
                  {isDone && <Icon name="check" size={16} stroke={2.6} />}
                </button>
                <button
                  className="day-main"
                  onClick={() => {
                    if (!progress) planProgress.set((p) => ({ ...p, [plan.id]: { started: Date.now(), done: [] } }));
                    goToRef(refs[0]);
                  }}
                >
                  <span className="muted small">Day {i + 1}</span>
                  <strong>{d.title}</strong>
                  <span className="muted small">{refs.map((r) => formatRef(r)).join(", ")}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
