import type { ComponentControl } from "./registry-types";

/** The prop that turns a component light or dark, where it has one. Its own default stays the default. */
export function surfaceProp(controls: ComponentControl[] | undefined): string | undefined {
  return controls?.find((control) => {
    if (!["theme", "tone", "surface"].includes(control.prop)) return false;
    const values = (control.options ?? []).map((option) => (typeof option === "object" ? option.value : option));
    return values.includes("light") && values.includes("dark");
  })?.prop;
}
