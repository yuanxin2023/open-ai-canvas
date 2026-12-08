import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { FloatingDock } from "../../src/components/ui/aceternity/floating-dock";

Object.defineProperty(globalThis, "window", { configurable: true, value: new EventTarget() });
const markup = renderToStaticMarkup(<FloatingDock items={[{ id: "probe", label: "操作", icon: <span>+</span> }]} />);
assert.ok(markup.includes("操作"));
assert.ok(markup.includes("button"));
console.log("floating dock pointer guard: passed");
