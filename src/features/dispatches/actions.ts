"use server";

import { revalidatePath } from "next/cache";

import { requireActiveProfile } from "@/features/auth/queries";
import { getProjectContext } from "@/features/projects/queries";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

import type {
  DispatchCatalogOption,
  DispatchCatalogSearchResult,
  DispatchCatalogType,
  DispatchMutationState,
  IncidentMutationState,
  UploadActionResult,
} from "./types";
import { validateDispatchGuideLines, validateGuideTruckTimes } from "./validation";
import { getDispatchStartLocalDateTime } from "./registration";
import { emptyGuideDetails, isStorableCastingElement, validateGuideDetails, type GuideDetails } from "./guide-details";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RESULTS = ["DISPATCHED", "NOT_DISPATCHED"];
const RESPONSIBILITIES = ["SUPPLIER", "PROJECT", "SHARED", "UNDETERMINED"];
const CHARGES = ["YES", "NO", "UNDETERMINED"];

function text(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

async function authorize(projectId: string, permission: string) {
  const profile = await requireActiveProfile();
  const context = await getProjectContext(profile.id);
  if (
    context.status !== "ready" ||
    context.activeProject?.id !== projectId ||
    !(context.permissions.includes(permission) ||
      (permission === "dispatch.manage_guides" && context.permissions.includes("dispatch.modify")))
  ) {
    return null;
  }
  return { profile, context };
}

function localToIso(value: string, timezone: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)$/);
  if (!match) return null;
  const calendar = new Date(`${value}:00Z`);
  if (!Number.isFinite(calendar.valueOf()) || calendar.toISOString().slice(0, 16) !== value) return null;
  const [, year, month, day, hour, minute] = match;
  const desired = Date.UTC(+year, +month - 1, +day, +hour, +minute);
  let guess = desired;
  try {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const parts = new Intl.DateTimeFormat("en-CA", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
        timeZone: timezone,
      }).formatToParts(new Date(guess));
      const part = (type: Intl.DateTimeFormatPartTypes) =>
        Number(parts.find((candidate) => candidate.type === type)?.value);
      const represented = Date.UTC(
        part("year"),
        part("month") - 1,
        part("day"),
        part("hour"),
        part("minute"),
        part("second"),
      );
      guess += desired - represented;
    }
    return new Date(guess).toISOString();
  } catch {
    return null;
  }
}

