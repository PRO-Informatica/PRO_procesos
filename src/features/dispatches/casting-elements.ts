// Área a fundir: the resident picks one area and, when it has sub-elements, one or more of them.
// Stored in dispatch_guides.casting_element as "AREA" or "AREA:ELEMENT,ELEMENT" (canonical order).
// Legacy single-element values (PILES, COLUMNS, PILES_AND_COLUMNS, SLAB, STAIRS, CAPITALS, CISTERN, SUBFLOOR,
// BASE_FILL) stay valid for historical guides and programming defaults.
export const CASTING_AREAS = {
  FOUNDATION: "Cimentación",
  PRIMARY_STRUCTURE: "Estructura principal",
  SECONDARY_STRUCTURE: "Estructura secundaria",
} as const;
export type CastingArea = keyof typeof CASTING_AREAS;

export const CASTING_AREA_ELEMENTS: Record<CastingArea, Record<string, string>> = {
  FOUNDATION: {
    PILES: "Pilotes",
    CAPITALS: "Capiteles",
    CONNECTOR_BEAM: "Viga conectora",
    FOOTING: "Zapata",
    STRIP_FOOTING: "Cimiento corrido",
    MOISTURE_SILL: "Solera de humedad",
  },
  PRIMARY_STRUCTURE: {
    COLUMNS: "Columnas",
    BEAMS_SLAB: "Vigas/Losa",
    // Elements already used in production before areas existed.
    SLAB: "Losa",
    STAIRS: "Gradas",
    CAPITALS: "Capiteles",
    CISTERN: "Cisterna",
    SUBFLOOR: "Contrapiso",
    BASE_FILL: "Base - relleno",
    OTHER_ELEMENT: "Algún otro elemento",
  },
  SECONDARY_STRUCTURE: {},
};

export const LEGACY_CASTING_ELEMENTS = {
  PILES: "Pilotes",
  COLUMNS: "Columnas",
  PILES_AND_COLUMNS: "Pilotes y columnas",
  SLAB: "Losa",
  STAIRS: "Gradas",
  CAPITALS: "Capiteles",
  CISTERN: "Cisterna",
  SUBFLOOR: "Contrapiso",
  BASE_FILL: "Base - relleno",
} as const;
type LegacyCastingElement = keyof typeof LEGACY_CASTING_ELEMENTS;

/** Stored casting code: a legacy key or an encoded area selection. */
export type CastingElement = string;
export type CastingSelection = { area: CastingArea; elements: string[] };

const LEGACY_AREAS: Record<LegacyCastingElement, CastingArea[]> = {
  PILES: ["FOUNDATION"],
  COLUMNS: ["PRIMARY_STRUCTURE"],
  PILES_AND_COLUMNS: ["FOUNDATION", "PRIMARY_STRUCTURE"],
  SLAB: ["PRIMARY_STRUCTURE"],
  STAIRS: ["PRIMARY_STRUCTURE"],
  CAPITALS: ["PRIMARY_STRUCTURE"],
  CISTERN: ["PRIMARY_STRUCTURE"],
  SUBFLOOR: ["PRIMARY_STRUCTURE"],
  BASE_FILL: ["PRIMARY_STRUCTURE"],
};

const isArea = (value: string): value is CastingArea => Object.hasOwn(CASTING_AREAS, value);
const isLegacy = (value: string): value is LegacyCastingElement => Object.hasOwn(LEGACY_CASTING_ELEMENTS, value);
export const castingAreaHasElements = (area: CastingArea) => Object.keys(CASTING_AREA_ELEMENTS[area]).length > 0;

/** Parses a (possibly incomplete) area selection; legacy single elements map to their area. */
export function parseCastingSelection(value: string | null | undefined): CastingSelection | null {
  const text = (value ?? "").trim().toUpperCase();
  // A legacy single element opens in its area (PROD-era elements live in Estructura principal).
  if (isLegacy(text) && LEGACY_AREAS[text].length === 1) return { area: LEGACY_AREAS[text][0], elements: [text] };
  const [area, list = ""] = text.split(":", 2);
  if (!isArea(area)) return null;
  const allowed = Object.keys(CASTING_AREA_ELEMENTS[area]);
  const chosen = new Set(list.split(",").map((item) => item.trim()).filter(Boolean));
  if ([...chosen].some((item) => !allowed.includes(item))) return null;
  return { area, elements: allowed.filter((item) => chosen.has(item)) };
}

