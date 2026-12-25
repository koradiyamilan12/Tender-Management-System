import { differenceInCalendarDays, isValid, parseISO } from "date-fns";
import type {
  AppData,
  CalendarEvent,
  CalendarEventUrgency,
  Notification,
} from "@/types/domain";
import { recordStamp } from "./format";

const safeDate = (value?: string) => {
  if (!value) return null;
  const parsed = parseISO(value);
  return isValid(parsed) ? parsed : null;
};

export function buildCalendarEvents(data: AppData): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  const todayRef = new Date();
  const tendersById = new Map(data.tenders.map((t) => [t.id, t]));
  const workOrdersById = new Map(data.workOrders.map((w) => [w.id, w]));

  const add = (event: Omit<CalendarEvent, "urgency">) => {
    const completed =
      event.status.toLowerCase().includes("completed") ||
      event.status === "Closed" ||
      event.status === "Rejected";
    let urgency: CalendarEventUrgency = "scheduled";
    if (completed) {
      urgency = "completed";
    } else {
      const parsed = safeDate(event.date);
      if (parsed) {
        const days = differenceInCalendarDays(parsed, todayRef);
        if (days < 0) urgency = "overdue";
        else if (days <= 7) urgency = "dueSoon";
      }
    }
    events.push({ ...event, urgency });
  };

  data.tenders.forEach((tender) => {
    const closed =
      tender.status === "Completed" ||
      tender.status === "Rejected" ||
      tender.workflowStage === "Closed";
    if (tender.submissionDeadline)
      add({
        id: `tender-deadline-${tender.id}`,
        title: `Submit: ${tender.name}`,
        date: tender.submissionDeadline,
        type: "Tender Deadline",
        tenderId: tender.id,
        tenderName: tender.name,
        department: tender.department,
        siteName: tender.siteName,
        supervisorName: tender.supervisorName,
        status: tender.status,
        target: `/tenders/${tender.id}`,
        message: `Tender submission deadline for ${tender.tenderId}.`,
      });
    if (tender.openingDate)
      add({
        id: `tender-opening-${tender.id}`,
        title: `Opening: ${tender.name}`,
        date: tender.openingDate,
        type: "Tender Opening",
        tenderId: tender.id,
        tenderName: tender.name,
        department: tender.department,
        siteName: tender.siteName,
        supervisorName: tender.supervisorName,
        status: closed ? "Completed" : tender.status,
        target: `/tenders/${tender.id}`,
        message: `Tender opening date for ${tender.tenderId}.`,
      });
  });

  data.payments.forEach((payment) => {
    if (!payment.paymentDate) return;
    const completed = ["Verified", "Refunded"].includes(payment.paymentStatus);
    const tender = tendersById.get(payment.tenderId);
    add({
      id: `payment-${payment.id}`,
      title: `${payment.paymentType}: ${payment.tenderName}`,
      date: payment.paymentDate,
      type: "Payment",
      tenderId: payment.tenderId,
      tenderName: payment.tenderName,
      department: tender?.department ?? "",
      siteName: tender?.siteName ?? "",
      supervisorName: tender?.supervisorName ?? "",
      status: completed ? "Completed" : payment.paymentStatus,
      target: "/payments",
      message: `${payment.paymentId} payment record is ${payment.paymentStatus}.`,
    });
  });

  data.agreements.forEach((agreement) => {
    const tender = tendersById.get(agreement.tenderId);
    if (agreement.startDate)
      add({
        id: `agreement-start-${agreement.id}`,
        title: `Agreement starts: ${agreement.tenderName}`,
        date: agreement.startDate,
        type: "Agreement",
        tenderId: agreement.tenderId,
        tenderName: agreement.tenderName,
        department: agreement.department,
        siteName: tender?.siteName ?? "",
        supervisorName: tender?.supervisorName ?? "",
        status: agreement.approvalStatus,
        target: "/sd-agreements",
        message: `SD agreement ${agreement.agreementNumber} begins.`,
      });
    if (agreement.endDate)
      add({
        id: `agreement-end-${agreement.id}`,
        title: `Agreement ends: ${agreement.tenderName}`,
        date: agreement.endDate,
        type: "Agreement",
        tenderId: agreement.tenderId,
        tenderName: agreement.tenderName,
        department: agreement.department,
        siteName: tender?.siteName ?? "",
        supervisorName: tender?.supervisorName ?? "",
        status:
          agreement.approvalStatus === "Approved"
            ? "Completed"
            : agreement.approvalStatus,
        target: "/sd-agreements",
        message: `SD agreement ${agreement.agreementNumber} ends.`,
      });
  });

  data.workOrders.forEach((order) => {
    const completed = order.status === "Completed";
    if (order.startDate)
      add({
        id: `work-start-${order.id}`,
        title: `Work starts: ${order.tenderName}`,
        date: order.startDate,
        type: "Work Order",
        tenderId: order.tenderId,
        tenderName: order.tenderName,
        department: order.department,
        siteName: order.siteName,
        supervisorName: order.supervisorName,
        status: completed ? "Completed" : order.status,
        target: "/work-orders",
        message: `Work order ${order.workOrderNumber} begins.`,
      });
    if (order.expectedCompletionDate)
      add({
        id: `work-due-${order.id}`,
        title: `Work due: ${order.tenderName}`,
        date: order.expectedCompletionDate,
        type: "Work Order",
        tenderId: order.tenderId,
        tenderName: order.tenderName,
        department: order.department,
        siteName: order.siteName,
        supervisorName: order.supervisorName,
        status: completed ? "Completed" : order.status,
        target: "/work-orders",
        message: `Work order ${order.workOrderNumber} has a completion deadline.`,
      });
  });

  data.completions.forEach((completion) => {
    if (completion.inspectionDate) {
      const tender = tendersById.get(completion.tenderId);
      add({
        id: `inspection-${completion.id}`,
        title: `Inspection: ${completion.siteName}`,
        date: completion.inspectionDate,
        type: "Work Completion",
        tenderId: completion.tenderId,
        tenderName: tender?.name,
        department: tender?.department ?? "",
        siteName: completion.siteName,
        supervisorName: completion.supervisorName,
        status: completion.inspectionStatus,
        target: "/work-completion",
        message: `Inspection ${completion.certificateNumber || completion.completionId} is ${completion.inspectionStatus}.`,
      });
    }
  });

  data.dailyUpdates.forEach((update) => {
    const order = update.workOrderId ? workOrdersById.get(update.workOrderId) : undefined;
    const tender = order?.tenderId ? tendersById.get(order.tenderId) : undefined;
    add({
      id: `daily-update-${update.id}`,
      title: `Site update: ${update.siteName}`,
      date: update.reportDate,
      type: "Supervisor Update",
      tenderName: order?.tenderName,
      tenderId: order?.tenderId,
      department: tender?.department ?? "",
      siteName: update.siteName,
      supervisorName: update.supervisorName,
      status: update.status,
      target: "/supervisor-updates",
      message: `Supervisor progress update is ${update.status}.`,
    });
  });

  return events
    .filter((event) => Boolean(safeDate(event.date)))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function buildCalendarNotifications(data: AppData): Notification[] {
  const stamp = recordStamp();
  return buildCalendarEvents(data)
    .filter(
      (event) => event.urgency === "overdue" || event.urgency === "dueSoon",
    )
    .map((event) => ({
      id: `calendar-${event.id}`,
      notificationId: `CAL-${event.id}`,
      title:
        event.urgency === "overdue"
          ? `Overdue: ${event.title}`
          : `Due soon: ${event.title}`,
      message: event.message,
      kind:
        event.type === "Payment"
          ? "payment"
          : event.type === "Agreement"
            ? "agreement"
            : event.type.startsWith("Work")
              ? "work"
              : event.type === "Tender Opening"
                ? "approval"
                : "deadline",
      read: false,
      tenderId: event.tenderId,
      dueDate: event.date,
      createdAt: stamp,
      updatedAt: stamp,
    }));
}
