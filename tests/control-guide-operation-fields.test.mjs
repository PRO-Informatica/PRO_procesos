import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as guideDetails from "../src/features/dispatches/guide-details.ts";
import * as classifier from "../src/features/vision-ocr/template-classifier.ts";

const source = await readFile(new URL("../src/features/vision-ocr/components/guide-ocr-review.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
const exports = {}, jsx = (type, props) => ({ type, props });
const imports = {
  "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" }, "lucide-react": { Trash2: "Icon" },
  "@/components/ui/icon-button": { IconButton: "IconButton" }, "../guide-draft": guideDetails, "../template-classifier": classifier,
};
runInNewContext(compiled, { exports, require: (name) => { assert.ok(Object.hasOwn(imports, name), name); return imports[name]; } });
const nodes = (node) => !node || typeof node !== "object" ? [] : Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children)];
const text = (node) => [node.props.children].flat(Infinity).filter((child) => typeof child === "string").join("");
const render = (documentType, changes = {}) => {
  const calls = [];
  const tree = nodes(exports.GuideOcrReview({ value: { ...guideDetails.emptyGuideDetails(), documentType, ...changes }, disabled: false,
    onChange: (key, value) => calls.push([key, value]), number: null, date: null, arrival: null, departure: null, lines: null, timeHint: null }));
  return { tree, calls };
};

test("control de operación: «Hora de llegada de equipo» reemplaza al camión en Horarios de operación", () => {
  for (const type of ["MIXTO_OPERATION", "PANEXUS_OPERATION"]) {
    const { tree, calls } = render(type, { truck: "0183" });
    assert.ok(tree.some((node) => node.type === "h4" && text(node) === "Horarios de operación"));
    assert.ok(!tree.some((node) => node.props?.id === "guide-field-truck"), "sin campo Camión");
    const input = tree.find((node) => node.props?.id === "guide-field-equipmentArrivalTime");
    assert.equal(input.type, "input"); assert.equal(input.props.type, "time"); assert.equal(input.props.value, "");
    assert.ok(tree.some((node) => node.type === "label" && node.props.htmlFor === input.props.id && text(node) === "Hora de llegada de equipo"));
    input.props.onChange({ target: { value: "07:45" } });
    assert.deepEqual(calls, [["equipmentArrivalTime", "07:45"]]);
  }
  // Older control drafts without the field still render an empty controlled input.
  const { tree } = render("MIXTO_OPERATION", { equipmentArrivalTime: undefined });
  assert.equal(tree.find((node) => node.props?.id === "guide-field-equipmentArrivalTime").props.value, "");
});

test("guía de despacho conserva Camión y horarios sin hora de llegada de equipo", () => {
  const { tree } = render("DISPATCH_GUIDE");
  assert.ok(tree.some((node) => node.type === "h4" && text(node) === "Camión y horarios"));
  assert.ok(tree.some((node) => node.props?.id === "guide-field-truck"));
  assert.ok(!tree.some((node) => node.props?.id === "guide-field-equipmentArrivalTime"));
});

test("la hora de llegada de equipo es opcional y, si existe, debe ser HH:MM", () => {
  const base = { ...guideDetails.emptyGuideDetails(), documentType: "MIXTO_OPERATION" };
  assert.equal(base.equipmentArrivalTime, "");
  assert.equal(guideDetails.validateGuideDetails(base), null);
  assert.equal(guideDetails.validateGuideDetails({ ...base, equipmentArrivalTime: "06:30" }), null);
  const legacy = { ...base }; delete legacy.equipmentArrivalTime;
  assert.equal(guideDetails.validateGuideDetails(legacy), null);
  for (const value of ["24:00", "6:30", "seis", 630]) assert.ok(guideDetails.validateGuideDetails({ ...base, equipmentArrivalTime: value }));
});
