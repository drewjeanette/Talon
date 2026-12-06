import type { ComponentPropsWithoutRef } from "react";

/** Repeat the column label visually when a staff tool table reflows into cards. */
export function ToolTableCell({ label, children, ...props }: ComponentPropsWithoutRef<"td"> & { label: string }) {
  return (
    <td role="cell" {...props}>
      <span className="tool-table__label" aria-hidden="true" data-label={label} />
      {children}
    </td>
  );
}