function dispatchError(message: string) {
  const value = message.toUpperCase();
  if (value.includes("GUIDE_RESIDENT_SELECTION_REQUIRED"))
    return "Selecciona el elemento a fundir y revisa si se aplicó laboratorio.";
  if (value.includes("GUIDE_DETAILS_INVALID"))
    return "Revisa los datos de la guía, su longitud y la hora de carga.";
  if (value.includes("DISPATCH_GUIDE_ZERO_QUANTITY_NOT_ALLOWED"))
    return "Los controles de operación requieren una cantidad mayor que cero.";
  if (value.includes("GUIDE_DATE_REQUIRED"))
    return "Registra una fecha válida para la guía.";
  if (value.includes("GUIDE_TRUCK_TIMES_REQUIRED"))
    return "Registra las horas de llegada y salida del camión. Si no ves los campos, recarga la página.";
  if (value.includes("GUIDE_TRUCK_INVALID_TIME_SEQUENCE"))
    return "La salida del camión no puede ser anterior a su llegada.";
  if (value.includes("GUIDE_TRUCK_DATE_MISMATCH"))
    return "Revisa la fecha de llegada del camión en la guía. La salida puede ser al día siguiente.";
  if (value.includes("DISPATCH_VERSION_CONFLICT"))
    return "El despacho cambió. Recarga la página antes de continuar.";
  if (value.includes("PROGRAMMING_DISPATCH_ALREADY_EXISTS"))
    return "Esta programación ya tiene un despacho.";
  if (value.includes("DISPATCH_PROGRAMMING_INVALID_STATE"))
    return "La programación debe estar confirmada o en ejecución.";
  if (value.includes("DISPATCH_COMPLETED_NOT_EDITABLE"))
    return "El despacho está completado y ya no admite cambios.";
  if (value.includes("DISPATCH_INCIDENT_TYPE_INVALID"))
    return "El tipo de incidencia no está activo o no pertenece a la empresa de este despacho. Recarga la página y selecciona un tipo válido.";
  if (value.includes("DISPATCH_EVIDENCE_IN_USE"))
    return "La evidencia está vinculada a otro proceso o tiene historial de procesamiento y no puede eliminarse desde el despacho.";
  if (value.includes("DISPATCH_DOCUMENT_NOT_FOUND") || value.includes("DOCUMENT_CONTEXT_INVALID"))
    return "La evidencia ya no está disponible en este despacho. Recarga la página.";
  if (value.includes("DISPATCH_GUIDE_NUMBER_ALREADY_EXISTS"))
    return "Ya existe una guía con ese número en este despacho.";
  if (value.includes("DISPATCH_GUIDE_NOT_FOUND"))
    return "La guía ya no está disponible en este despacho. Recarga la página.";
  if (value.includes("DISPATCH_GUIDE_BATCH_LOCKED"))
    return "La guía ya está relacionada con un lote y no puede editarse.";
  if (value.includes("DISPATCH_GUIDE_HAS_EVIDENCE"))
    return "Quita primero la evidencia vinculada a esta guía.";
  if (value.includes("DISPATCH_PROGRAMMING_UNIT_MISMATCH"))
    return "Las líneas de producto deben usar la misma UM de la programación.";
  if (value.includes("DISPATCH_SERVICE_UNIT_MISMATCH"))
    return "La UM debe coincidir con la unidad de medida del servicio seleccionado en la cotización.";
  if (value.includes("DISPATCH_CATALOG_SELECTION_REQUIRED"))
    return "Selecciona un producto o servicio de la cotización en cada línea nueva.";
  if (value.includes("DISPATCH_CATALOG_ITEM_NOT_FOUND"))
    return "El producto o servicio seleccionado ya no está disponible en la cotización de este proyecto.";
  if (value.includes("DISPATCH_CATALOG_TYPE_INVALID"))
    return "Selecciona una categoría de cotización válida.";
  if (value.includes("INVALID_OR_INACTIVE_UNIT_OF_MEASURE"))
    return "Selecciona una UM válida para el producto o servicio.";
  if (value.includes("NOT_DISPATCHED_INCIDENT_REQUIRED"))
    return "Un despacho no realizado debe tener al menos una incidencia.";
  if (value.includes("DISPATCH_RESULT_REQUIRED"))
    return "Selecciona el resultado de la operación.";
  if (value.includes("DISPATCH_DEPARTURE_REQUIRED"))
    return "Registra la hora de salida.";
  if (value.includes("DISPATCH_ARRIVAL_DATE_MISMATCH"))
    return "La hora de llegada debe corresponder al día de la operación.";
  if (value.includes("DISPATCH_DEPARTURE_DATE_MISMATCH"))
    return "La hora de salida debe corresponder al día de la programación.";
  if (value.includes("DISPATCH_INVALID_TIME_SEQUENCE"))
    return "La salida ingresada manualmente no puede ser anterior a la llegada del despacho. Los camiones de las guías tienen sus propios horarios.";
  if (value.includes("DISPATCH_EVIDENCE_REQUIRED"))
    return "Carga al menos una evidencia antes de finalizar el despacho.";
  if (value.includes("DISPATCH_ORDER_NUMBER_REQUIRED"))
    return "Ingresa el número de pedido.";
  if (value.includes("DISPATCH_REAL_VOLUME_REQUIRED"))
    return "Ingresa un Volumen Real mayor que cero.";
  if (value.includes("DISPATCH_GUIDE_REQUIRED"))
    return "Agrega al menos una guía antes de finalizar.";
  if (value.includes("DISPATCH_GUIDE_INCOMPLETE"))
    return "Todas las guías deben tener número y al menos un producto o servicio válido.";
  if (value.includes("PERMISSION_DENIED")) return "No tienes permiso para realizar esta acción.";
  return "No fue posible completar la operación. Revisa los datos e intenta nuevamente.";
}

