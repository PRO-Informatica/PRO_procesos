// Commercial service units are not conversions or operational product units.
// The usual units are listed below; a service catalog may also bring its own (e.g. HORA, VIAJE).
export const SERVICE_UNIT_CODES = ["KM", "M", "M2", "M3", "UN", "SERVICIO", "COMBO", "RECARGO", "DOSIS/M3", "DOSIS", "VIATICO"] as const;
export const SERVICE_UNIT_MAX_LENGTH = 40;

export const SERVICE_UNIT_ERROR =
  `La UM no es válida: usa hasta ${SERVICE_UNIT_MAX_LENGTH} caracteres en una sola línea, o déjala vacía.`;

// Supplier spreadsheets often use a dash in place of an empty cell.
export function isEmptyServiceUnit(value: string): boolean {
  return /^(?:-|–|—)?$/u.test(value.normalize("NFKC").trim());
}

function canonicalUnit(value: string): string {
  const text = value.normalize("NFKC").trim().toUpperCase().replace(/\s*\/\s*/gu, "/");
  return ["UNIDAD", "UNITARIO", "U"].includes(text) ? "UN" : text === "VIÁTICO" ? "VIATICO" : text;
}

/** One of the usual units (aliases included), or null. OCR readings use this strict form. */
export function normalizeKnownServiceUnit(value: string): string | null {
  const normalized = canonicalUnit(value);
  return SERVICE_UNIT_CODES.includes(normalized as (typeof SERVICE_UNIT_CODES)[number]) ? normalized : null;
}

/** Any service unit: usual units keep their code; others are stored as typed, in capitals. */
export function normalizeServiceUnit(value: string): string | null {
  const normalized = canonicalUnit(value);
  if (!normalized || normalized.length > SERVICE_UNIT_MAX_LENGTH || /[\u0000-\u001f\u007f]/u.test(normalized)) return null;
  return normalized;
}
