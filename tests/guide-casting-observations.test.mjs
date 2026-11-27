import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as castingElements from "../src/features/dispatches/casting-elements.ts";
import { emptyGuideDetails, validateGuideDetails } from "../src/features/dispatches/guide-details.ts";

const source = await readFile(new URL("../src/features/dispatches/components/guide-resident-fields.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
const exports = {}, jsx = (type, props) => ({ type, props });
runInNewContext(compiled, { exports, require: (name) => name === "react/jsx-runtime" ? { jsx, jsxs: jsx } : castingElements });
const nodes = (node) => !node || typeof node !== "object" ? [] : Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children)];
const render = (props) => nodes(exports.GuideResidentFields({ element: "", elementObservations: "", laboratory: false, disabled: false, onElement() {}, onElementObservations() {}, onLaboratory() {}, ...props }));

test("las observaciones solo aparecen debajo del selector al elegir un área válida", () => {
  for (const element of ["", "INVALID", "PILES_AND_COLUMNS"]) assert.ok(!render({ element }).some((node) => node.type === "textarea"));
  for (const element of ["FOUNDATION", "FOUNDATION:PILES,FOOTING", "PRIMARY_STRUCTURE:COLUMNS", "SECONDARY_STRUCTURE"]) {
    const tree = render({ element });
    const fieldIndex = tree.findIndex((node) => node.type === "textarea");
    assert.ok(fieldIndex > tree.findIndex((node) => node.props?.id === "guide-casting-element"));
    const field = tree[fieldIndex];
    assert.equal(field.props.required, undefined);
    assert.equal(field.props.maxLength, 4000);
    assert.equal(field.props.rows, 3);
    assert.ok(tree.some((node) => node.type === "label" && node.props.htmlFor === field.props.id && node.props.children === "Observaciones Área a fundir"));
  }
});

test("conserva notas multilínea, permite editarlas y respeta solo lectura y guías sin laboratorio", () => {
  let entered;
  const value = "Columnas del eje A\nFundir hasta nivel 2.";
  for (const disabled of [false, true]) {
    const tree = render({ element: "PRIMARY_STRUCTURE:COLUMNS", elementObservations: value, disabled, showLaboratory: false, onElementObservations: (next) => { entered = next; } });
    const field = tree.find((node) => node.type === "textarea");
    assert.equal(field.props.value, value);
    assert.equal(field.props.disabled, disabled);
    assert.ok(!tree.some((node) => node.props?.id === "guide-laboratory-applied"));
    if (!disabled) field.props.onChange({ target: { value: "Pilotes pendientes" } });
  }
  assert.equal(entered, "Pilotes pendientes");
});

test("el campo es opcional en datos históricos y admite hasta 4000 caracteres sin mezclar observaciones", () => {
  const details = { ...emptyGuideDetails(), observations: "Nota general", castingElementObservations: "x".repeat(4000) };
  assert.equal(validateGuideDetails(details), null);
  for (const value of [null, false, 42, "x".repeat(4001)]) assert.ok(validateGuideDetails({ ...details, castingElementObservations: value }));
  delete details.castingElementObservations;
  assert.equal(validateGuideDetails(details), null);
  assert.equal(details.observations, "Nota general");
  assert.equal(emptyGuideDetails().castingElementObservations, "");
});

