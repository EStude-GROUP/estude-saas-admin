import fs from "node:fs";
import ts from "typescript";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

// Portal-based tooltip needs a DOM; tests only need it to render nothing.
const defaults = { "@/components/ui/info-tooltip": { InfoTooltip: () => null } };
// Shared table footer (rows-per-page select + numbered pagination), loaded on
// first use so every panel test gets the real component without wiring it.
const lazyDefaults = {
  "@/components/ui/data-table-footer": () => {
    const cn = loadComponent("lib/cn.ts");
    return loadComponent("components/ui/data-table-footer.tsx", {
      "@/lib/cn": cn,
      "@/components/ui/pagination": loadComponent("components/ui/pagination.tsx", { "@/lib/cn": cn }),
      // The rows-per-page select needs a DOM; page buttons stay real.
      "@/components/ui/custom-select": { CustomSelect: () => null },
    });
  },
};
const lazyCache = new Map();
function lazyDefault(name) {
  if (!lazyCache.has(name)) lazyCache.set(name, lazyDefaults[name]());
  return lazyCache.get(name);
}

export function loadComponent(file, overrides = {}, extraExports = "") {
  const source = fs.readFileSync(
    new URL(`../${file}`, import.meta.url),
    "utf8",
  );
  const { outputText } = ts.transpileModule(source + extraExports, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  const compiled = { exports: {} };
  new Function("require", "module", "exports", outputText)(
    (name) =>
      Object.hasOwn(overrides, name)
        ? overrides[name]
        : Object.hasOwn(defaults, name)
          ? defaults[name]
          : Object.hasOwn(lazyDefaults, name)
            ? lazyDefault(name)
            : require(name),
    compiled,
    compiled.exports,
  );
  return compiled.exports;
}
