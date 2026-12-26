"use client";

import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

function parseIsoDate(value?: string): { year: number; month: number; day: number } | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  const test = new Date(year, month, day);
  if (test.getFullYear() !== year || test.getMonth() !== month || test.getDate() !== day) {
    return null;
  }
  return { year, month, day };
}

function getTodayIso(): string {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

function formatDisplayDate(value?: string): string {
  const parsed = parseIsoDate(value);
  if (!parsed) return "";
  return `${pad2(parsed.day)} ${MONTH_SHORT[parsed.month]} ${parsed.year}`;
}

interface CalendarDay {
  iso: string;
  day: number;
  inMonth: boolean;
}

function buildMonthGrid(year: number, month: number): CalendarDay[] {
  const firstDayOfWeek = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrevMonth = new Date(year, month, 0).getDate();
  const cells: CalendarDay[] = [];

  for (let i = firstDayOfWeek - 1; i >= 0; i -= 1) {
    const day = daysInPrevMonth - i;
    const prevDate = new Date(year, month - 1, day);
    cells.push({
      iso: toIsoDate(prevDate.getFullYear(), prevDate.getMonth(), prevDate.getDate()),
      day,
      inMonth: false,
    });
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({
      iso: toIsoDate(year, month, day),
      day,
      inMonth: true,
    });
  }

  const remaining = 42 - cells.length;
  for (let day = 1; day <= remaining; day += 1) {
    const nextDate = new Date(year, month + 1, day);
    cells.push({
      iso: toIsoDate(nextDate.getFullYear(), nextDate.getMonth(), nextDate.getDate()),
      day,
      inMonth: false,
    });
  }

  return cells;
}

export interface DatePickerProps {
  id?: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  min?: string;
  max?: string;
  title?: string;
  size?: "default" | "sm";
  className?: string;
  style?: CSSProperties;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
}

export function DatePicker({
  id,
  name,
  value,
  onChange,
  onBlur,
  placeholder = "Pick a date",
  disabled = false,
  readOnly = false,
  required = false,
  min,
  max,
  title,
  size = "default",
  className,
  style,
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
}: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"days" | "months">("days");
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 296,
  });

  const parsedValue = useMemo(() => parseIsoDate(value), [value]);
  const todayIso = useMemo(() => getTodayIso(), []);
  const initialView = useMemo(() => {
    if (parsedValue) return { year: parsedValue.year, month: parsedValue.month };
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [parsedValue]);

  const [viewYear, setViewYear] = useState(initialView.year);
  const [viewMonth, setViewMonth] = useState(initialView.month);

  const isDisabled = disabled || readOnly;

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const popoverWidth = Math.min(296, window.innerWidth - 16);
    const estimatedHeight = popoverRef.current?.offsetHeight || 344;
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const openUp = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;
    const top = openUp
      ? Math.max(8, rect.top - estimatedHeight - 4)
      : Math.min(window.innerHeight - estimatedHeight - 8, rect.bottom + 4);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - popoverWidth - 8));
    setCoords({ top, left, width: popoverWidth });
  }, []);

  const openPopover = () => {
    if (isDisabled) return;
    const target = parseIsoDate(value);
    if (target) {
      setViewYear(target.year);
      setViewMonth(target.month);
    } else {
      const now = new Date();
      setViewYear(now.getFullYear());
      setViewMonth(now.getMonth());
    }
    setMode("days");
    setOpen(true);
  };

  const closePopover = useCallback(
    (restoreFocus = false) => {
      setOpen(false);
      setMode("days");
      if (restoreFocus) {
        triggerRef.current?.focus();
      }
      onBlur?.();
    },
    [onBlur],
  );

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const frame = requestAnimationFrame(updatePosition);
    return () => cancelAnimationFrame(frame);
  }, [open, mode, viewYear, viewMonth, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      closePopover(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        closePopover(true);
      }
    };

    const handleReposition = () => updatePosition();

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [open, closePopover, updatePosition]);

  const cells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  const isOutOfRange = useCallback(
    (iso: string) => {
      if (min && iso < min) return true;
      if (max && iso > max) return true;
      return false;
    },
    [min, max],
  );

  const selectDate = (iso: string) => {
    if (isOutOfRange(iso)) return;
    onChange(iso);
    closePopover(true);
  };

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const displayText = formatDisplayDate(value);

  return (
    <div className={cn("date-picker-wrap", className)} style={style}>
      <button
        ref={triggerRef}
        id={id}
        name={name}
        type="button"
        disabled={disabled}
        title={title}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-state={open ? "open" : "closed"}
        data-invalid={ariaInvalid ? "true" : undefined}
        data-required={required ? "true" : undefined}
        className={cn("date-picker-trigger", size === "sm" && "sm", isDisabled && "is-readonly")}
        onClick={() => (open ? closePopover(false) : openPopover())}
      >
        <span className={cn("date-picker-label", !displayText && "is-placeholder")}>
          {displayText || placeholder}
        </span>
        <span className="date-picker-icons" aria-hidden="true">
          <CalendarIcon className="date-picker-icon" size={16} strokeWidth={1.75} />
        </span>
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={ariaLabel ? `${ariaLabel} calendar` : "Choose date"}
            className="date-picker-popover"
            style={{ top: coords.top, left: coords.left, width: coords.width }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="date-picker-header">
              <button
                type="button"
                className="date-picker-nav-btn"
                aria-label={mode === "days" ? "Previous month" : "Previous year"}
                onClick={() => (mode === "days" ? shiftMonth(-1) : setViewYear((y) => y - 1))}
              >
                <ChevronLeft size={16} strokeWidth={2} />
              </button>

              <button
                type="button"
                className="date-picker-heading-btn"
                onClick={() => setMode((m) => (m === "days" ? "months" : "days"))}
                aria-label={mode === "days" ? "Switch to month and year picker" : "Switch to day grid"}
              >
                {mode === "days" ? `${MONTH_NAMES[viewMonth]} ${viewYear}` : viewYear}
              </button>

              <button
                type="button"
                className="date-picker-nav-btn"
                aria-label={mode === "days" ? "Next month" : "Next year"}
                onClick={() => (mode === "days" ? shiftMonth(1) : setViewYear((y) => y + 1))}
              >
                <ChevronRight size={16} strokeWidth={2} />
              </button>
            </div>

            {mode === "months" ? (
              <div className="date-picker-months">
                {MONTH_SHORT.map((label, index) => (
                  <button
                    key={label}
                    type="button"
                    className={cn(
                      "date-picker-month-btn",
                      index === viewMonth && "is-selected",
                    )}
                    onClick={() => {
                      setViewMonth(index);
                      setMode("days");
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            ) : (
              <>
                <div className="date-picker-weekdays" aria-hidden="true">
                  {WEEKDAYS.map((day) => (
                    <span key={day} className="date-picker-weekday">
                      {day}
                    </span>
                  ))}
                </div>
                <div className="date-picker-grid">
                  {cells.map((cell) => {
                    const isSelected = cell.iso === value;
                    const isToday = cell.iso === todayIso;
                    const outOfRange = isOutOfRange(cell.iso);
                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        disabled={outOfRange}
                        aria-label={formatDisplayDate(cell.iso)}
                        aria-pressed={isSelected}
                        className={cn(
                          "date-picker-day",
                          !cell.inMonth && "is-outside",
                          isToday && "is-today",
                          isSelected && "is-selected",
                        )}
                        onClick={() => selectDate(cell.iso)}
                      >
                        {cell.day}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            <div className="date-picker-footer">
              {value ? (
                <button
                  type="button"
                  className="date-picker-footer-btn muted"
                  onClick={() => {
                    onChange("");
                    closePopover(true);
                  }}
                >
                  <X size={13} strokeWidth={2} />
                  Clear
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                className="date-picker-footer-btn"
                disabled={isOutOfRange(todayIso)}
                onClick={() => selectDate(todayIso)}
              >
                Today
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