function validId(value: string) {
  return UUID.test(value);
}

function version(formData: FormData) {
  const value = Number(text(formData, "expectedVersion"));
  return Number.isInteger(value) && value > 0 ? value : null;
}

function revalidateDispatch(dispatchId?: string, programmingId?: string) {
  revalidatePath("/dispatches");
  if (dispatchId) revalidatePath(`/dispatches/${dispatchId}`);
  if (programmingId) revalidatePath(`/programming/${programmingId}`);
}

async function getDispatchRegistration(
  supabase: Awaited<ReturnType<typeof createClient>>,
  projectId: string,
  dispatchId: string,
) {
  const { data, error } = await supabase
    .from("dispatches")
    .select("arrival_at, received_by_name")
    .eq("id", dispatchId)
    .eq("project_id", projectId)
    .maybeSingle<{ arrival_at: string | null; received_by_name: string | null }>();
  return error ? null : data;
}

export async function startDispatchAction(
  _state: DispatchMutationState,
  formData: FormData,
): Promise<DispatchMutationState> {
  const projectId = text(formData, "projectId");
  const programmingId = text(formData, "programmingId");
  if (!validId(projectId) || !validId(programmingId))
    return { status: "error", message: "Selecciona una programación válida." };
  const auth = await authorize(projectId, "dispatch.create");
  if (!auth) return { status: "error", message: "No tienes permiso para iniciar despachos." };
  const timezone = auth.context.activeProject?.timezone || "America/Guatemala";
  const supabase = await createClient();
  const { data: programming, error: programmingError } = await supabase
    .from("programming")
    .select("scheduled_at")
    .eq("id", programmingId)
    .eq("project_id", projectId)
    .maybeSingle<{ scheduled_at: string }>();
  if (programmingError || !programming) {
    return { status: "error", message: "La programación ya no está disponible en este proyecto." };
  }
  const arrivalAt = localToIso(
    getDispatchStartLocalDateTime(programming.scheduled_at, timezone),
    timezone,
  );
  if (!arrivalAt) return { status: "error", message: "No fue posible determinar la hora de llegada." };
  const { data, error } = await supabase.rpc("start_dispatch", {
    p_programming_id: programmingId,
    p_arrival_at: arrivalAt,
    p_received_by_name: auth.profile.fullName,
  });
  if (error) return { status: "error", message: dispatchError(error.message) };
  const dispatchId = String(data);
  revalidateDispatch(dispatchId, programmingId);
  return {
    status: "success",
    dispatchId,
    message: "Despacho iniciado. Puedes registrar las guías progresivamente.",
  };
}

export async function saveDispatchAction(
  _state: DispatchMutationState,
  formData: FormData,
): Promise<DispatchMutationState> {
  const projectId = text(formData, "projectId");
  const dispatchId = text(formData, "dispatchId");
  const programmingId = text(formData, "programmingId");
  const expectedVersion = version(formData);
  if (!validId(projectId) || !validId(dispatchId) || expectedVersion === null)
    return { status: "error", message: "Recarga el despacho antes de guardar." };
  const auth = await authorize(projectId, "dispatch.modify");
  if (!auth) return { status: "error", message: "No tienes permiso para editar el despacho." };
  const supabase = await createClient();
  const registration = await getDispatchRegistration(supabase, projectId, dispatchId);
  if (!registration?.arrival_at || !registration.received_by_name) {
    return { status: "error", message: "No fue posible recuperar la hora de llegada y el receptor originales. Recarga el despacho." };
  }
  const timezone = auth.context.activeProject?.timezone || "America/Guatemala";
  const arrivalValue = text(formData, "arrivalAt");
  const arrivalAt = formData.has("arrivalAt") ? localToIso(arrivalValue, timezone) : registration.arrival_at;
  if (!arrivalAt) return { status: "error", message: "Registra una hora de llegada válida." };
  const departureValue = text(formData, "departureAt");
  const departureAt = departureValue ? localToIso(departureValue, timezone) : null;
  const result = text(formData, "result");
  if (departureValue && !departureAt)
    return { status: "error", message: "Revisa la hora de salida." };
  if (result && !RESULTS.includes(result))
    return { status: "error", message: "Selecciona un resultado válido." };
  const rawVolume = text(formData, "realVolume");
  const realVolume = rawVolume === "" ? null : Number(rawVolume);
  if (realVolume !== null && (!Number.isFinite(realVolume) || realVolume < 0))
    return { status: "error", message: "Ingresa un Volumen Real válido." };
  const { data, error } = await supabase.rpc("update_dispatch", {
    p_dispatch_id: dispatchId,
    p_expected_version: expectedVersion,
    p_arrival_at: arrivalAt,
    p_departure_at: departureAt,
    p_received_by_name: registration.received_by_name,
    p_result: result || null,
    p_order_number: text(formData, "orderNumber") || null,
    p_real_volume: result === "NOT_DISPATCHED" ? 0 : realVolume,
    p_real_unit_code: text(formData, "realUnitCode") || null,
  });
  if (error) return { status: "error", message: dispatchError(error.message) };
  revalidateDispatch(dispatchId, programmingId);
  return {
    status: "success",
    newVersion: Number(data),
    message: "Cambios guardados. El despacho continúa en ejecución.",
  };
}

