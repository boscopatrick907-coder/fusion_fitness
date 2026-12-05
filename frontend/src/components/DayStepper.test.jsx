import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import DayStepper, { shiftIsoDate } from "./DayStepper.jsx";

describe("DayStepper", () => {
  it("moves across month and year boundaries", () => {
    expect(shiftIsoDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftIsoDate("2027-03-01", -1)).toBe("2027-02-28");
    expect(shiftIsoDate("2028-03-01", -1)).toBe("2028-02-29"); // leap year
  });

  it("writes the day out in full and marks today", () => {
    render(<DayStepper label="Day" value="2026-12-05" max="2026-12-05" onChange={() => {}} />);
    // Never "12/05/2026", which reads as 12 May on many phones.
    expect(screen.getByText("Today · 05 Dec 2026")).toBeInTheDocument();
  });

  it("cannot go past the last allowed day, but can go back", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<DayStepper label="Day" value="2026-12-05" max="2026-12-05" onChange={onChange} />);

    expect(screen.getByRole("button", { name: /next day/i })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /previous day/i }));
    expect(onChange).toHaveBeenCalledWith("2026-12-04");
  });

  it("does not say Today for another day", () => {
    render(<DayStepper label="Day" value="2026-11-30" max="2026-12-05" onChange={() => {}} />);
    expect(screen.getByText("30 Nov 2026")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /next day/i })).toBeEnabled();
  });
});
