import { screen, within } from "@testing-library/react";

export function getDayCell(dateLabel: string, listName = "今週の記録") {
  const list = screen.getByRole("list", { name: listName });
  const cell = within(list)
    .getAllByRole("listitem")
    .find((item) => item.textContent?.includes(dateLabel));
  if (!cell) throw new Error(`cell not found: ${dateLabel}`);
  return cell;
}
