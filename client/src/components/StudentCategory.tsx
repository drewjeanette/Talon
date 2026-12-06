import type { MouseEvent, ReactNode } from "react";

function backToOverview(event: MouseEvent<HTMLButtonElement>) {
  const category = event.currentTarget.closest<HTMLDetailsElement>("details.student-category");
  if (!category) return;

  category.open = false;
  const firstSummary = category.parentElement?.querySelector<HTMLElement>(".student-category > summary");
  firstSummary?.focus({ preventScroll: true });
  firstSummary?.scrollIntoView({ block: "start" });
}

/** Secondary student tools stay closed until the student chooses a category. */
export function StudentCategory({ title, description, className, children }: {
  title: string;
  description: string;
  className: string;
  children: ReactNode;
}) {
  function revealContent(event: MouseEvent<HTMLElement>) {
    const category = event.currentTarget.closest<HTMLDetailsElement>("details");
    if (!category || category.open) return;

    // Wait for the summary's native activation to expand the panel.
    window.requestAnimationFrame(() => {
      if (!category.open) return;
      const body = category.querySelector<HTMLElement>(":scope > .student-category__body");
      body?.scrollIntoView({ block: "start" });
      body?.querySelector<HTMLButtonElement>(".student-category__actions > button")?.focus({ preventScroll: true });
    });
  }

  return <details name="student-categories" className={`card student-category ${className}`} aria-label={title}>
    <summary onClick={revealContent}>
      <span className="student-category__label"><strong>{title}</strong><span>{description}</span></span>
      <span className="student-category__arrow" aria-hidden="true">⌄</span>
    </summary>
    <div className="student-category__body">
      <div className="student-category__actions">
        <button type="button" onClick={backToOverview}>Back to Overview</button>
      </div>
      {children}
    </div>
  </details>;
}
