// Informational fields belong to the guide, whether typed or read from a photo.
// They do not change the dispatch's project, order or programming.
export { isStorableCastingElement } from "./casting-elements.ts";
export const GUIDE_FIELDS = {
  documentType: "Tipo de documento",
  customerName: "Nombre del cliente", projectName: "Proyecto", workAddress: "Dirección de obra",
  guideDate: "Fecha", orderNumber: "Número de pedido", plant: "Planta", truck: "Camión",
  loadingTime: "Hora de carga", pilot: "Piloto", operator: "Operador", observations: "Observaciones",
  castingElementObservations: "Observaciones Área a fundir",
  // Control operation guides only: replaces the truck number in «Horarios de operación».
  equipmentArrivalTime: "Hora de llegada de equipo",
} as const;
// Fields added after guides already existed; older guides and OCR drafts may omit them.
const OPTIONAL_FIELDS: readonly string[] = ["castingElementObservations", "equipmentArrivalTime"];
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/u;
export type GuideField = keyof typeof GUIDE_FIELDS;
export type GuideDetails = Record<GuideField, string>;

export function emptyGuideDetails(): GuideDetails {
  return { ...Object.fromEntries(Object.keys(GUIDE_FIELDS).map((key) => [key, ""])), documentType: "DISPATCH_GUIDE" } as GuideDetails;
}

export function validateGuideDetails(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "Revisa los campos de la guía.";
  const details = value as Record<string, unknown>;
  if (!["DISPATCH_GUIDE", "MIXTO_OPERATION", "PANEXUS_OPERATION"].includes(String(details.documentType))) return "Selecciona un tipo de documento válido.";
  if (Object.keys(details).some((key) => !Object.hasOwn(GUIDE_FIELDS, key)) ||
      Object.entries(GUIDE_FIELDS).some(([key]) => {
        // Historical guides and pending OCR drafts predate these optional fields.
        if (OPTIONAL_FIELDS.includes(key) && details[key] === undefined) return false;
        return typeof details[key] !== "string" ||
          (details[key] as string).length > (["observations", "castingElementObservations"].includes(key) ? 4000 : 500);
      })) {
    return "Revisa los campos de la guía y su longitud.";
  }
  if (details.loadingTime && !TIME.test(details.loadingTime as string)) {
    return "Registra una hora de carga válida o déjala vacía.";
  }
  if (details.equipmentArrivalTime && !TIME.test(details.equipmentArrivalTime as string)) {
    return "Registra una hora de llegada de equipo válida o déjala vacía.";
  }
  return null;
}
