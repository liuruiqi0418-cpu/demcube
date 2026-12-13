import type { TimelineEvent } from "../types/dem";

interface MapTimeSliderProps {
  events: TimelineEvent[];
  selectedEventIndex: number | null;
  onSelectedEventIndexChange: (eventIndex: number | null) => void;
  tileCount: number;
  status: "idle" | "loading" | "success" | "empty" | "error";
  error: string | null;
}

function formatTimelineLabel(label: string) {
  const dates = [...label.matchAll(/(19|20)\d{6}/g)].map((match) => match[0]);

  if (dates.length >= 2 && dates[0] !== dates[1]) {
    return `${dates[0].slice(0, 4)}-${dates[1].slice(4, 6)}-${dates[1].slice(
      6,
      8
    )}`;
  }

  if (dates.length >= 1) {
    return `${dates[0].slice(0, 4)}-${dates[0].slice(4, 6)}-${dates[0].slice(
      6,
      8
    )}`;
  }

  return label.replace(/^EV_/, "");
}

export default function MapTimeSlider({
  events,
  selectedEventIndex,
  onSelectedEventIndexChange,
  tileCount,
  status,
  error,
}: MapTimeSliderProps) {
  if (events.length < 2) {
    return null;
  }

  const effectiveIndex = selectedEventIndex ?? events.length - 1;
  const activeEvent = events[effectiveIndex] ?? events.at(-1);
  const labelFor = (event: TimelineEvent) => event.importedAt
    ? `${event.importedAt.slice(0, 10)} · ${event.batchKey?.replace("leeds-initial-", "") ?? event.id}`
    : formatTimelineLabel(event.label);

  return (
    <section className="map-time-slider" aria-label={activeEvent?.importedAt ? "Simulated import event slider" : "Event time slider"}>
      <div className="map-time-slider-heading">
        <span>{activeEvent?.importedAt ? "Simulated import event (UTC)" : "Raw tile event"}</span>
        <strong title={activeEvent?.label}>
          {activeEvent ? labelFor(activeEvent) : "Latest"}
        </strong>
      </div>
      <input
        aria-label={activeEvent?.importedAt ? "Import event" : "Coverage event"}
        type="range"
        min={0}
        max={events.length - 1}
        value={effectiveIndex}
        step={1}
        onChange={(event) =>
          onSelectedEventIndexChange(Number(event.currentTarget.value))
        }
      />
      <div className="map-time-slider-footer">
        <small title={events[0]?.label}>{events[0].importedAt?.slice(0, 10) ?? formatTimelineLabel(events[0].label)}</small>
        <button type="button" onClick={() => onSelectedEventIndexChange(null)}>
          Latest
        </button>
        <small title={events.at(-1)?.label}>
          {events.at(-1)?.importedAt?.slice(0, 10) ?? formatTimelineLabel(events.at(-1)?.label ?? "")}
        </small>
      </div>
      <p className={`map-time-slider-status${status === "error" ? " error" : ""}`}>
        {status === "loading"
          ? "Loading raw tile footprints..."
          : status === "error"
            ? error ?? "Tile event request failed."
            : `${tileCount.toLocaleString()} raw tile footprint${
                tileCount === 1 ? "" : "s"
              } for this event`}
      </p>
    </section>
  );
}