function guideLines(formData: FormData) {
  const lineIds = formData.getAll("lineId").map((value) => String(value).trim());
  const quantities = formData.getAll("lineQuantity").map((value) =>
    typeof value === "string" && value.trim() ? Number(value) : Number.NaN,
  );
  const units = formData.getAll("lineUnitCode").map(String);
  const catalogTypes = formData
    .getAll("lineCatalogType")
    .map((value) => String(value).trim().toUpperCase());
  const catalogItemIds = formData
    .getAll("lineCatalogItemId")
    .map((value) => String(value).trim());
  const descriptions = formData
    .getAll("lineProductDescription")
    .map((value) => String(value).trim());
  return quantities.map((quantity, index) => ({
    line_id: lineIds[index] || null,
    quantity,
    unit_code: units[index]?.trim().toUpperCase(),
    catalog_type: (["PRODUCT", "SERVICE"] as string[]).includes(catalogTypes[index])
      ? catalogTypes[index] as DispatchCatalogType
      : null,
    catalog_item_id: catalogItemIds[index] || null,
    product_description: descriptions[index] || null,
  }));
}

export async function searchDispatchCatalogAction(
  projectId: string,
  catalogType: DispatchCatalogType | "ALL",
  query: string,
): Promise<DispatchCatalogSearchResult> {
  if (!validId(projectId) || !["ALL", "PRODUCT", "SERVICE"].includes(catalogType) || typeof query !== "string") {
    return { status: "error", message: "La búsqueda en la cotización no es válida.", items: [] };
  }
  if (!(await authorize(projectId, "dispatch.view"))) {
    return { status: "error", message: "No tienes permiso para consultar esta cotización.", items: [] };
  }

  const supabase = await createClient();
  const types: DispatchCatalogType[] = catalogType === "ALL" ? ["PRODUCT", "SERVICE"] : [catalogType];
  const results = await Promise.all(types.map(async (type) => {
    const { data, error } = await supabase.rpc("search_project_dispatch_catalog", {
      p_project_id: projectId,
      p_catalog_type: type,
      p_query: query.trim().slice(0, 120),
      p_limit: 50,
    });
    return { data, error, type };
  }));
  const error = results.find((result) => result.error)?.error;
  if (error) return { status: "error", message: dispatchError(error.message), items: [] };

  const items = results.flatMap<DispatchCatalogOption>(({ data, type }) => {
    const rawItems = data && typeof data === "object" && !Array.isArray(data)
      ? (data as { items?: unknown }).items
      : [];
    return Array.isArray(rawItems)
      ? rawItems.flatMap<DispatchCatalogOption>((item) => {
          if (!item || typeof item !== "object" || Array.isArray(item)) return [];
          const row = item as Record<string, unknown>;
          const id = String(row.id ?? "");
          const code = String(row.code ?? "");
          const price = Number(row.price);
          if (!validId(id) || (type === "PRODUCT" && !code) || !Number.isFinite(price) || price < 0) return [];
          return [{
            id, type, code,
            reference: typeof row.reference === "string" ? row.reference : null,
            description: typeof row.description === "string" ? row.description : null,
            observations: type === "SERVICE" && typeof row.observations === "string" ? row.observations : null,
            unitCode: typeof row.unit_code === "string" ? row.unit_code : null,
            price, currency: "GTQ",
          }];
        })
      : [];
  });
  return { status: "success", items };
}

