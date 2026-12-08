"use client";
import { SeleccionMultiple } from "@/components/forms/seleccion-multiple";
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
  const hasElements = areaElements.length > 0;
  const chooseArea = (area: string) => onElement(area ? encodeCastingSelection({ area: area as CastingArea, elements: [] }) : "");
  // Con un mismo camión se pueden fundir varios elementos del área elegida.
  const chooseElements = (keys: string[]) => selection && onElement(encodeCastingSelection({ area: selection.area, elements: keys }));
  return <section className="min-w-0 space-y-4 rounded-xl border border-border bg-muted/20 p-4" aria-labelledby="guide-resident-heading">
    <div><h3 id="guide-resident-heading" className="font-semibold">Registro del residente</h3><p className="mt-1 text-xs text-foreground-muted">Completa estos datos para esta guía.</p></div>
    <div className={`grid min-w-0 items-end gap-4 sm:grid-cols-2 ${showLaboratory ? "lg:grid-cols-3" : ""}`}>
      <div className="min-w-0"><label className="form-label" htmlFor="guide-casting-element">Área a fundir *</label>
        <select id="guide-casting-element" className="form-input" required disabled={disabled} value={selection?.area ?? ""} onChange={(event) => chooseArea(event.target.value)}>
          <option value="">Selecciona</option>
          {Object.entries(CASTING_AREAS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </div>
      <div className="min-w-0"><label className="form-label" htmlFor="guide-casting-area-element">Elemento a fundir{hasElements ? " *" : ""}</label>
        <SeleccionMultiple id="guide-casting-area-element" opciones={areaElements.map(([valor, etiqueta]) => ({ valor, etiqueta }))}
          seleccionados={selection?.elements ?? []} deshabilitado={disabled || !hasElements} requerido={hasElements}
          textoVacio={!selection ? "Primero elige el área" : hasElements ? "Selecciona uno o varios" : "No aplica"}
          mensajeRequerido="Selecciona al menos un elemento a fundir." onCambiar={chooseElements} />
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
