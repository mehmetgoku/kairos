import type { FontId, MindColor, ShapeColor } from "@focusdeck/core";

export const MIND_HEX: Record<MindColor, string> = {
  orange: "#fb923c", amber: "#fbbf24", lime: "#a3e635", teal: "#2dd4bf", sky: "#38bdf8", violet: "#a78bfa", pink: "#f472b6", rose: "#fb7185",
};
/** Shape colours: the strong tone (borders, arrows, text shapes) and the pastel paper of sticky notes. */
export const SHAPE_HEX: Record<ShapeColor, string> = {
  yellow: "#facc15", orange: "#fb923c", green: "#4ade80", teal: "#2dd4bf", blue: "#60a5fa", purple: "#c084fc", pink: "#f472b6", red: "#f87171", gray: "#94a3b8", white: "#f1f5f9",
};
export const STICKY_HEX: Record<ShapeColor, string> = {
  yellow: "#fef08a", orange: "#fed7aa", green: "#bbf7d0", teal: "#99f6e4", blue: "#bfdbfe", purple: "#e9d5ff", pink: "#fbcfe8", red: "#fecaca", gray: "#e2e8f0", white: "#ffffff",
};
export const FONT_CSS: Record<FontId, string> = {
  sans: "var(--font)",
  serif: 'ui-serif, "New York", Georgia, "Times New Roman", serif',
  mono: "var(--mono)",
  hand: '"Bradley Hand", "Segoe Print", "Chalkboard SE", "Comic Sans MS", cursive',
  round: 'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", "Nunito", var(--font)',
};
export const LINK_DEFAULT = "#94a3b8";
/** Dark text used on light paper (sticky notes, solid fills). */
export const INK_DARK = "#1e293b";
export const BOARD_BG = "#0b1220";
