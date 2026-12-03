"use server";

import { revalidatePath } from "next/cache";

import { isPlatformAdmin } from "@/features/platform/queries";
import { createClient } from "@/lib/supabase/server";

import { parseProjectPriceCatalog } from "./parser";
import { productSpecifications } from "./specifications";
import type {
  PriceCatalogActionResult,
  PriceCatalogImportMode,
  PriceCatalogImportResult,
  PriceCatalogKind,
} from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

function textValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

async function authorizeAndValidateProject(companyId: string, projectId: string) {
  if (!UUID.test(companyId) || !UUID.test(projectId)) return null;
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (!userId || !(await isPlatformAdmin(userId))) return null;

  const { data, error } = await supabase
    .from("projects")
    .select("id")
    .eq("id", projectId)
    .eq("company_id", companyId)
    .maybeSingle<{ id: string }>();
  if (error || !data) return null;
  return supabase;
}

function readCatalogKind(formData: FormData): PriceCatalogKind | null {
  const value = textValue(formData, "catalogKind").toUpperCase();
  return value === "PRODUCT" || value === "SERVICE" ? value : null;
}

function readMode(formData: FormData): PriceCatalogImportMode | null {
  const value = textValue(formData, "mode").toUpperCase();
  return value === "REPLACE" || value === "UPDATE" ? value : null;
}

function readFile(formData: FormData) {
  const file = formData.get("file");
  return file instanceof File ? file : null;
}

function catalogPath(companyId: string, projectId: string) {
  return `/platform/companies/${companyId}/projects/${projectId}/catalogs`;
}

export async function previewProjectPriceCatalogAction(
  formData: FormData,
): Promise<PriceCatalogActionResult> {
  const companyId = textValue(formData, "companyId");
  const projectId = textValue(formData, "projectId");
  const catalogKind = readCatalogKind(formData);
  const file = readFile(formData);
  if (!catalogKind || !file) {
    return { status: "error", message: "Selecciona la cotización y un archivo Excel válido." };
  }
  if (!(await authorizeAndValidateProject(companyId, projectId))) {
    return { status: "error", message: "No tienes autorización para administrar esta cotización." };
  }

  try {
    const preview = await parseProjectPriceCatalog(file, catalogKind);
    return { status: "success", ...preview };
  } catch (error) {
    return {
      status: "error",
      message: error instanceof Error ? error.message : "No fue posible validar el archivo.",
    };
  }
}

