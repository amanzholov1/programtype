import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/400-italic.css";
import "@fontsource/jetbrains-mono/600.css";
import "@fontsource/fira-code/400.css";
import "@fontsource/fira-code/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/400-italic.css";
import "@fontsource/ibm-plex-mono/600.css";
import "@fontsource/source-code-pro/400.css";
import "@fontsource/source-code-pro/400-italic.css";
import "@fontsource/source-code-pro/600.css";
import "@fontsource/roboto-mono/400.css";
import "@fontsource/roboto-mono/400-italic.css";
import "@fontsource/roboto-mono/600.css";
import "@fontsource/ubuntu-mono/400.css";
import "@fontsource/ubuntu-mono/400-italic.css";

// @font-face files download only when a font is actually used.
export interface Font {
  id: string;
  name: string;
  family: string;
}

export const FONTS: Font[] = [
  { id: "jetbrains", name: "JetBrains Mono", family: "JetBrains Mono" },
  { id: "fira", name: "Fira Code", family: "Fira Code" },
  { id: "plex", name: "IBM Plex Mono", family: "IBM Plex Mono" },
  { id: "source", name: "Source Code Pro", family: "Source Code Pro" },
  { id: "roboto", name: "Roboto Mono", family: "Roboto Mono" },
  { id: "ubuntu", name: "Ubuntu Mono", family: "Ubuntu Mono" },
];

export const FONT_SIZES = [14, 16, 18, 20, 22, 24, 26, 28, 32];
export const LINE_COUNTS = [6, 8, 10, 12, 14, 16, 20, 24, 30];

export const fontOf = (id: string) => FONTS.find((f) => f.id === id) ?? FONTS[0];

/** Sets the font and resolves once its faces are loaded (needed before measuring). */
export function applyFont(id: string): Promise<unknown> {
  const f = fontOf(id);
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