export async function saveDispatchGuideAction(
  _state: DispatchMutationState,
  formData: FormData,
): Promise<DispatchMutationState> {
  const projectId = text(formData, "projectId");
  const dispatchId = text(formData, "dispatchId");
  const guideId = text(formData, "guideId");
  const guideNumber = text(formData, "guideNumber");
  const expectedVersion = version(formData);
  const lines = guideLines(formData);
  if (!validId(projectId) || !validId(dispatchId) || expectedVersion === null)
    return { status: "error", message: "Recarga el despacho antes de guardar la guía." };
  if (!guideNumber)
    return { status: "error", message: "Ingresa el número de guía." };
  const castingElement = text(formData, "castingElement");
  if (!isStorableCastingElement(castingElement)) return { status: "error", message: "Selecciona el área a fundir y al menos uno de sus elementos." };
  const laboratoryApplied = formData.get("laboratoryApplied") === "on";
  let details: unknown;
  try { details = JSON.parse(text(formData, "guideDetails") || JSON.stringify(emptyGuideDetails())); }
  catch { return { status: "error", message: "Revisa los campos de la guía." }; }
  const detailsError = validateGuideDetails(details);
  if (detailsError) return { status: "error", message: detailsError };
  const truckArrivalTime = text(formData, "truckArrivalTime");
  const truckDepartureTime = text(formData, "truckDepartureTime");
  const timesError = validateGuideTruckTimes(truckArrivalTime, truckDepartureTime, (details as GuideDetails).documentType);
  if (timesError) return { status: "error", message: timesError };
  const linesError = validateDispatchGuideLines(lines, (details as GuideDetails).documentType);
  if (linesError) return { status: "error", message: linesError };
  if (!(await authorize(projectId, "dispatch.manage_guides")))
    return { status: "error", message: "No tienes permiso para guardar guías." };
  const supabase = await createClient();
  const params = {
    p_expected_version: expectedVersion,
    p_casting_element: castingElement, p_laboratory_applied: laboratoryApplied,
    p_details: details,
    p_guide_number: guideNumber,
    p_guide_date: text(formData, "guideDate"),
    p_truck_arrival_time: truckArrivalTime || null,
    p_truck_departure_time: truckDepartureTime || null,
    p_lines: lines,
  };
  const response = guideId
    ? await supabase.rpc("update_dispatch_guide_with_details", {
        ...params,
        p_guide_id: guideId,
      })
    : await supabase.rpc("create_dispatch_guide_with_details", {
        ...params,
        p_dispatch_id: dispatchId,
      });
  if (response.error)
    return { status: "error", message: dispatchError(response.error.message) };
  const data = response.data as { guide_id?: string; dispatch_version?: number } | number;
  const newVersion = typeof data === "number" ? data : Number(data.dispatch_version);
  const savedGuideId = typeof data === "number" ? guideId : data.guide_id;
  revalidateDispatch(dispatchId, text(formData, "programmingId"));
  return {
    status: "success",
    guideId: savedGuideId,
    newVersion,
    message: guideId ? "Guía actualizada." : "Guía agregada al despacho.",
  };
}