test("Área a fundir habilita Elemento a fundir con el contenido del área elegida, incluida Zapata", () => {
  let emitted;
  const onElement = (value) => { emitted = value; };
  const area = (tree) => tree.find((node) => node.props?.id === "guide-casting-element");
  const item = (tree) => tree.find((node) => node.props?.id === "guide-casting-area-element");
  const options = (select) => [select.props.children].flat(Infinity).filter((node) => node?.type === "option" && node.props.value).map((node) => node.props.children);
  const empty = render({ onElement });
  assert.deepEqual(options(area(empty)), ["Cimentación", "Estructura principal", "Estructura secundaria"]);
  assert.equal(item(empty).props.disabled, true);
  assert.deepEqual(options(item(empty)), []);
  area(empty).props.onChange({ target: { value: "FOUNDATION" } });
  assert.equal(emitted, "FOUNDATION");
  const foundation = render({ element: "FOUNDATION", onElement });
  assert.equal(item(foundation).props.disabled, false);
  assert.equal(item(foundation).props.required, true);
  assert.deepEqual(options(item(foundation)), ["Pilotes", "Capiteles", "Viga conectora", "Zapata", "Cimiento corrido", "Solera de humedad"]);
  item(foundation).props.onChange({ target: { value: "FOOTING" } });
  assert.equal(emitted, "FOUNDATION:FOOTING");
  const footing = render({ element: "FOUNDATION:FOOTING", onElement });
  assert.equal(item(footing).props.value, "FOOTING");
  area(footing).props.onChange({ target: { value: "PRIMARY_STRUCTURE" } });
  assert.equal(emitted, "PRIMARY_STRUCTURE", "cambiar de área limpia el elemento");
  assert.deepEqual(options(item(render({ element: "PRIMARY_STRUCTURE" }))), ["Columnas", "Vigas/Losa", "Losa", "Gradas", "Capiteles", "Cisterna", "Contrapiso", "Base - relleno", "Algún otro elemento"]);
  const secondary = item(render({ element: "SECONDARY_STRUCTURE" }));
  assert.equal(secondary.props.disabled, true);
  assert.equal(secondary.props.required, false);
  assert.equal(item(render({ element: "FOUNDATION:PILES", disabled: true })).props.disabled, true);
  assert.equal(render({ element: "FOUNDATION:FOOTING" }).find((node) => node.props?.name === "castingElement").props.value, "FOUNDATION:FOOTING");
});

test("códigos de área: validación, etiquetas, migración de valores históricos y filtros", () => {
  const c = castingElements;
  assert.equal(c.isCompleteCastingSelection("FOUNDATION"), false);
  assert.equal(c.isCompleteCastingSelection("FOUNDATION:FOOTING"), true);
  assert.equal(c.isCompleteCastingSelection("SECONDARY_STRUCTURE"), true);
  assert.equal(c.isCompleteCastingSelection("PRIMARY_STRUCTURE:PILES"), false);
  assert.equal(c.isCompleteCastingSelection("PILES"), false);
  assert.equal(c.isStorableCastingElement("PILES_AND_COLUMNS"), true);
  assert.equal(c.isStorableCastingElement("FOUNDATION"), false);
  assert.equal(c.normalizeCastingElement("foundation:footing,piles,piles"), "FOUNDATION:PILES,FOOTING");
  assert.equal(c.castingElementLabel("FOUNDATION:PILES,FOOTING"), "Cimentación: Pilotes, Zapata");
  assert.equal(c.castingElementLabel("PRIMARY_STRUCTURE:BEAMS_SLAB"), "Estructura principal: Vigas/Losa");
  assert.equal(c.castingElementLabel("SECONDARY_STRUCTURE"), "Estructura secundaria");
  assert.equal(c.castingElementLabel("PILES_AND_COLUMNS"), "Pilotes y columnas");
  assert.equal(c.editableCastingElement("PILES"), "FOUNDATION:PILES");
  assert.equal(c.editableCastingElement("COLUMNS"), "PRIMARY_STRUCTURE:COLUMNS");
  assert.equal(c.editableCastingElement("PILES_AND_COLUMNS"), "");
  assert.deepEqual(c.castingElementAreas("PILES_AND_COLUMNS"), ["FOUNDATION", "PRIMARY_STRUCTURE"]);
  assert.deepEqual(c.castingElementAreas("PRIMARY_STRUCTURE:OTHER_ELEMENT"), ["PRIMARY_STRUCTURE"]);
  assert.equal(c.normalizeCastingArea("PILES"), "FOUNDATION");
  for (const legacy of ["SLAB", "STAIRS", "CAPITALS", "CISTERN", "SUBFLOOR", "BASE_FILL"]) {
    assert.equal(c.isStorableCastingElement(legacy), true);
    assert.equal(c.editableCastingElement(legacy), `PRIMARY_STRUCTURE:${legacy}`);
    assert.deepEqual(c.castingElementAreas(legacy), ["PRIMARY_STRUCTURE"]);
    assert.equal(c.normalizeProgrammingCastingElement(legacy), legacy);
  }
  assert.equal(c.castingElementLabel("SLAB"), "Losa");
  assert.equal(c.castingElementLabel("PRIMARY_STRUCTURE:STAIRS,BASE_FILL"), "Estructura principal: Gradas, Base - relleno");
  assert.equal(c.normalizeProgrammingCastingElement("Pilotes y columnas"), "PILES_AND_COLUMNS");
  assert.equal(c.normalizeProgrammingCastingElement("FOUNDATION:PILES"), null);
});
