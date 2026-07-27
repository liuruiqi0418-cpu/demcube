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

  return (
    <section className="map-time-slider" aria-label="Event time slider">
      <div className="map-time-slider-heading">
        <span>Raw tile event</span>
        <strong title={activeEvent?.label}>
          {activeEvent ? formatTimelineLabel(activeEvent.label) : "Latest"}
        </strong>
      </div>
      <input
        aria-label="Coverage event"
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
        <small title={events[0]?.label}>{formatTimelineLabel(events[0].label)}</small>
        <button type="button" onClick={() => onSelectedEventIndexChange(null)}>
          Latest
        </button>
        <small title={events.at(-1)?.label}>
          {formatTimelineLabel(events.at(-1)?.label ?? "")}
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
