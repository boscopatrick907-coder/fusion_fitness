import { afterEach, describe, expect, it, vi } from "vitest";

import { getTheme, initTheme, setTheme, THEME_KEY } from "./theme.js";

function mockSystem(dark) {
  window.matchMedia = vi.fn().mockReturnValue({ matches: dark, addEventListener: vi.fn() });
}

describe("theme", () => {
  afterEach(() => {
    window.localStorage.removeItem(THEME_KEY);
    delete document.documentElement.dataset.theme;
  });

  it("follows the phone until a choice is made", () => {
    mockSystem(true);
    initTheme();
    expect(getTheme()).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("remembers the person's choice over the phone's setting", () => {
    mockSystem(true);
    setTheme("light");
    expect(window.localStorage.getItem(THEME_KEY)).toBe("light");
    expect(getTheme()).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");
  });
});