export async function importProjectPriceCatalogAction(
  formData: FormData,
): Promise<PriceCatalogImportResult> {
  const companyId = textValue(formData, "companyId");
  const projectId = textValue(formData, "projectId");
  const catalogKind = readCatalogKind(formData);
  const mode = readMode(formData);
  const file = readFile(formData);
  if (!catalogKind || !mode || !file) {
    return { status: "error", message: "La solicitud de importación no es válida." };
  }

  const supabase = await authorizeAndValidateProject(companyId, projectId);
  if (!supabase) {
    return { status: "error", message: "No tienes autorización para administrar esta cotización." };
  }

  try {
    // Reparse on the server during confirmation; never trust the client preview.
    const preview = await parseProjectPriceCatalog(file, catalogKind);
    if (preview.errorCount > 0) {
      return { status: "error", message: "Corrige todos los errores del Excel antes de importarlo." };
    }
    const rows = preview.rows.map((row) => ({
      code: row.code,
      ...(catalogKind === "PRODUCT"
        ? { reference: row.reference, ...(row.resistancePsi !== undefined ? { resistance_psi: row.resistancePsi } : {}), ...(row.slump !== undefined ? { slump: row.slump } : {}) }
        : { description: row.description, observations: row.observations, unit_code: row.unitCode }),
      price: row.price,
    }));
    const { data, error } = await supabase.rpc("platform_import_project_price_catalog", {
      p_company_id: companyId,
      p_project_id: projectId,
      p_catalog_type: catalogKind,
      p_mode: mode,
      p_file_name: preview.fileName,
      p_rows: rows,
    });
    if (error) throw error;

    const result = data as {
      inserted_count?: number;
      updated_count?: number;
      total_count?: number;
    } | null;
    const insertedCount = Number(result?.inserted_count ?? 0);
    const updatedCount = Number(result?.updated_count ?? 0);
    const totalCount = Number(result?.total_count ?? 0);
    revalidatePath(catalogPath(companyId, projectId));
    revalidatePath(`/platform/companies/${companyId}`);
    revalidatePath("/reports", "layout");
    return {
      status: "success",
      message: mode === "REPLACE" ? "Cotización reemplazada correctamente." : "Cotización actualizada correctamente.",
      insertedCount,
      updatedCount,
      totalCount,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message.toUpperCase() : "";
    if (message.includes("PERMISSION_DENIED")) {
      return { status: "error", message: "No tienes autorización para administrar esta cotización." };
    }
    if (message.includes("PROJECT_NOT_FOUND")) {
      return { status: "error", message: "El proyecto ya no existe o no pertenece a esta empresa." };
    }
    return { status: "error", message: "No fue posible importar la cotización. No se guardó ningún cambio." };
  }
}

export async function updateProductSpecificationsAction(formData: FormData): Promise<{ status: "success" | "error"; message: string }> {
  const companyId = textValue(formData, "companyId"), projectId = textValue(formData, "projectId"), productId = textValue(formData, "productId");
  const specs = productSpecifications(textValue(formData, "resistancePsi"), textValue(formData, "slump"));
  if (!UUID.test(productId) || specs.error) return { status: "error", message: specs.error || "Producto no válido." };
  const supabase = await authorizeAndValidateProject(companyId, projectId);
  if (!supabase) return { status: "error", message: "No tienes autorización para editar esta cotización." };
  try {
    const { error } = await supabase.rpc("platform_update_product_specifications", {
      p_company_id: companyId, p_project_id: projectId, p_product_id: productId,
      p_resistance_psi: specs.resistancePsi, p_slump: specs.slump,
      p_expected_updated_at: textValue(formData, "updatedAt"),
    });
    if (error) return { status: "error", message: error.message.includes("CATALOG_CONFLICT") ? "El producto cambió. Actualiza la página antes de editarlo." : "No fue posible guardar las especificaciones." };
    revalidatePath(catalogPath(companyId, projectId));
    revalidatePath("/reports", "layout");
  } catch {
    return { status: "error", message: "No fue posible guardar las especificaciones. Inténtalo de nuevo." };
  }
  return { status: "success", message: "Especificaciones guardadas." };
}

type ServiceMutationResult = { status: "success" | "error"; message: string };

const SERVICE_ERRORS: Record<string, string> = {
  CATALOG_CONFLICT: "El servicio cambió. Actualiza la página antes de modificarlo.",
  SERVICE_NOT_FOUND: "El servicio ya no existe en este proyecto.",
  SERVICE_DUPLICATE: "Ya existe un servicio con ese código y esas observaciones.",
  SERVICE_CODE_REQUIRED: "El código es obligatorio.",
  SERVICE_DESCRIPTION_REQUIRED: "Ingresa un código o una descripción.",
  SERVICE_UNIT_INVALID: "La UM no es válida: usa hasta 40 caracteres en una sola línea, o déjala vacía.",
  SERVICE_PRICE_INVALID: "El precio debe ser un número mayor o igual a cero, con hasta 4 decimales.",
  SERVICE_INVALID: "Revisa el código, la descripción y las observaciones (máximo 120, 500 y 500 caracteres).",
  PERMISSION_DENIED: "No tienes autorización para administrar esta cotización.",
};

function serviceError(error: { message: string }, fallback: string): ServiceMutationResult {
  const code = Object.keys(SERVICE_ERRORS).find((key) => error.message.toUpperCase().includes(key));
  return { status: "error", message: code ? SERVICE_ERRORS[code] : fallback };
}

/** Edits one catalog service. Guide lines keep their own stored code, description and price. */
export async function updateServicePriceAction(formData: FormData): Promise<ServiceMutationResult> {
  const companyId = textValue(formData, "companyId"), projectId = textValue(formData, "projectId"), serviceId = textValue(formData, "serviceId");
  const price = textValue(formData, "price").replace(",", ".");
  if (!UUID.test(serviceId)) return { status: "error", message: "Servicio no válido." };
  if (!/^(?:0|[1-9]\d{0,13})(?:\.\d{1,4})?$/u.test(price)) return { status: "error", message: SERVICE_ERRORS.SERVICE_PRICE_INVALID };
  const supabase = await authorizeAndValidateProject(companyId, projectId);
  if (!supabase) return { status: "error", message: "No tienes autorización para editar esta cotización." };
  try {
    const { error } = await supabase.rpc("platform_update_project_service_price", {
      p_company_id: companyId, p_project_id: projectId, p_service_id: serviceId,
      p_code: textValue(formData, "code"), p_description: textValue(formData, "description"),
      p_observations: textValue(formData, "observations"), p_unit_code: textValue(formData, "unitCode"),
      p_price: price, p_expected_updated_at: textValue(formData, "updatedAt"),
    });
    if (error) return serviceError(error, "No fue posible guardar el servicio.");
    revalidatePath(catalogPath(companyId, projectId));
  } catch {
    return { status: "error", message: "No fue posible guardar el servicio. Inténtalo de nuevo." };
  }
  return { status: "success", message: "Servicio actualizado." };
}

/** Deletes one catalog service; guide lines that used it keep their data and are only unlinked. */
export async function deleteServicePriceAction(formData: FormData): Promise<ServiceMutationResult> {
  const companyId = textValue(formData, "companyId"), projectId = textValue(formData, "projectId"), serviceId = textValue(formData, "serviceId");
  if (!UUID.test(serviceId)) return { status: "error", message: "Servicio no válido." };
  const supabase = await authorizeAndValidateProject(companyId, projectId);
  if (!supabase) return { status: "error", message: "No tienes autorización para eliminar servicios de esta cotización." };
  try {
    const { error } = await supabase.rpc("platform_delete_project_service_price", {
      p_company_id: companyId, p_project_id: projectId, p_service_id: serviceId,
      p_expected_updated_at: textValue(formData, "updatedAt"),
    });
    if (error) return serviceError(error, "No fue posible eliminar el servicio.");
    revalidatePath(catalogPath(companyId, projectId));
  } catch {
    return { status: "error", message: "No fue posible eliminar el servicio. Inténtalo de nuevo." };
  }
  return { status: "success", message: "Servicio eliminado." };
}
