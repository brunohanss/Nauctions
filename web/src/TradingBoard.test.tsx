// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it } from "vitest";
import { TradingBoard, scenario } from "./TradingBoard";
afterEach(cleanup);
const p = (numerator: number) => ({ numerator, denominator: 1 });
const gap = {
  previous: p(10000),
  floor: p(7000),
  next: p(9000),
  median: p(11000),
  support: 5,
  units: 2,
  stacks: 1,
  cost: "14000",
  target: "8999",
};
const data = {
  quality: "partial",
  previous_quality: "partial",
  observed: 1000,
  prior: 500,
  count: 20,
  listings: 220,
  items: [{ key: "i1", name: "Runecloth", gap }],
};
it("deducts the fee once, rounding costs up", () => {
  expect(scenario(gap, 5)).toMatchObject({
    gross: 17998n,
    cut: 900n,
    profit: 3098n,
    discount: 30,
  });
});
it("marks partial scans and filters whole stacks by total cost", async () => {
  const user = userEvent.setup();
  render(<TradingBoard data={data} />);
  expect(screen.getByText("Review only")).toBeTruthy();
  await user.type(screen.getByPlaceholderText("Unlimited"), "1");
  expect(screen.getByText("No matches for these filters")).toBeTruthy();
  await user.clear(screen.getByPlaceholderText("Unlimited"));
  expect(screen.getByRole("heading", { name: "Runecloth" })).toBeTruthy();
  await user.selectOptions(screen.getByLabelText("Other listings"), "10");
  expect(screen.getByText("No matches for these filters")).toBeTruthy();
});
it("distinguishes expired depth from an empty result", () => {
  render(<TradingBoard data={{ ...data, items: [], listings: 0 }} />);
  expect(screen.getByText(/Listing detail is unavailable/)).toBeTruthy();
});
