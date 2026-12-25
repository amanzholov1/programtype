// Only the default font's CSS ships in the main bundle, and only the
// subsets the app needs: latin (code, English UI), cyrillic + cyrillic-ext
// (Russian, Kazakh: ә ғ қ ң ө ү һ live in cyrillic-ext). Italic is only used
// for code comments, so latin is enough there. Other fonts are separate
// chunks loaded on demand. Font files themselves download only when used.
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/cyrillic-400.css";
import "@fontsource/jetbrains-mono/cyrillic-ext-400.css";
import "@fontsource/jetbrains-mono/latin-400-italic.css";
import "@fontsource/jetbrains-mono/latin-600.css";
import "@fontsource/jetbrains-mono/cyrillic-600.css";
import "@fontsource/jetbrains-mono/cyrillic-ext-600.css";

// @font-face files download only when a font is actually used.
export interface Font {
  id: string;
  name: string;
  family: string;
  /** Loads the font's @font-face CSS (lazy chunk); undefined = bundled. */
  css?: () => Promise<unknown>;
}

export const FONTS: Font[] = [
  { id: "jetbrains", name: "JetBrains Mono", family: "JetBrains Mono" },
  {
    id: "fira",
    name: "Fira Code",
    family: "Fira Code",
    css: () =>
      Promise.all([
        import("@fontsource/fira-code/latin-400.css"),
        import("@fontsource/fira-code/cyrillic-400.css"),
        import("@fontsource/fira-code/cyrillic-ext-400.css"),
        import("@fontsource/fira-code/latin-600.css"),
      ]),
  },
  {
    id: "plex",
    name: "IBM Plex Mono",
    family: "IBM Plex Mono",
    css: () =>
      Promise.all([
        import("@fontsource/ibm-plex-mono/latin-400.css"),
        import("@fontsource/ibm-plex-mono/cyrillic-400.css"),
        import("@fontsource/ibm-plex-mono/cyrillic-ext-400.css"),
        import("@fontsource/ibm-plex-mono/latin-400-italic.css"),
        import("@fontsource/ibm-plex-mono/latin-600.css"),
      ]),
  },
  {
    id: "source",
    name: "Source Code Pro",
    family: "Source Code Pro",
    css: () =>
      Promise.all([
        import("@fontsource/source-code-pro/latin-400.css"),
        import("@fontsource/source-code-pro/cyrillic-400.css"),
        import("@fontsource/source-code-pro/cyrillic-ext-400.css"),
        import("@fontsource/source-code-pro/latin-400-italic.css"),
        import("@fontsource/source-code-pro/latin-600.css"),
      ]),
  },
  {
    id: "roboto",
    name: "Roboto Mono",
    family: "Roboto Mono",
    css: () =>
      Promise.all([
        import("@fontsource/roboto-mono/latin-400.css"),
        import("@fontsource/roboto-mono/cyrillic-400.css"),
        import("@fontsource/roboto-mono/cyrillic-ext-400.css"),
        import("@fontsource/roboto-mono/latin-400-italic.css"),
        import("@fontsource/roboto-mono/latin-600.css"),
      ]),
  },
  {
    id: "ubuntu",
    name: "Ubuntu Mono",
    family: "Ubuntu Mono",
    css: () =>
      Promise.all([
        import("@fontsource/ubuntu-mono/latin-400.css"),
        import("@fontsource/ubuntu-mono/cyrillic-400.css"),
        import("@fontsource/ubuntu-mono/cyrillic-ext-400.css"),
        import("@fontsource/ubuntu-mono/latin-400-italic.css"),
      ]),
  },
];

export const FONT_SIZES = [14, 16, 18, 20, 22, 24, 26, 28, 32];
export const LINE_COUNTS = [6, 8, 10, 12, 14, 16, 20, 24, 30];

export const fontOf = (id: string) => FONTS.find((f) => f.id === id) ?? FONTS[0];

/** Loads every font's CSS: the settings modal previews them all. */
export function loadAllFontCss(): Promise<unknown> {
  return Promise.all(FONTS.map((f) => f.css?.().catch(() => undefined)));
}

/** Sets the font and resolves once its faces are loaded (needed before measuring). */
export async function applyFont(id: string): Promise<unknown> {
  const f = fontOf(id);
  await f.css?.().catch(() => undefined);
  document.documentElement.style.setProperty(
    "--font",
    `"${f.family}", ui-monospace, "SF Mono", Menlo, monospace`,
  );
  return Promise.all(
    [`400 20px "${f.family}"`, `italic 400 20px "${f.family}"`, `600 20px "${f.family}"`].map((spec) =>
      document.fonts.load(spec).catch(() => []),
    ),
  );
}
