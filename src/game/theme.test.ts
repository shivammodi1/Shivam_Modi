import { describe, expect, it } from "vitest";
import { resolveThemeId, THEMES } from "./theme";

describe("theme ids", () => {
  it("maps a saved pre-rename theme to its new id", () => {
    expect(resolveThemeId("jett")).toBe("glacier");
    expect(resolveThemeId("vandal")).toBe("crimson");
  });

  it("keeps a current id", () => {
    expect(resolveThemeId("mint")).toBe("mint");
  });

  it("falls back to the default for unknown or missing ids", () => {
    expect(resolveThemeId("nonsense")).toBe("crimson");
    expect(resolveThemeId(null)).toBe("crimson");
  });

  it("uses only original names", () => {
    for (const t of THEMES) expect(t.name).not.toMatch(/vandal|jett|viper|reyna|phoenix|sage/i);
  });
});
