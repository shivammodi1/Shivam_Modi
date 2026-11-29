import { describe, expect, it } from "vitest";
import { webglAvailable } from "./device";

const docWith = (ctx: unknown) => ({ createElement: () => ({ getContext: () => ctx }) }) as unknown as Document;

describe("webglAvailable", () => {
  it("is false when the browser gives no WebGL context", () => {
    expect(webglAvailable(docWith(null))).toBe(false);
  });

  it("is true when a context can be created", () => {
    expect(webglAvailable(docWith({}))).toBe(true);
  });

  it("is false when creating a context throws", () => {
    const doc = { createElement: () => ({ getContext: () => { throw new Error("blocked"); } }) } as unknown as Document;
    expect(webglAvailable(doc)).toBe(false);
  });
});
