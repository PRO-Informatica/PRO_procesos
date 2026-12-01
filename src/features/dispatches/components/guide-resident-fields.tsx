"use client";
import { ChevronDown, ChevronRight } from "lucide-react";
import { CASTING_AREA_ELEMENTS, CASTING_AREAS, encodeCastingSelection, parseCastingSelection, type CastingArea } from "../casting-elements";

export function GuideResidentFields({ element, elementObservations, laboratory, showLaboratory = true, disabled, onElement, onElementObservations, onLaboratory }: {
  element: string; laboratory: boolean | null; disabled: boolean;
  elementObservations: string;
  showLaboratory?: boolean;
  onElement: (value: string) => void; onLaboratory: (value: boolean) => void;
  onElementObservations: (value: string) => void;
}) {
  const selection = parseCastingSelection(element);
  const areaElements = selection ? Object.entries(CASTING_AREA_ELEMENTS[selection.area]) : [];
  const toggle = (key: string) => selection && onElement(encodeCastingSelection({
    area: selection.area,
    elements: selection.elements.includes(key) ? selection.elements.filter((item) => item !== key) : [...selection.elements, key],
  }));
  const chooseArea = (area: CastingArea) => { if (selection?.area !== area) onElement(encodeCastingSelection({ area, elements: [] })); };
  return <section className="min-w-0 space-y-4 rounded-xl border border-border bg-muted/20 p-4" aria-labelledby="guide-resident-heading">
    <div><h3 id="guide-resident-heading" className="font-semibold">Registro del residente</h3><p className="mt-1 text-xs text-foreground-muted">Completa estos datos para esta guía.</p></div>
    <div className={`grid min-w-0 items-start gap-4 ${showLaboratory ? "sm:grid-cols-2" : ""}`}>
      <div className="min-w-0">
        <p id="guide-casting-element-label" className="form-label">Área a fundir *</p>
        <div id="guide-casting-element" role="group" aria-labelledby="guide-casting-element-label" className="overflow-hidden rounded-lg border border-border bg-surface">
          {(Object.entries(CASTING_AREAS) as [CastingArea, string][]).map(([area, label]) => {
            const open = selection?.area === area;
            const items = Object.entries(CASTING_AREA_ELEMENTS[area]);
            return <div key={area} className="border-b border-border last:border-b-0">
              <button type="button" data-area={area} aria-expanded={open} disabled={disabled} onClick={() => chooseArea(area)}
                className={`flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm font-semibold transition-colors disabled:cursor-not-allowed ${open ? "bg-brand text-white" : "text-foreground-muted hover:bg-muted hover:text-foreground"}`}>
                {label}
                {open ? <ChevronDown className="size-4 shrink-0" aria-hidden /> : <ChevronRight className="size-4 shrink-0 opacity-50" aria-hidden />}
              </button>
              {open && items.length > 0 && <ul className="ml-6 my-2 border-l-2 border-border py-1" aria-label={`Elementos de ${label.toLowerCase()}`}>
                {items.map(([key, itemLabel]) => {
                  const checked = selection.elements.includes(key);
                  return <li key={key}>
                    <button type="button" data-element={key} aria-pressed={checked} disabled={disabled} onClick={() => toggle(key)}
                      className={`relative flex min-h-9 w-full items-center py-1.5 pl-6 pr-3 text-left text-sm transition-colors disabled:cursor-not-allowed ${checked ? "font-semibold text-foreground" : "text-foreground-muted hover:text-foreground"}`}>
                      {checked && <ChevronRight className="absolute -left-3 size-4 text-brand" strokeWidth={3} aria-hidden />}
                      {itemLabel}
                    </button>
                  </li>;
                })}
              </ul>}
              {open && items.length > 0 && selection.elements.length === 0 && <p className="mb-2 ml-6 pl-6 text-xs text-foreground-muted">Marca al menos un elemento.</p>}
            </div>;
          })}
        </div>
      </div>
      {showLaboratory && (laboratory === null ? <div><label className="form-label" htmlFor="guide-laboratory-applied">Se aplicó laboratorio *</label><select id="guide-laboratory-applied" name="laboratoryApplied" required value="" disabled={disabled} onChange={(event) => onLaboratory(event.target.value === "on")} className="form-input"><option value="">Sin registrar</option><option value="on">Sí</option><option value="no">No</option></select></div> : <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border bg-surface px-3 py-3 text-sm"><input id="guide-laboratory-applied" name="laboratoryApplied" type="checkbox" checked={laboratory} disabled={disabled} onChange={(event) => onLaboratory(event.target.checked)} className="size-4 shrink-0 accent-success" />Se aplicó laboratorio</label>)}
    </div>
    <input type="hidden" name="castingElement" value={element} />
    {selection && <div className="min-w-0">
      <label className="form-label" htmlFor="guide-casting-element-observations">Observaciones Área a fundir</label>
      <textarea id="guide-casting-element-observations" name="castingElementObservations" rows={3} maxLength={4000}
        className="form-input min-w-0 resize-y disabled:bg-muted" value={elementObservations} disabled={disabled}
        onChange={(event) => onElementObservations(event.target.value)} />
    </div>}
  </section>;
}
