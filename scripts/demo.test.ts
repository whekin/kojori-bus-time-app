import { expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { FILES, resolveRequest } from "./demo/swaps";

const root = resolve(import.meta.dir, "..");
const sources = readdirSync(resolve(root, "src"), { recursive: true, encoding: "utf8" })
  .filter((file) => /\.tsx?$/.test(file) && !file.includes(".test."))
  .map((file) => ({ file: `src/${file}`, code: readFileSync(resolve(root, "src", file), "utf8") }));

test("the app knows nothing of the demo", () => {
  const known = sources.filter(({ file, code }) => !file.startsWith("src/demo/") && /['"](?:@\/demo|(?:\.\.?\/)+demo)[/'"]/.test(code));
  expect(known.map(({ file }) => file)).toEqual([]);
  for (const config of ["metro.config.js", "app.config.ts", "app.json"]) expect(readFileSync(resolve(root, config), "utf8")).not.toContain("demo");
});

test("the build puts the stand-ins in, and stops at a package that has no place there", () => {
  const found = (filePath: string) => ({ originModulePath: resolve(root, "src/demo/app.tsx"), resolveRequest: () => ({ type: "sourceFile", filePath: resolve(root, filePath) }) });
  for (const [real, stand] of Object.entries(FILES)) {
    expect(existsSync(resolve(root, stand))).toBe(true);
    expect(resolveRequest(found(real), "x", "web").filePath).toBe(resolve(root, stand));
  }
  expect(resolveRequest(found("src/services/ttc.ts"), "x", "web").filePath).toBe(resolve(root, "src/services/ttc.ts"));
  // Its timetable is made of the real stops and roads.
  expect(resolveRequest({ ...found("assets/ttc-baked.ts"), originModulePath: resolve(root, "src/demo/kojori-lines.ts") }, "x", "web").filePath).toBe(resolve(root, "assets/ttc-baked.ts"));
  expect(resolveRequest(found("x"), "expo-location", "web").filePath).toBe(resolve(root, "src/demo/location.ts"));
  for (const name of ["expo-updates", "expo-router/entry", "expo-notifications"]) expect(() => resolveRequest(found("x"), name, "web")).toThrow();
});