export async function deleteDispatchGuideAction(
  _state: DispatchMutationState,
  formData: FormData,
): Promise<DispatchMutationState> {
  const projectId = text(formData, "projectId");
  const dispatchId = text(formData, "dispatchId");
  const guideId = text(formData, "guideId");
  const expectedVersion = version(formData);
  if (![projectId, dispatchId, guideId].every(validId) || expectedVersion === null)
    return { status: "error", message: "Recarga el despacho antes de eliminar la guía." };
  if (!(await authorize(projectId, "dispatch.modify")))
    return { status: "error", message: "No tienes permiso para eliminar guías." };
  const supabase = await createClient();
  const { data: guide, error: guideError } = await supabase
    .from("dispatch_guides")
    .select("id")
    .eq("id", guideId)
    .eq("project_id", projectId)
    .eq("dispatch_id", dispatchId)
    .maybeSingle();
  if (guideError)
    return { status: "error", message: "No fue posible consultar la guía. Intenta nuevamente." };
  if (!guide)
    return { status: "error", message: "La guía ya no está disponible en este despacho. Recarga la página." };
  const { data, error } = await supabase.rpc("delete_dispatch_guide", {
    p_guide_id: guideId,
    p_expected_version: expectedVersion,
  });
  if (error) return { status: "error", message: dispatchError(error.message) };
  revalidateDispatch(dispatchId, text(formData, "programmingId"));
  return { status: "success", newVersion: Number(data), message: "Guía eliminada." };
}