/** Encodes a selection; the result may be incomplete (area without elements) while the form is being filled. */
export function encodeCastingSelection(selection: CastingSelection): CastingElement {
  const allowed = Object.keys(CASTING_AREA_ELEMENTS[selection.area]);
  const elements = allowed.filter((item) => selection.elements.includes(item));
  return elements.length ? `${selection.area}:${elements.join(",")}` : selection.area;
}

/** True when the value is a complete, storable area selection (new format only). */
export function isCompleteCastingSelection(value: string | null | undefined): boolean {
  const selection = parseCastingSelection(value);
  if (!selection || isLegacy((value ?? "").trim().toUpperCase())) return false;
  return !castingAreaHasElements(selection.area) || selection.elements.length > 0;
}

/** Value to preload in the form: new-format selections as-is, single legacy elements migrated, others blank. */
export function editableCastingElement(value: string | null | undefined): CastingElement {
  const selection = parseCastingSelection(normalizeCastingElement(value));
  return selection ? encodeCastingSelection(selection) : "";
}

/** Canonical stored code for any input (stored code or free text from workbooks), or null. */
export function normalizeCastingElement(value: string | null | undefined): CastingElement | null {
  const raw = (value ?? "").trim();
  const upper = raw.toUpperCase();
  if (isLegacy(upper)) return upper;
  const selection = parseCastingSelection(upper);
  if (selection) {
    const code = encodeCastingSelection(selection);
    return isCompleteCastingSelection(code) ? code : null;
  }
  const text = raw.normalize("NFD").replace(/[̀-ͯ]/gu, "").toUpperCase();
  const piles = /\bPILOT(?:E|ES)?\b/u.test(text);
  const columns = /\bCOLUMNA(?:S)?\b/u.test(text);
  return piles && columns ? "PILES_AND_COLUMNS" : piles ? "PILES" : columns ? "COLUMNS" : null;
}

/** Areas covered by a stored code; used by report filters. */
export function castingElementAreas(value: string | null | undefined): CastingArea[] {
  const code = normalizeCastingElement(value);
  if (!code) return [];
  if (isLegacy(code)) return LEGACY_AREAS[code];
  const selection = parseCastingSelection(code);
  return selection ? [selection.area] : [];
}

export function normalizeCastingArea(value: string | null | undefined): CastingArea | null {
  const text = (value ?? "").trim().toUpperCase();
  if (isArea(text)) return text;
  // Old report links used element keys; translate the single-area ones.
  return text === "PILES" ? "FOUNDATION" : text === "COLUMNS" ? "PRIMARY_STRUCTURE" : null;
}

/** Human label, e.g. "Cimentación: Pilotes, Zapata". */
export function castingElementLabel(value: string | null | undefined): string | null {
  const code = normalizeCastingElement(value);
  if (!code) return null;
  if (isLegacy(code)) return LEGACY_CASTING_ELEMENTS[code];
  const selection = parseCastingSelection(code)!;
  const labels = selection.elements.map((item) => CASTING_AREA_ELEMENTS[selection.area][item]);
  return labels.length ? `${CASTING_AREAS[selection.area]}: ${labels.join(", ")}` : CASTING_AREAS[selection.area];
}

/** Programming keeps the workbook's legacy element (PILES/COLUMNS/PILES_AND_COLUMNS) as the guide default. */
export function normalizeProgrammingCastingElement(value: string | null | undefined): LegacyCastingElement | null {
  const code = normalizeCastingElement(value);
  return code && isLegacy(code) ? code : null;
}

/** Server-side acceptance: a complete area selection, or a legacy code from an older client. */
export function isStorableCastingElement(value: string | null | undefined): boolean {
  const text = (value ?? "").trim();
  return isLegacy(text) || isCompleteCastingSelection(text);
}
