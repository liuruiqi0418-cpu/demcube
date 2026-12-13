import type { ImportEvent, ImportEventsResponse, SubregionLoadStatus } from "../types/dem";

interface ImportEventsPanelProps {
  data: ImportEventsResponse | null;
  status: SubregionLoadStatus;
  error: string | null;
  selectedEvent: ImportEvent | null;
  onSelectEvent: (eventId: string) => void;
}

function date(value: string) {
  return new Date(value).toISOString().slice(0, 10);
}

export default function ImportEventsPanel({ data, status, error, selectedEvent, onSelectEvent }: ImportEventsPanelProps) {
  return (
    <section className="import-events-panel" aria-label="Simulated import events">
      <div className="panel-section-heading">
        <h3>Simulated import events</h3>
        <p>Import time follows the measurement end date (UTC). Each batch has its own event ID.</p>
      </div>
      {status === "loading" || status === "idle" ? <p role="status">Loading import events...</p> : null}
      {status === "error" ? <p className="status-message error" role="alert">{error}</p> : null}
      {status === "empty" ? <p>No simulated import events found.</p> : null}
      {data ? (
        <>
          <div className="import-event-totals">
            <div><strong>{data.summary.import_events}</strong><span>events</span></div>
            <div><strong>{data.summary.distinct_simulated_times}</strong><span>times</span></div>
            <div><strong>{data.summary.dataset_links}</strong><span>dataset links</span></div>
          </div>
          <label className="import-event-picker">
            <span>Import batch</span>
            <select aria-label="Import batch" value={selectedEvent?.import_event_id ?? ""}
              onChange={(event) => onSelectEvent(event.currentTarget.value)}>
              {data.events.map((event) => (
                <option key={event.import_event_id} value={event.import_event_id}>
                  {date(event.imported_at)} · {event.batch_key.replace("leeds-initial-", "")} · {event.dataset_count} datasets
                </option>
              ))}
            </select>
          </label>
          {selectedEvent ? (
            <dl className="import-event-detail">
              <div><dt>Simulated imported_at (UTC)</dt><dd>{date(selectedEvent.imported_at)}</dd></div>
              <div><dt>Batch</dt><dd>{selectedEvent.batch_key}</dd></div>
              <div><dt>Import event ID</dt><dd><code>{selectedEvent.import_event_id}</code></dd></div>
              <div><dt>Measurement interval (UTC)</dt><dd>{date(selectedEvent.acquisition_start)} → {date(selectedEvent.acquisition_end)}</dd></div>
              <div><dt>Datasets in this batch</dt><dd>{selectedEvent.dataset_count}</dd></div>
            </dl>
          ) : null}
          <small>Select a batch to show its dataset footprints on the map. Batches at the same time remain separate.</small>
        </>
      ) : null}
    </section>
  );
}
