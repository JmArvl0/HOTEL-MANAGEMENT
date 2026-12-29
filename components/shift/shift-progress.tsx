/** Today's completed work and the same open queue shown on this shift. */
export function ShiftProgress({ done, open, held, available }: {
  done: number; open: number; held: number; available: number;
}) {
  const counts = [
    { label: "Completed", count: done, color: "var(--k-green)" },
    { label: "On your list", count: open, color: "var(--k-blue)" },
    { label: "On hold", count: held, color: "var(--k-amber)" },
    { label: "Unassigned", count: available, color: "var(--k-muted)" },
  ];
  const total = counts.reduce((sum, item) => sum + item.count, 0);
  return <section className="shift-progress shift-panel" aria-label="Shift progress">
    <h2>Shift progress</h2>
    <div className="shift-progress-body">
      <div className="shift-ring" aria-hidden>
        <svg viewBox="0 0 120 120" fill="none" strokeWidth="11">
          <circle cx="60" cy="60" r="52" stroke="var(--k-line)" />
          {total > 0 && counts.map(({ label, count, color }, index) => {
            const offset = counts.slice(0, index).reduce((sum, item) => sum + item.count, 0);
            return count > 0 && <circle key={label} cx="60" cy="60" r="52" transform="rotate(-90 60 60)" pathLength={total}
              stroke={color} strokeDasharray={`${count} ${total}`} strokeDashoffset={-offset} />;
          })}
          <circle cx="60" cy="60" r="52" stroke="var(--k-paper)" strokeWidth="13" pathLength="120" strokeDasharray="1 1.5" />
        </svg>
        <span><b>{done}</b>Done</span>
      </div>
      <dl>{counts.map(({ label, count, color }) => <div key={label}>
        <dt><i aria-hidden style={{ background: color }} />{label}</dt><dd>{count}</dd>
      </div>)}</dl>
    </div>
  </section>;
}
