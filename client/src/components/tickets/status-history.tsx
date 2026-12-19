import type { TicketStatusHistoryEntry } from "@/types/api";

function displayStatus(status: TicketStatusHistoryEntry["previousStatus"]) {
  return status.replaceAll("_", " ");
}

function displayTime(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export function StatusHistory({ entries }: { entries: TicketStatusHistoryEntry[] }) {
  if (entries.length === 0) {
    return <p className="muted-text">No status changes recorded.</p>;
  }

  return (
    <ol className="timeline" aria-label="Ticket status history">
      {entries.map((entry) => (
        <li className="timeline-item" key={entry.id}>
          <span className="timeline-marker timeline-marker-correction" aria-hidden="true">↗</span>
          <div className="timeline-body">
            <div className="timeline-heading">
              <strong>{entry.actor.name}</strong>
              <time dateTime={entry.createdAt}>{displayTime(entry.createdAt)}</time>
            </div>
            <p>{displayStatus(entry.previousStatus)} <span aria-label="changed to">→</span> {displayStatus(entry.newStatus)}</p>
            <small>{entry.actor.email} · {entry.source} change</small>
          </div>
        </li>
      ))}
    </ol>
  );
}
