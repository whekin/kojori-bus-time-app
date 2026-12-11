// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from "bun:test";
import { layoutClassFor, rotatesFreely } from "./layout-class";

describe("layoutClassFor", () => {
  it("keeps phones compact, gives tablets and foldables a rail, and desktops the map beside the panel", () => {
    expect(layoutClassFor(390)).toBe("compact");
    expect(layoutClassFor(599)).toBe("compact");
    expect(layoutClassFor(600)).toBe("medium");
    expect(layoutClassFor(820)).toBe("medium");
    expect(layoutClassFor(1023)).toBe("medium");
    expect(layoutClassFor(1024)).toBe("expanded");
    expect(layoutClassFor(1440)).toBe("expanded");
  });

  it("lets tablets and unfolded foldables rotate, keeps phones in portrait", () => {
    expect(rotatesFreely({ width: 412, height: 915 })).toBe(false);
    expect(rotatesFreely({ width: 915, height: 412 })).toBe(false);
    expect(rotatesFreely({ width: 673, height: 841 })).toBe(true);
    expect(rotatesFreely({ width: 1280, height: 800 })).toBe(true);
  });
});
