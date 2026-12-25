"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subMonths,
  subWeeks,
} from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button, ErrorState, PageHeader, Panel } from "@/components/common";
import { CalendarSkeleton } from "@/components/loading/Skeletons";
import { apiGet } from "@/lib/api/client";
import { useAppStore } from "@/store/useAppStore";
import type {
  CalendarEvent,
  CalendarEventType,
  CalendarEventUrgency,
} from "@/types/domain";

type ViewMode = "month" | "week" | "agenda";
type QuickFilter = "all" | "today" | "week" | "overdue";

const eventTypes: CalendarEventType[] = [
  "Tender Deadline",
  "Tender Opening",
  "Payment",
  "Agreement",
  "Work Order",
  "Work Completion",
  "Supervisor Update",
];

const eventTypeLabels: Record<string, string> = {
  "Supervisor Update": "Daily Site Report",
};

export function DeadlineCalendarView() {
  const dataVersion = useAppStore((s) => s.dataVersion);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const [view, setView] = useState<ViewMode>("month");
  const [current, setCurrent] = useState<Date>(() => new Date());
  const [quick, setQuick] = useState<QuickFilter>("all");
  const [eventType, setEventType] = useState("all");
  const [urgency, setUrgency] = useState("all");
  const [department, setDepartment] = useState("all");
  const [site, setSite] = useState("all");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void apiGet<{ events: CalendarEvent[] }>("/api/calendar")
      .then((res) => {
        if (!cancelled) {
          setEvents(res.events ?? []);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load calendar events.");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [dataVersion, refreshTick]);

  const departments = useMemo(
    () => [...new Set(events.map((item) => item.department).filter(Boolean))],
    [events],
  );
  const sitesList = useMemo(
    () => [...new Set(events.map((item) => item.siteName).filter(Boolean))],
    [events],
  );

  const filtered = useMemo(() => {
    const now = new Date();
    const weekStart = startOfWeek(now, { weekStartsOn: 1 });
    const weekEnd = endOfWeek(now, { weekStartsOn: 1 });
    return events.filter((event) => {
      if (eventType !== "all" && event.type !== eventType) return false;
      if (urgency !== "all" && event.urgency !== urgency) return false;
      if (department !== "all" && event.department !== department) return false;
      if (site !== "all" && event.siteName !== site) return false;
      if (quick === "overdue") return event.urgency === "overdue";
      if (quick === "today") return isSameDay(new Date(`${event.date}T12:00:00`), now);
      if (quick === "week") {
        const eventDate = new Date(`${event.date}T12:00:00`);
        return eventDate >= weekStart && eventDate <= weekEnd;
      }
      return true;
    });
  }, [events, eventType, urgency, department, site, quick]);

  // Pre-group events by ISO yyyy-MM-dd for O(1) day cell lookup instead of scanning all events 35–42x
  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (let i = 0; i < filtered.length; i += 1) {
      const ev = filtered[i];
      const key = ev.date.slice(0, 10);
      const bucket = map.get(key);
      if (bucket) bucket.push(ev);
      else map.set(key, [ev]);
    }
    return map;
  }, [filtered]);

  const move = (direction: number) => {
    if (view === "week") {
      setCurrent((value) =>
        direction > 0 ? addWeeks(value, 1) : subWeeks(value, 1),
      );
    } else {
      setCurrent((value) =>
        direction > 0 ? addMonths(value, 1) : subMonths(value, 1),
      );
    }
  };

  const title =
    view === "week"
      ? `${format(startOfWeek(current, { weekStartsOn: 1 }), "dd MMM")} - ${format(endOfWeek(current, { weekStartsOn: 1 }), "dd MMM yyyy")}`
      : format(current, "MMMM yyyy");

  return (
    <>
      <PageHeader
        title="Deadline Calendar"
        description="All tender, payment, agreement, work, and site deadlines in one place."
      />

      <div className="calendar-toolbar">
        <div className="calendar-nav">
          <Button onClick={() => move(-1)} aria-label="Previous period">
            <ChevronLeft size={20} />
          </Button>
          <Button onClick={() => setCurrent(new Date())}>Today</Button>
          <Button onClick={() => move(1)} aria-label="Next period">
            <ChevronRight size={20} />
          </Button>
          <strong>{title}</strong>
        </div>
        <div className="tab-list calendar-view-tabs" aria-label="Calendar view">
          {(["month", "week", "agenda"] as ViewMode[]).map((item) => (
            <button
              key={item}
              type="button"
              className={`tab ${view === item ? "active" : ""}`}
              aria-pressed={view === item}
              onClick={() => setView(item)}
            >
              {item[0].toUpperCase() + item.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <div className="calendar-filters">
        <select
          className="select"
          aria-label="Filter by date"
          value={quick}
          onChange={(event) => setQuick(event.target.value as QuickFilter)}
        >
          <option value="all">All dates</option>
          <option value="today">Today</option>
          <option value="week">This week</option>
          <option value="overdue">Overdue</option>
        </select>
        <select
          className="select"
          aria-label="Filter by event type"
          value={eventType}
          onChange={(event) => setEventType(event.target.value)}
        >
          <option value="all">All event types</option>
          {eventTypes.map((item) => (
            <option key={item} value={item}>
              {eventTypeLabels[item] ?? item}
            </option>
          ))}
        </select>
        <select
          className="select"
          aria-label="Filter by urgency"
          value={urgency}
          onChange={(event) => setUrgency(event.target.value)}
        >
          <option value="all">All urgency</option>
          {(["overdue", "dueSoon", "scheduled", "completed"] as CalendarEventUrgency[]).map(
            (item) => (
              <option key={item} value={item}>
                {item === "dueSoon"
                  ? "Due within 7 days"
                  : item[0].toUpperCase() + item.slice(1)}
              </option>
            ),
          )}
        </select>
        <select
          className="select"
          aria-label="Filter by department"
          value={department}
          onChange={(event) => setDepartment(event.target.value)}
        >
          <option value="all">All departments</option>
          {departments.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <select
          className="select"
          aria-label="Filter by site"
          value={site}
          onChange={(event) => setSite(event.target.value)}
        >
          <option value="all">All sites</option>
          {sitesList.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </div>

      {loading && events.length === 0 ? (
        <CalendarSkeleton />
      ) : error ? (
        <Panel>
          <ErrorState
            title="Could not load calendar events"
            message={error}
            onRetry={() => setRefreshTick((t) => t + 1)}
          />
        </Panel>
      ) : (
        <>
          {view === "month" && (
            <MonthCalendar current={current} eventsByDate={eventsByDate} totalCount={filtered.length} />
          )}
          {view === "week" && (
            <WeekCalendar current={current} eventsByDate={eventsByDate} totalCount={filtered.length} />
          )}
          {view === "agenda" && <Agenda events={filtered} />}
        </>
      )}
    </>
  );
}

function MonthCalendar({
  current,
  eventsByDate,
  totalCount,
}: {
  current: Date;
  eventsByDate: Map<string, CalendarEvent[]>;
  totalCount: number;
}) {
  const start = startOfWeek(startOfMonth(current), { weekStartsOn: 1 });
  const end = endOfWeek(endOfMonth(current), { weekStartsOn: 1 });
  const days = eachDayOfInterval({ start, end });
  const todayRef = new Date();
  return (
    <Panel title="Monthly Calendar" subtitle={`${totalCount} matching events`}>
      <div className="calendar-grid">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
          <div className="calendar-weekday" key={day}>
            {day}
          </div>
        ))}
        {days.map((day) => {
          const key = format(day, "yyyy-MM-dd");
          return (
            <CalendarDay
              key={key}
              day={day}
              todayRef={todayRef}
              dayEvents={eventsByDate.get(key) ?? []}
              outside={!isSameMonth(day, current)}
            />
          );
        })}
      </div>
    </Panel>
  );
}

function WeekCalendar({
  current,
  eventsByDate,
  totalCount,
}: {
  current: Date;
  eventsByDate: Map<string, CalendarEvent[]>;
  totalCount: number;
}) {
  const start = startOfWeek(current, { weekStartsOn: 1 });
  const days = eachDayOfInterval({
    start,
    end: endOfWeek(current, { weekStartsOn: 1 }),
  });
  const todayRef = new Date();
  return (
    <Panel title="Weekly Calendar" subtitle={`${totalCount} matching events`}>
      <div className="calendar-week-grid">
        {days.map((day) => {
          const key = format(day, "yyyy-MM-dd");
          return (
            <div className="calendar-week-day" key={key}>
              <div
                className={`calendar-week-heading ${isSameDay(day, todayRef) ? "today" : ""}`}
              >
                <strong>{format(day, "EEE")}</strong>
                <span>{format(day, "dd MMM")}</span>
              </div>
              <CalendarEvents events={eventsByDate.get(key) ?? []} />
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function CalendarDay({
  day,
  todayRef,
  dayEvents,
  outside,
}: {
  day: Date;
  todayRef: Date;
  dayEvents: CalendarEvent[];
  outside: boolean;
}) {
  return (
    <div
      className={`calendar-day ${outside ? "outside" : ""} ${isSameDay(day, todayRef) ? "today" : ""}`}
    >
      <span className="calendar-date">{format(day, "d")}</span>
      <CalendarEvents events={dayEvents} />
    </div>
  );
}

function CalendarEvents({ events }: { events: CalendarEvent[] }) {
  return (
    <div className="calendar-events">
      {events.slice(0, 4).map((event) => (
        <Link
          key={event.id}
          href={event.target}
          className={`calendar-event urgency-${event.urgency}`}
          title={`${event.title} - ${event.status}`}
        >
          <span>{event.title}</span>
        </Link>
      ))}
      {events.length > 4 && (
        <span className="calendar-more">+{events.length - 4} more</span>
      )}
    </div>
  );
}

function Agenda({ events }: { events: CalendarEvent[] }) {
  const grouped = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    events.forEach((event) =>
      map.set(event.date, [...(map.get(event.date) ?? []), event]),
    );
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [events]);
  return (
    <Panel title="Agenda" subtitle={`${events.length} matching events`}>
      {grouped.length ? (
        <div className="calendar-agenda">
          {grouped.map(([eventDate, dateEvents]) => (
            <section className="agenda-day" key={eventDate}>
              <div className="agenda-date">
                <strong>{format(new Date(`${eventDate}T12:00:00`), "dd")}</strong>
                <span>{format(new Date(`${eventDate}T12:00:00`), "MMM yyyy")}</span>
              </div>
              <div className="agenda-events">
                {dateEvents.map((event) => (
                  <Link
                    href={event.target}
                    className={`agenda-event urgency-${event.urgency}`}
                    key={event.id}
                  >
                    <div>
                      <strong>{event.title}</strong>
                      <span>
                        {eventTypeLabels[event.type] ?? event.type} · {event.department || "General"} ·{" "}
                        {event.siteName || "No site linked"}
                      </span>
                    </div>
                    <span className="agenda-status">{event.status}</span>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="empty">
          <h3>No calendar events</h3>
          <p>
            Change the active filters or add records with operational dates.
          </p>
        </div>
      )}
    </Panel>
  );
}
