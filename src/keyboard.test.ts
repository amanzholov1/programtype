import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildLayout, KB_LAYOUTS, KB_WIDTH, keyMap } from "./keyboard";

const printable = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));

describe("on-screen keyboard", () => {
  for (const layout of KB_LAYOUTS) {
    const keys = buildLayout(layout);
    const map = keyMap(keys);

    it(`${layout}: every row is ${KB_WIDTH} units wide`, () => {
      for (let y = 0; y < 5; y++) {
        // keys covering this row (the ISO enter spans two rows)
        const right = Math.max(...keys.filter((k) => k.y <= y && y < k.y + (k.h ?? 1)).map((k) => k.x + k.w));
        expect(right, `row ${y}`).toBeCloseTo(KB_WIDTH);
      }
    });

    it(`${layout}: no two keys overlap`, () => {
      const cells = new Set<string>();
      for (const k of keys)
        for (let x = k.x; x < k.x + k.w - 1e-9; x += 0.25)
          for (let y = k.y; y < k.y + (k.h ?? 1) - 1e-9; y += 0.5) {
            // the ISO enter's lower part is narrower: skip its notch
            if (k.iso && y >= k.y + 1 && x < k.x + 0.25) continue;
            const c = `${x.toFixed(2)},${y}`;
            expect(cells.has(c), `${k.code} at ${c}`).toBe(false);
            cells.add(c);
          }
    });

    it(`${layout}: every printable ASCII char, enter and backspace have a key`, () => {
      for (const c of [...printable, "\n", "\b"]) expect(map.get(c), JSON.stringify(c)).toBeDefined();
    });

    it(`${layout}: shifted chars use the shift of the other hand`, () => {
      expect(map.get("A")!.shift!.code).toBe("ShiftRight");
      expect(map.get("P")!.shift!.code).toBe("ShiftLeft");
      expect(map.get("{")!.shift!.code).toBe("ShiftLeft");
      expect(map.get("a")!.shift).toBeUndefined();
    });
  }

  it("mac ISO: ` sits next to left shift, § left of 1", () => {
    const map = keyMap(buildLayout("mac-iso"));
    expect(map.get("`")!.key.code).toBe("IntlBackslash");
    expect(map.get("§")!.key.code).toBe("Backquote");
  });

  it("PC ISO: \\ prefers the key by enter", () => {
    expect(keyMap(buildLayout("iso")).get("\\")!.key.code).toBe("Backslash");
  });

  it("every char used in the snippets is on the keyboard", () => {
    const map = keyMap(buildLayout("ansi"));
    const missing = new Set<string>();
    for (const lang of ["go", "python", "sql"]) {
      for (const f of readdirSync(`snippets/${lang}`)) {
        for (const c of readFileSync(`snippets/${lang}/${f}`, "utf8"))
          if (c !== "\t" && c !== "\r" && !map.has(c)) missing.add(c);
      }
    }
    // non-ASCII chars may only appear in comments / strings the user can skip
    expect([...missing].filter((c) => c.charCodeAt(0) < 128)).toEqual([]);
  });
});
