import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { ApiClientError } from "./api";

/**
 * Copies API field errors ({ details: { field: [msg] } }) onto the form.
 * `fieldMap` maps API paths to form fields when names differ.
 * Returns the message to show for errors that don't belong to a field.
 */
export function applyServerErrors<T extends FieldValues>(
  err: unknown,
  setError: UseFormSetError<T>,
  fields: readonly string[],
  fieldMap: Record<string, string> = {},
): string | null {
  if (!(err instanceof ApiClientError)) return "Something went wrong. Please check your connection and try again.";
  let matched = false;
  if (err.details && typeof err.details === "object") {
    for (const [key, msgs] of Object.entries(err.details)) {
      // "business.serviceAreas.0" → "business.serviceAreas" (array item errors belong to the list field)
      const base = key.replace(/(\.\d+)+$/, "");
      const name = fieldMap[key] ?? fieldMap[base] ?? (fields.includes(key) ? key : base.split(".").pop() ?? key);
      if (fields.includes(name) && Array.isArray(msgs) && msgs[0]) {
        setError(name as Path<T>, { type: "server", message: msgs[0] });
        matched = true;
      }
    }
  }
  return matched ? null : err.message;
}
