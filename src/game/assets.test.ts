import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { PROJECTS } from "./data";

const MAX_BYTES = 150_000;
const publicFile = (p: string) => path.join(__dirname, "../../public", p);

describe("lobby images", () => {
  it.each(PROJECTS.map((p) => [p.title, p.image]))("%s screenshot is a small WebP", (_title, image) => {
    expect(image.endsWith(".webp")).toBe(true);
    expect(fs.existsSync(publicFile(image))).toBe(true);
    expect(fs.statSync(publicFile(image)).size).toBeLessThanOrEqual(MAX_BYTES);
  });

  it("profile portrait is a small WebP", () => {
    expect(fs.existsSync(publicFile("profile.webp"))).toBe(true);
    expect(fs.statSync(publicFile("profile.webp")).size).toBeLessThanOrEqual(MAX_BYTES);
  });
});
