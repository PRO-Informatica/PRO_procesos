"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

export type OpcionSeleccion = { valor: string; etiqueta: string };

/**
 * Lista desplegable que permite marcar varias opciones con casillas.
 * Muestra las opciones elegidas en el botón, se cierra al tocar fuera o con Esc
 * y, si es requerida, impide enviar el formulario sin al menos una opción.
 */
export function SeleccionMultiple({
  id,
  opciones,
  seleccionados,
  textoVacio,
  deshabilitado = false,
  requerido = false,
  mensajeRequerido = "Selecciona al menos una opción.",
  onCambiar,
}: {
  id: string;
  opciones: OpcionSeleccion[];
  seleccionados: string[];
  textoVacio: string;
  deshabilitado?: boolean;
  requerido?: boolean;
  mensajeRequerido?: string;
  onCambiar: (valores: string[]) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const contenedorRef = useRef<HTMLDivElement>(null);
  const botonRef = useRef<HTMLButtonElement>(null);
  const validacionRef = useRef<HTMLInputElement>(null);
  const idPanel = useId();

  const visible = abierto && !deshabilitado;
  const elegidas = opciones.filter((opcion) => seleccionados.includes(opcion.valor));
  const resumen = elegidas.map((opcion) => opcion.etiqueta).join(", ");
  const faltaSeleccion = requerido && !deshabilitado && elegidas.length === 0;

  useEffect(() => {
    validacionRef.current?.setCustomValidity(faltaSeleccion ? mensajeRequerido : "");
  }, [faltaSeleccion, mensajeRequerido]);

  useEffect(() => {
    if (!visible) return;
    const alTocarFuera = (evento: PointerEvent) => {
      if (!contenedorRef.current?.contains(evento.target as Node)) setAbierto(false);
    };
    document.addEventListener("pointerdown", alTocarFuera);
    return () => document.removeEventListener("pointerdown", alTocarFuera);
  }, [visible]);

  const alternar = (valor: string) =>
    onCambiar(seleccionados.includes(valor) ? seleccionados.filter((item) => item !== valor) : [...seleccionados, valor]);

  return (
    <div
      ref={contenedorRef}
      className="relative min-w-0"
      onKeyDown={(evento) => {
        if (evento.key !== "Escape" || !visible) return;
        // Esc cierra solo la lista, no el diálogo que la contiene.
        evento.stopPropagation();
        setAbierto(false);
        botonRef.current?.focus();
      }}
    >
      <button
        ref={botonRef}
        id={id}
        type="button"
        aria-expanded={visible}
        aria-controls={visible ? idPanel : undefined}
        disabled={deshabilitado}
        onClick={() => setAbierto((actual) => !actual)}
        className="form-input flex items-center justify-between gap-2 text-left disabled:cursor-not-allowed disabled:bg-muted"
      >
        <span className={`min-w-0 truncate ${resumen ? "" : "text-foreground-muted"}`} title={resumen || undefined}>
          {resumen || textoVacio}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`size-4 shrink-0 text-foreground-muted transition-transform ${visible ? "rotate-180" : ""}`}
        />
      </button>
      {/* Campo invisible para la validación del navegador; el aviso aparece debajo del botón. */}
      <input
        ref={validacionRef}
        tabIndex={-1}
        aria-hidden="true"
        value={resumen}
        onChange={() => undefined}
        onInvalid={() => setAbierto(true)}
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px opacity-0"
      />
      {visible && (
        <div
          id={idPanel}
          role="group"
          aria-labelledby={id}
          className="absolute inset-x-0 top-full z-30 mt-1 max-h-[min(18rem,45dvh)] overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface p-1 shadow-lg"
        >
          {opciones.map((opcion) => (
            <label
              key={opcion.valor}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-muted"
            >
              <input
                type="checkbox"
                className="size-4 shrink-0 accent-brand"
                checked={seleccionados.includes(opcion.valor)}
                onChange={() => alternar(opcion.valor)}
              />
              {opcion.etiqueta}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
