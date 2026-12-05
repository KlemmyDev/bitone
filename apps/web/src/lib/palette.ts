/** Vault avatar palettes from the Vault Pro design: [tile bg, 4 block colours]. */
export const PALETTES = {
  orange: ["#1C150C", "#F7931A", "#DB7A0F", "#B5620C", "#8A4A09"],
  teal: ["#0E1B19", "#3EC6B4", "#2BA596", "#1F8276", "#165E56"],
  blue: ["#0E1622", "#5AA9F0", "#3D8FDB", "#2C72B8", "#1F548A"],
  violet: ["#15122A", "#9D8CF2", "#8270E0", "#6754C2", "#4D3E96"],
  grey: ["#16161B", "#8E8E99", "#6E6E79", "#55555F", "#3A3A42"],
} as const;

export type PaletteName = keyof typeof PALETTES;
