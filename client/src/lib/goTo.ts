import type { TodoItem } from "../components/WorkQueue";

/** Where each kind of to-do is done on the dashboard. */
const TODO_ANCHORS: Record<string, string> = {
  "time-entries": "#approvals-heading",
  corrections: "#approvals-heading",
  "pay-stubs": "#team-paystubs-heading",
  "stub-questions": "#team-paystubs-heading",
  "report-ready": "#report-heading",
  generate: "#pay-period-heading",
  finalize: "#pay-period-heading",
  "rejected-time": "#time-help-heading",
};

/** Scrolls to a section and moves focus once the destination has rendered. */
export function goTo(selector: string, scrollSelector = selector) {
  window.requestAnimationFrame(() => {
    const element = document.querySelector(selector) as HTMLElement | null;
    if (!element) return;
    // Dashboard categories must be expanded before their heading can receive focus.
    let category = element.matches("summary") ? null : element.closest("details");
    while (category) {
      // Native toggle handlers reveal the matching supervisor section.
      category.hidden = false;
      category.open = true;
      category = category.parentElement?.closest("details") ?? null;
    }
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scrollTarget = document.querySelector(scrollSelector) ?? element;
    scrollTarget.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
    if (element.tabIndex < 0 && !element.hasAttribute("tabindex")) element.setAttribute("tabindex", "-1");
    element.focus({ preventScroll: true });
  });
}

export function goToTodo(item: TodoItem) {
  goTo(TODO_ANCHORS[item.key] ?? "#main-content");
}
