import { describe, expect, it } from "vitest";
import { setupIme } from "./ime";

// Minimal stand-in for a textarea: value + event listeners.
function fakeField() {
  const listeners: Record<string, ((e: any) => void)[]> = {};
  const el = {
    value: "",
    setSelectionRange() {},
    addEventListener(type: string, fn: (e: any) => void) {
      (listeners[type] ??= []).push(fn);
    },
    fire(type: string, e: any = {}) {
      for (const fn of listeners[type] ?? []) fn({ preventDefault() {}, ...e });
    },
  };
  return el;
}

function setup(active = true) {
  const el = fakeField();
  const log: string[] = [];
  setupIme(el as unknown as HTMLTextAreaElement, {
    char: (c) => log.push(c),
    backspace: (w) => log.push(w ? "<W" : "<"),
    active: () => active,
  });
  // the keyboard edits the field, then fires input
  const type = (next: string) => {
    el.value = next;
    el.fire("input");
  };
  return { el, log, type };
}

describe("touch keyboard input", () => {
  it("plain keys: each input appends one char, field resets after", () => {
    const { el, log, type } = setup();
    type(el.value + "f");
    type(el.value + "u");
    expect(log).toEqual(["f", "u"]);
    expect(el.value).toBe("  ");
  });

  it("backspace deletes from the sentinel and is reported", () => {
    const { el, log, type } = setup();
    type(el.value.slice(0, -1));
    expect(log).toEqual(["<"]);
    expect(el.value).toBe("  ");
  });

  it("enter arrives as a newline", () => {
    const { el, log, type } = setup();
    type(el.value + "\n");
    expect(log).toEqual(["\n"]);
  });

  it("GBoard composition: steps are diffed, field kept until it ends", () => {
    const { el, log, type } = setup();
    el.fire("compositionstart");
    type("  f");
    type("  fu");
    type("  fun");
    expect(el.value).toBe("  fun"); // untouched mid-composition
    el.fire("compositionend");
    expect(log).toEqual(["f", "u", "n"]);
    expect(el.value).toBe("  ");
  });

  it("autocorrect replacing a word becomes backspaces + chars", () => {
    const { el, log, type } = setup();
    el.fire("compositionstart");
    type("  fucn");
    type("  func"); // keyboard swapped the last two letters
    el.fire("compositionend");
    expect(log).toEqual(["f", "u", "c", "n", "<", "<", "n", "c"]);
  });

  it("ignores input while the test is not active", () => {
    const { el, log, type } = setup(false);
    type(el.value + "x");
    expect(log).toEqual([]);
    expect(el.value).toBe("  ");
  });

  it("word delete from the keyboard", () => {
    const { el, log } = setup();
    el.fire("beforeinput", { inputType: "deleteWordBackward" });
    expect(log).toEqual(["<W"]);
  });
});
