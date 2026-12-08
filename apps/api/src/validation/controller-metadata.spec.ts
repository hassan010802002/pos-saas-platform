/**
 * Regression guard for the NestJS request-metadata contract.
 *
 * ## The defect this file exists to prevent
 *
 * `apps/api/tsconfig.json` enables `isolatedModules`, and a controller that
 * imported its DTOs like this:
 *
 * ```ts
 * import { type CreateTenantDto } from './dto/create-tenant.dto';
 * ```
 *
 * had the import elided from the emitted JavaScript. `emitDecoratorMetadata`
 * then had no class to point at, so TypeScript serialised the `@Body()`
 * parameter type as the generic `Function`:
 *
 * ```js
 * __metadata("design:paramtypes", [Function, Object])
 * ```
 *
 * NestJS reads that array to learn which class to validate against. With
 * `Function` as the metatype, `ValidationPipe` found no validation metadata on
 * the target class, and `forbidUnknownValues` made it reject **every**
 * payload with:
 *
 * ```
 * 400 {"message":["an unknown value was passed to the validate function"]}
 * ```
 *
 * The result was that all 23 request endpoints that validate a body or a
 * query - tenant onboarding, the whole catalog write surface, and every
 * inventory operation - were unusable, while returning a message that pointed
 * nowhere near the real cause. The unit suite never caught it because
 * `vitest` transpiles with esbuild, which does not implement
 * `emitDecoratorMetadata` at all: under the test runner `design:paramtypes` is
 * `undefined`, so the broken metadata is invisible there.
 *
 * ## Why this test compiles instead of inspecting the running module
 *
 * The only way to observe the defect is to compile the controllers with the
 * project's real TypeScript compiler and read the emitted metadata. That is
 * what this test does - it is slow (a few seconds) but it is the only check
 * that actually exercises the production pipeline.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import ts from 'typescript';

/**
 * Locate the API package root.
 *
 * `import.meta.url` cannot be used here: the API package is CommonJS, and
 * TypeScript rejects the `import.meta` meta-property in CommonJS output
 * (TS1470). Walking up from the working directory is also more robust than a
 * hardcoded relative path, because the test runner's working directory is the
 * package root regardless of how the suite was invoked.
 */
function findApiRoot(): string {
  let current = process.cwd();

  for (let depth = 0; depth < 5; depth += 1) {
    const looksLikeApiPackage =
      existsSync(join(current, 'tsconfig.json')) &&
      existsSync(join(current, 'src', 'tenants', 'tenants.controller.ts'));
    if (looksLikeApiPackage) {
      return current;
    }

    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }

  throw new Error(`Could not locate the API package root from ${process.cwd()}`);
}

const apiRoot = findApiRoot();
const srcRoot = join(apiRoot, 'src');

/** Controllers that declare `@Body()` or `@Query()` DTO parameters. */
const CONTROLLERS = [
  'tenants/tenants.controller.ts',
  'catalog/catalog.controller.ts',
  'inventory/inventory.controller.ts',
] as const;

/**
 * Every DTO class a controller imports, regardless of how it is imported.
 *
 * `import { type XDto }` and `import type { XDto }` are both matched: either
 * form is a type-only import, and both are elided under `isolatedModules`.
 */
function readImportedDtoNames(source: string): string[] {
  const names = new Set<string>();
  const importPattern = /import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*['"][^'"]+['"]/g;

  for (const match of source.matchAll(importPattern)) {
    for (const rawSpecifier of match[1].split(',')) {
      const specifier = rawSpecifier.replace(/\btype\b/g, '').trim();
      if (specifier.endsWith('Dto')) {
        names.add(specifier);
      }
    }
  }

  return [...names];
}

/** Class names referenced by every emitted `design:paramtypes` array. */
function readEmittedParamTypeNames(emitted: string): Set<string> {
  const names = new Set<string>();
  const paramTypePattern = /design:paramtypes",\s*\[([^\]]*)\]/g;

  for (const match of emitted.matchAll(paramTypePattern)) {
    for (const identifier of match[1].match(/[A-Za-z_$][A-Za-z0-9_$]*/g) ?? []) {
      names.add(identifier);
    }
  }

  return names;
}

/**
 * Compile the controllers with the project's own tsconfig and return the
 * emitted JavaScript keyed by the source file it came from.
 */
function compileControllers(): Map<string, string> {
  const configPath = join(apiRoot, 'tsconfig.json');
  const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
  if (configFile.error) {
    throw new Error(ts.flattenDiagnosticMessageText(configFile.error.messageText, '\n'));
  }

  const parsed = ts.parseJsonConfigFileContent(configFile.config, ts.sys, dirname(configPath));
  const compilerOptions: ts.CompilerOptions = {
    ...parsed.options,
    declaration: false,
    incremental: false,
    composite: false,
    noEmitOnError: false,
  };

  const rootNames = CONTROLLERS.map((relative) => resolve(srcRoot, relative));
  const program = ts.createProgram(rootNames, compilerOptions);
  const output = new Map<string, string>();

  const result = program.emit(undefined, (fileName, text) => {
    output.set(fileName.replace(/\\/g, '/'), text);
  });

  const diagnostics = ts.getPreEmitDiagnostics(program).concat(result.diagnostics);
  const errors = diagnostics.filter(
    (diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error,
  );
  if (errors.length > 0) {
    throw new Error(
      errors
        .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'))
        .join('\n'),
    );
  }

  const byController = new Map<string, string>();
  for (const controller of CONTROLLERS) {
    const suffix = controller.replace(/\.ts$/, '.js');
    const match = [...output.entries()].find(([fileName]) => fileName.endsWith(suffix));
    if (match) {
      byController.set(controller, match[1]);
    }
  }
  return byController;
}

describe('controller request metadata', { timeout: 60_000 }, () => {
  const emitted = compileControllers();

  it.each(CONTROLLERS)('%s keeps every DTO import as a value import', (controller) => {
    const source = readFileSync(resolve(srcRoot, controller), 'utf8');
    const dtoNames = readImportedDtoNames(source);

    expect(dtoNames.length).toBeGreaterThan(0);

    const compiled = emitted.get(controller);
    expect(compiled, `no emitted JavaScript found for ${controller}`).toBeDefined();

    const paramTypeNames = readEmittedParamTypeNames(compiled as string);
    const missing = dtoNames.filter((name) => !paramTypeNames.has(name));

    expect(
      missing,
      `${controller} imports ${missing.join(', ')} as a type-only import. Under ` +
        '"isolatedModules" the import is elided, "emitDecoratorMetadata" emits "Function" ' +
        'instead of the DTO class, and the global ValidationPipe then rejects every payload ' +
        'with "an unknown value was passed to the validate function". Import DTO classes as values.',
    ).toEqual([]);
  });

  it.each(CONTROLLERS)('%s never serialises a parameter as the generic Function', (controller) => {
    const compiled = emitted.get(controller) ?? '';
    const offenders: string[] = [];
    const paramTypePattern = /design:paramtypes",\s*\[([^\]]*)\]/g;

    for (const match of compiled.matchAll(paramTypePattern)) {
      const entries = match[1].split(',').map((entry) => entry.trim());
      // `Object` is legitimate for genuinely structural parameter types such as
      // the request object. `Function` never is - it is the signature of a
      // class whose import was elided.
      if (entries.includes('Function')) {
        offenders.push(`design:paramtypes [${match[1]}]`);
      }
    }

    expect(offenders).toEqual([]);
  });
});