export async function completeDispatchAction(
  _state: DispatchMutationState,
  formData: FormData,
): Promise<DispatchMutationState> {
  const projectId = text(formData, "projectId");
  const dispatchId = text(formData, "dispatchId");
  const expectedVersion = version(formData);
  if (!validId(projectId) || !validId(dispatchId) || expectedVersion === null)
    return { status: "error", message: "Recarga el despacho antes de finalizar." };
  if (!(await authorize(projectId, "dispatch.complete")))
    return { status: "error", message: "No tienes permiso para finalizar el despacho." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("complete_dispatch", {
    p_dispatch_id: dispatchId,
    p_expected_version: expectedVersion,
  });
  if (error) return { status: "error", message: dispatchError(error.message) };
  revalidateDispatch(dispatchId, text(formData, "programmingId"));
  return { status: "success", newVersion: Number(data), message: "Despacho completado." };
}

export async function finalizeDispatchAction(
  _state: DispatchMutationState,
  formData: FormData,
): Promise<DispatchMutationState> {
  const projectId = text(formData, "projectId");
  const dispatchId = text(formData, "dispatchId");
  const programmingId = text(formData, "programmingId");
  const expectedVersion = version(formData);
  if (!validId(projectId) || !validId(dispatchId) || expectedVersion === null)
    return { status: "error", message: "Recarga el despacho antes de finalizar." };
  const auth = await authorize(projectId, "dispatch.complete");
  if (!auth)
    return { status: "error", message: "No tienes permiso para finalizar el despacho." };

  const supabase = await createClient();
  const registration = await getDispatchRegistration(supabase, projectId, dispatchId);
  if (!registration?.arrival_at || !registration.received_by_name) {
    return { status: "error", message: "No fue posible recuperar la hora de llegada y el receptor originales. Recarga el despacho." };
  }
  const timezone = auth.context.activeProject?.timezone || "America/Guatemala";
  const arrivalValue = text(formData, "arrivalAt");
  const arrivalAt = formData.has("arrivalAt") ? localToIso(arrivalValue, timezone) : registration.arrival_at;
  if (!arrivalAt) return { status: "error", message: "Registra una hora de llegada válida." };
  const departureAt = localToIso(text(formData, "departureAt"), timezone);
  const result = text(formData, "result");
  const rawVolume = text(formData, "realVolume");
  const realVolume = rawVolume === "" ? null : Number(rawVolume);
  if (!departureAt)
    return { status: "error", message: "Registra la hora de salida." };
  if (!RESULTS.includes(result))
    return { status: "error", message: "Selecciona el resultado de la operación." };
  if (realVolume !== null && (!Number.isFinite(realVolume) || realVolume < 0))
    return { status: "error", message: "Ingresa un Volumen Real válido." };

  const { data, error } = await supabase.rpc("finalize_dispatch", {
    p_dispatch_id: dispatchId,
    p_expected_version: expectedVersion,
    p_arrival_at: arrivalAt,
    p_departure_at: departureAt,
    p_received_by_name: registration.received_by_name,
    p_result: result,
    p_order_number: text(formData, "orderNumber") || null,
    p_real_volume: result === "NOT_DISPATCHED" ? 0 : realVolume,
    p_real_unit_code: text(formData, "realUnitCode") || null,
  });
  if (error) return { status: "error", message: dispatchError(error.message) };
  revalidateDispatch(dispatchId, programmingId);
  return { status: "success", newVersion: Number(data), message: "Despacho completado." };
}

export async function registerIncidentAction(
  _state: IncidentMutationState,
  formData: FormData,
): Promise<IncidentMutationState> {
  const projectId = text(formData, "projectId");
  const dispatchId = text(formData, "dispatchId");
  const typeId = text(formData, "incidentTypeId");
  const responsibility = text(formData, "responsibility");
  const charge = text(formData, "chargeApplicability");
  if (
    !validId(projectId) ||
    !validId(dispatchId) ||
    !validId(typeId) ||
    !RESPONSIBILITIES.includes(responsibility) ||
    !CHARGES.includes(charge)
  ) return { status: "error", message: "Completa los datos requeridos de la incidencia." };
  if (!(await authorize(projectId, "dispatch.register_incident")))
    return { status: "error", message: "No tienes permiso para registrar incidencias." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("register_dispatch_incident", {
    p_dispatch_id: dispatchId,
    p_incident_type_id: typeId,
    p_responsibility: responsibility,
    p_charge_applicability: charge,
    p_notes: text(formData, "notes") || null,
  });
  if (error) return { status: "error", message: dispatchError(error.message) };
  revalidateDispatch(dispatchId);
  return { status: "success", incidentId: String(data), message: "Incidencia registrada." };
}

type PrepareUploadInput = {
  projectId: string;
  contextId: string;
  context: "dispatch" | "guide" | "incident";
  fileName: string;
  mimeType: string;
  fileSize: number;
  documentId?: string;
};

export async function prepareDispatchUpload(
  input: PrepareUploadInput,
): Promise<UploadActionResult> {
  const permission = input.context === "incident" ? "dispatch.register_incident" : input.context === "guide" ? "dispatch.manage_guides" : "dispatch.modify";
  if (
    !validId(input.projectId) ||
    !validId(input.contextId) ||
    !(await authorize(input.projectId, permission))
  ) return { status: "error", message: "No tienes permiso para adjuntar este documento." };
  const supabase = await createClient();
  const rpc = input.context === "dispatch"
    ? "prepare_dispatch_document_upload"
    : input.context === "guide"
      ? "prepare_guide_document_upload"
      : "prepare_incident_document_upload";
  const idKey = input.context === "dispatch"
    ? "p_dispatch_id"
    : input.context === "guide"
      ? "p_guide_id"
      : "p_incident_id";
  const purpose = input.context === "dispatch"
    ? "DISPATCH_EVIDENCE"
    : input.context === "guide"
      ? "DISPATCH_GUIDE"
      : "INCIDENT_EVIDENCE";
  const { data, error } = await supabase.rpc(rpc, {
    [idKey]: input.contextId,
    p_file_name: input.fileName,
    p_mime_type: input.mimeType,
    p_file_size: input.fileSize,
    p_purpose: purpose,
    p_document_id: input.documentId || null,
  });
  if (error || !data?.[0])
    return { status: "error", message: dispatchError(error?.message ?? "DOCUMENT_PREPARE_FAILED") };
  const prepared = data[0];
  const signed = await createAdminClient()
    .storage.from(prepared.storage_bucket)
    .createSignedUploadUrl(prepared.storage_path, { upsert: false });
  if (signed.error || !signed.data?.token) {
    await supabase.rpc("fail_document_upload", {
      p_document_id: prepared.document_id,
      p_version_id: prepared.version_id,
      p_reason: "No fue posible crear la URL firmada.",
    });
    return { status: "error", message: "No fue posible preparar la carga segura." };
  }
  return {
    status: "success",
    upload: {
      documentId: prepared.document_id,
      versionId: prepared.version_id,
      versionNumber: prepared.version_number,
      bucket: prepared.storage_bucket,
      path: prepared.storage_path,
      token: signed.data.token,
      expiresAt: prepared.upload_expires_at,
    },
  };
}

export async function finalizeDispatchUpload(
  projectId: string,
  documentId: string,
  versionId: string,
) {
  if (![projectId, documentId, versionId].every(validId))
    return { status: "error" as const, message: "Carga inválida." };
  const profile = await requireActiveProfile();
  const context = await getProjectContext(profile.id);
  if (context.status !== "ready" || context.activeProject?.id !== projectId)
    return { status: "error" as const, message: "Proyecto inválido." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("finalize_document_upload", {
    p_document_id: documentId,
    p_version_id: versionId,
  });
  if (error) return { status: "error" as const, message: dispatchError(error.message) };
  revalidatePath("/dispatches");
  return { status: "success" as const };
}

export async function failDispatchUpload(
  projectId: string,
  documentId: string,
  versionId: string,
  reason: string,
) {
  if (![projectId, documentId, versionId].every(validId)) return;
  const profile = await requireActiveProfile();
  const context = await getProjectContext(profile.id);
  if (context.status !== "ready" || context.activeProject?.id !== projectId) return;
  await (await createClient()).rpc("fail_document_upload", {
    p_document_id: documentId,
    p_version_id: versionId,
    p_reason: reason.slice(0, 500),
  });
}

export async function removeDispatchEvidenceAction(projectId: string, documentId: string) {
  if (!validId(projectId) || !validId(documentId) || !(await authorize(projectId, "dispatch.modify")))
    return { status: "error" as const, message: "No tienes permiso para eliminar la evidencia." };
  const supabase = await createClient();
  const document = await supabase
    .from("documents")
    .select("id")
    .eq("id", documentId)
    .eq("project_id", projectId)
    .maybeSingle();
  if (document.error || !document.data) {
    return { status: "error" as const, message: "La evidencia no está disponible en este proyecto. Recarga la página." };
  }
  const { data, error } = await supabase.rpc("remove_dispatch_evidence", {
    p_document_id: documentId,
  });
  if (error) return { status: "error" as const, message: dispatchError(error.message) };
  const objects = Array.isArray(data?.storage_objects) ? data.storage_objects : [];
  const byBucket = new Map<string, string[]>();
  for (const object of objects) {
    if (!object?.bucket || !object?.path) continue;
    const paths = byBucket.get(object.bucket) ?? [];
    paths.push(object.path);
    byBucket.set(object.bucket, paths);
  }
  let storageCleanupPending = false;
  if (byBucket.size) {
    try {
      const admin = createAdminClient();
      for (const [bucket, paths] of byBucket) {
        try {
          const removal = await admin.storage.from(bucket).remove(paths);
          if (removal.error) storageCleanupPending = true;
        } catch {
          storageCleanupPending = true;
        }
      }
    } catch {
      storageCleanupPending = true;
    }
  }
  revalidateDispatch(typeof data?.dispatch_id === "string" ? data.dispatch_id : undefined);
  revalidatePath("/documents");
  return { status: "success" as const, storageCleanupPending };
}

export async function getDocumentDownloadUrl(projectId: string, documentId: string) {
  const profile = await requireActiveProfile();
  const context = await getProjectContext(profile.id);
  if (
    context.status !== "ready" ||
    context.activeProject?.id !== projectId ||
    (!context.permissions.includes("dispatch.view") && !context.permissions.includes("document.view"))
  ) return { status: "error" as const, message: "No tienes acceso a este documento." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("document_versions")
    .select("storage_bucket, storage_path")
    .eq("document_id", documentId)
    .eq("upload_status", "UPLOADED")
    .eq("is_current", true)
    .maybeSingle();
  if (error || !data) return { status: "error" as const, message: "No hay una versión disponible." };
  const signed = await createAdminClient()
    .storage.from(data.storage_bucket)
    .createSignedUrl(data.storage_path, 300);
  if (signed.error || !signed.data)
    return { status: "error" as const, message: "No fue posible crear el enlace seguro." };
  return { status: "success" as const, url: signed.data.signedUrl };
}
