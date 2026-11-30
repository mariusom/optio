import { Array } from "effect";
import { cn as mergeClasses } from "cn";
import { getCurrentStyleClasses } from "@/web/style";

/** Resolve the selected style preset's component classes before merging any
 * app-owned sizing/customization classes. */
export const cn = (...classes: Parameters<typeof mergeClasses>): string => {
  const replacements = getCurrentStyleClasses();
  return mergeClasses(
    ...Array.map(classes, (value) =>
      typeof value === "string" ? (replacements[value] ?? value) : value,
    ),
  );
};
