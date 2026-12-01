"use client";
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
  const toggle = (key: string, checked: boolean) => selection && onElement(encodeCastingSelection({
    area: selection.area, elements: checked ? [...selection.elements, key] : selection.elements.filter((item) => item !== key),
  }));
  return <section className="min-w-0 space-y-4 rounded-xl border border-border bg-muted/20 p-4" aria-labelledby="guide-resident-heading">
    <div><h3 id="guide-resident-heading" className="font-semibold">Registro del residente</h3><p className="mt-1 text-xs text-foreground-muted">Completa estos datos para esta guía.</p></div>
    <div className={`grid min-w-0 items-end gap-4 ${showLaboratory ? "sm:grid-cols-2" : ""}`}>
      <div><label className="form-label" htmlFor="guide-casting-element">Área a fundir *</label><select id="guide-casting-element" className="form-input" required disabled={disabled} value={selection?.area ?? ""} onChange={(event) => onElement(event.target.value ? encodeCastingSelection({ area: event.target.value as CastingArea, elements: [] }) : "")}><option value="">Selecciona</option>{Object.entries(CASTING_AREAS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div>
      {showLaboratory && (laboratory === null ? <div><label className="form-label" htmlFor="guide-laboratory-applied">Se aplicó laboratorio *</label><select id="guide-laboratory-applied" name="laboratoryApplied" required value="" disabled={disabled} onChange={(event) => onLaboratory(event.target.value === "on")} className="form-input"><option value="">Sin registrar</option><option value="on">Sí</option><option value="no">No</option></select></div> : <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border bg-surface px-3 py-3 text-sm"><input id="guide-laboratory-applied" name="laboratoryApplied" type="checkbox" checked={laboratory} disabled={disabled} onChange={(event) => onLaboratory(event.target.checked)} className="size-4 shrink-0 accent-success" />Se aplicó laboratorio</label>)}
    </div>
    <input type="hidden" name="castingElement" value={element} />
    {selection && areaElements.length > 0 && <fieldset className="min-w-0" disabled={disabled}>
      <legend className="form-label">Elementos de {CASTING_AREAS[selection.area].toLowerCase()} *</legend>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {areaElements.map(([key, label]) => <label key={key} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border bg-surface px-3 py-2 text-sm">
          <input type="checkbox" checked={selection.elements.includes(key)} onChange={(event) => toggle(key, event.target.checked)} className="size-4 shrink-0 accent-success" />{label}
        </label>)}
      </div>
      {selection.elements.length === 0 && <p className="mt-2 text-xs text-foreground-muted">Marca al menos un elemento.</p>}
    </fieldset>}
    {selection && <div className="min-w-0">
      <label className="form-label" htmlFor="guide-casting-element-observations">Observaciones Área a fundir</label>
      <textarea id="guide-casting-element-observations" name="castingElementObservations" rows={3} maxLength={4000}
        className="form-input min-w-0 resize-y disabled:bg-muted" value={elementObservations} disabled={disabled}
        onChange={(event) => onElementObservations(event.target.value)} />
    </div>}
  </section>;
}
