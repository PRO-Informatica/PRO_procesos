import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const fuente = await readFile(new URL("../src/components/forms/seleccion-multiple.tsx", import.meta.url), "utf8");
const compilado = ts.transpileModule(fuente, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;

// React simulado: permite fijar el estado "abierto" y registrar efectos sin un navegador.
function cargar({ abierto = false } = {}) {
  const efectos = [];
  const cambiosDeEstado = [];
  const react = {
    useState: (inicial) => [abierto ?? inicial, (valor) => cambiosDeEstado.push(valor)],
    useEffect: (efecto) => efectos.push(efecto),
    useRef: () => ({ current: null }),
    useId: () => "panel",
  };
  const jsx = (type, props) => ({ type, props });
  const modulos = { react, "react/jsx-runtime": { jsx, jsxs: jsx }, "lucide-react": { ChevronDown: "ChevronDown" } };
  const exports = {};
  runInNewContext(compilado, { exports, require: (nombre) => modulos[nombre], document: {} });
  return { SeleccionMultiple: exports.SeleccionMultiple, efectos, cambiosDeEstado };
}

const nodos = (nodo) => !nodo || typeof nodo !== "object" ? [] : Array.isArray(nodo) ? nodo.flatMap(nodos) : [nodo, ...nodos(nodo.props?.children)];
const OPCIONES = [{ valor: "PILES", etiqueta: "Pilotes" }, { valor: "FOOTING", etiqueta: "Zapata" }, { valor: "MOISTURE_SILL", etiqueta: "Solera de humedad" }];
const base = { id: "campo", opciones: OPCIONES, seleccionados: [], textoVacio: "Selecciona uno o varios", onCambiar() {} };
const boton = (arbol) => arbol.find((nodo) => nodo.type === "button");
const casillas = (arbol) => arbol.filter((nodo) => nodo.type === "input" && nodo.props.type === "checkbox");
const validacion = (arbol) => arbol.find((nodo) => nodo.type === "input" && nodo.props.type !== "checkbox");

test("el botón resume las opciones elegidas en el orden de la lista o muestra el texto vacío", () => {
  const { SeleccionMultiple } = cargar();
  const vacio = nodos(SeleccionMultiple(base));
  assert.equal(boton(vacio).props.id, "campo");
  assert.equal(boton(vacio).props.type, "button");
  assert.ok(nodos(boton(vacio).props.children).some((nodo) => nodo.props?.children === "Selecciona uno o varios"));
  const elegido = nodos(SeleccionMultiple({ ...base, seleccionados: ["MOISTURE_SILL", "PILES"] }));
  assert.ok(nodos(boton(elegido).props.children).some((nodo) => nodo.props?.children === "Pilotes, Solera de humedad"));
});

test("cerrada no muestra casillas; abierta permite marcar y desmarcar varias", () => {
  assert.equal(casillas(nodos(cargar().SeleccionMultiple(base))).length, 0);
  assert.equal(boton(nodos(cargar().SeleccionMultiple(base))).props["aria-expanded"], false);
  let valores;
  const { SeleccionMultiple } = cargar({ abierto: true });
  const arbol = nodos(SeleccionMultiple({ ...base, seleccionados: ["PILES"], onCambiar: (nuevos) => { valores = [...nuevos]; } }));
  assert.equal(boton(arbol).props["aria-expanded"], true);
  const marcas = casillas(arbol);
  assert.deepEqual([...marcas.map((casilla) => casilla.props.checked)], [true, false, false]);
  marcas[2].props.onChange();
  assert.deepEqual(valores, ["PILES", "MOISTURE_SILL"]);
  marcas[0].props.onChange();
  assert.deepEqual(valores, []);
});

test("deshabilitada no se abre aunque el estado diga abierto", () => {
  const { SeleccionMultiple } = cargar({ abierto: true });
  const arbol = nodos(SeleccionMultiple({ ...base, deshabilitado: true }));
  assert.equal(boton(arbol).props.disabled, true);
  assert.equal(boton(arbol).props["aria-expanded"], false);
  assert.equal(casillas(arbol).length, 0);
});

test("si es requerida, sin selección bloquea el envío con un mensaje en español", () => {
  const verificar = ({ requerido, deshabilitado = false, seleccionados }) => {
    const { SeleccionMultiple, efectos } = cargar();
    const arbol = nodos(SeleccionMultiple({ ...base, requerido, deshabilitado, seleccionados, mensajeRequerido: "Selecciona al menos un elemento a fundir." }));
    const campo = validacion(arbol);
    let mensaje;
    // El primer efecto fija la validación del campo invisible.
    campo.props.ref.current = { setCustomValidity: (texto) => { mensaje = texto; } };
    efectos[0]();
    return { mensaje, campo };
  };
  assert.equal(verificar({ requerido: true, seleccionados: [] }).mensaje, "Selecciona al menos un elemento a fundir.");
  assert.equal(verificar({ requerido: true, seleccionados: ["PILES"] }).mensaje, "");
  assert.equal(verificar({ requerido: false, seleccionados: [] }).mensaje, "");
  assert.equal(verificar({ requerido: true, deshabilitado: true, seleccionados: [] }).mensaje, "");
  const { campo } = verificar({ requerido: true, seleccionados: [] });
  assert.equal(campo.props.tabIndex, -1);
  assert.equal(campo.props["aria-hidden"], "true");
});

test("Esc cierra solo la lista y no el diálogo que la contiene", () => {
  const { SeleccionMultiple, cambiosDeEstado } = cargar({ abierto: true });
  const contenedor = SeleccionMultiple(base);
  let detenido = false;
  contenedor.props.onKeyDown({ key: "Escape", stopPropagation: () => { detenido = true; } });
  assert.equal(detenido, true);
  assert.deepEqual(cambiosDeEstado, [false]);
});
