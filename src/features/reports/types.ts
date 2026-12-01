import type { ServiceReconciliationSummary } from "@/features/invoices/service-reconciliation";

export type GuideReportFilters = {
  projectId?: string;
  supplierId?: string;
  userId?: string;
  orderNumber?: string;
  batchId?: string;
  dispatchStatus?: string;
  programmingStatus?: string;
  castingElement?: string;
  reconciliationStatus?: string;
  billingStatus?: "reconciled" | "pending";
  withIncidents?: "yes" | "no";
  dateFrom: string;
  dateTo: string;
};

export type ReportOption = { value: string; label: string };

export type ReportInvoice = {
  id: string;
  type: "PRODUCT" | "SERVICE";
  number: string;
  date: string;
  status: string;
  subtotal: number;
  total: number;
  currency: string;
  orderNumber: string | null;
  pcaOriginal: string | null;
  invoicedQuantity: number | null;
  unitCode: string | null;
  documentId: string | null;
  fileName: string | null;
  extractionStatus: string | null;
  supplierLegalName: string | null;
  supplierTaxId: string | null;
  billingLegalName: string | null;
  billingTaxId: string | null;
};

export type GuideReportRow = {
  dispatchId: string;
  dispatchCode: string;
  projectId: string;
  projectName: string;
  projectCode: string;
  projectBillingLegalName: string | null;
  companyName: string;
  timezone: string;
  supplierId: string;
  supplierName: string;
  programmingCode: string;
  scheduledAt: string;
  orderNumber: string | null;
  batchId: string | null;
  batchCode: string | null;
  guideCount: number;
  castingElements: string[];
  castingAreas: string[];
  castingElementLabel: string;
  trucks: string[];
  laboratoryLabel: string;
  documentedQuantity: number;
  unitCode: string;
  receivedQuantity: number;
  physicalResult: string;
  dispatchStatus: string;
  billingComplete: boolean;
  registeredById: string;
  registeredByName: string;
  completedById: string | null;
  completedByName: string | null;
  createdAt: string;
  incidentCount: number;
  documentCount: number;
  orderStatus: string;
  reinvoicingRequired: boolean;
  reconciliationStatus: string;
  serviceReconciliation: ServiceReconciliationSummary | null;
  productInvoicedQuantity: number;
  difference: number;
  invoiceCount: number;
  productInvoice: ReportInvoice | null;
  serviceInvoice: ReportInvoice | null;
};

export type DispatchReportSummary = Pick<GuideReportRow,
  "dispatchId" | "dispatchCode" | "projectId" | "projectName" | "companyName" | "supplierName" |
  "programmingCode" | "scheduledAt" | "timezone" | "orderNumber" | "batchCode" |
  "receivedQuantity" | "unitCode" | "guideCount" | "incidentCount" |
  "castingElements" | "castingAreas" | "castingElementLabel" | "trucks" | "laboratoryLabel" |
  "completedByName" | "dispatchStatus" | "physicalResult" | "billingComplete" | "reconciliationStatus" | "serviceReconciliation" | "difference"
> & {
  productInvoice: Pick<ReportInvoice, "number" | "total" | "currency" | "extractionStatus"> | null;
  serviceInvoice: Pick<ReportInvoice, "number" | "total" | "currency" | "extractionStatus"> | null;
};

export type ProgrammingReportItem = {
  id: string;
  code: string;
  projectId: string;
  projectName: string;
  projectCode: string;
  projectBillingLegalName: string | null;
  companyName: string;
  timezone: string;
  supplierId: string;
  supplierName: string;
  scheduledAt: string;
  requestedQuantity: number;
  confirmedQuantity: number | null;
  unitCode: string;
  status: string;
  createdById: string;
  castingElementLabel: string;
  createdByName: string;
  dispatches: GuideReportRow[];
};

export type GuideReportData = {
  rows: GuideReportRow[];
  programming: ProgrammingReportItem[];
  filters: {
    projects: ReportOption[];
    suppliers: ReportOption[];
    users: ReportOption[];
    batches: ReportOption[];
  };
};
