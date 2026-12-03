import { existsSync, readFileSync } from 'node:fs';
import ts from 'typescript';

const EXTENSIONS = ['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json'];

// '@/x' and extensionless relative imports resolve to .ts first, then .tsx
// (the portals self-test renders .tsx components).
function withSourceExtension(url) {
  if (existsSync(new URL(`${url.href}.ts`))) return new URL(`${url.href}.ts`);
  if (existsSync(new URL(`${url.href}.tsx`))) return new URL(`${url.href}.tsx`);
  return new URL(`${url.href}.ts`);
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('@/')) {
    const base = new URL(`../src/${specifier.slice(2)}`, import.meta.url);
    return { url: withSourceExtension(base).href, shortCircuit: true };
  }
  const hasExtension = EXTENSIONS.some((ext) => specifier.endsWith(ext));
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && !hasExtension) {
    const parent = context.parentURL ? new URL(specifier, context.parentURL) : null;
    if (parent) return { url: withSourceExtension(parent).href, shortCircuit: true };
    return nextResolve(`${specifier}.ts`, context);
  }
  if (specifier === 'next/link' || specifier === 'next/navigation') {
    return nextResolve(`${specifier}.js`, context);
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (!url.endsWith('.tsx')) return nextLoad(url, context);
  const source = readFileSync(new URL(url), 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    fileName: url,
  });
  return { format: 'module', source: output.outputText, shortCircuit: true };
}
