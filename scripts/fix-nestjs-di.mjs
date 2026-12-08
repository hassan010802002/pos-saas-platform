import { readFileSync, writeFileSync } from 'node:fs';

const base = 'C:/Users/Hassan.Saeed/Documents/My Projects/pos-saas-platform/apps/api/src';

/**
 * Makes every NestJS constructor injection explicit.
 *
 * Root cause: the API tsconfig sets `isolatedModules: true`. Under that
 * setting TypeScript elides an import that is only used as a constructor
 * parameter type, so the emitted `design:paramtypes` became
 * `[Function, Function]` instead of `[Reflector, SupabaseJwtVerifier]`.
 * NestJS then could not resolve either dependency and the application
 * refused to start:
 *
 *   UnknownDependenciesException: Nest can't resolve dependencies of the
 *   JwtAuthGuard (?, Function).
 *
 * The API compiled, passed every unit test and passed `nest build`, but had
 * never been booted - the dependency injection graph was broken.
 *
 * The fix declares the injection token explicitly with `@Inject()` and
 * imports the class as a value, so the token no longer depends on emitted
 * design-time metadata.
 */

/** Files that need the `Inject` helper imported from @nestjs/common. */
const needsInject = [
  'auth/jwt-auth.guard.ts',
  'auth/supabase-jwt-verifier.service.ts',
  'tenants/supabase-user-client.factory.ts',
  'tenants/tenants.service.ts',
  'tenants/tenants.controller.ts',
  'catalog/catalog.service.ts',
  'catalog/catalog.controller.ts',
  'inventory/inventory.service.ts',
  'inventory/inventory.controller.ts',
];

/** symbol -> the import specifier it must be imported from. */
const tokens = [
  { symbol: 'Reflector', from: '@nestjs/core' },
  { symbol: 'SupabaseJwtVerifier', from: './supabase-jwt-verifier.service' },
  { symbol: 'ConfigService', from: '@nestjs/config' },
  { symbol: 'SupabaseUserClientFactory', from: '../tenants/supabase-user-client.factory' },
  { symbol: 'TenantsService', from: './tenants.service' },
  { symbol: 'CatalogService', from: './catalog.service' },
  { symbol: 'InventoryService', from: './inventory.service' },
];

function addInjectImport(source) {
  if (/\bInject\b[^,]*,/.test(source.split('from')[0] ?? '')) return source;
  // Multi-line import from @nestjs/common
  const multi = /import\s*\{([\s\S]*?)\}\s*from\s*'@nestjs\/common';/;
  if (multi.test(source)) {
    return source.replace(multi, (match, names) => {
      const cleaned = names
        .split(',')
        .map((n) => n.trim())
        .filter(Boolean)
        .filter((n) => !/^type\s+Inject$/.test(n));
      return `import { Inject, ${cleaned.join(', ')} } from '@nestjs/common';`;
    });
  }
  const single = /import\s*\{([^}]*)\}\s*from\s*'@nestjs\/common';/;
  return source.replace(single, (match, names) => {
    const cleaned = names
      .split(',')
      .map((n) => n.trim())
      .filter(Boolean)
      .filter((n) => !/^type\s+Inject$/.test(n));
    return `import { Inject, ${cleaned.join(', ')} } from '@nestjs/common';`;
  });
}

function makeTokenAValueImport(source, symbol, from) {
  const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patterns = [
    // import { type X } from '...'
    new RegExp(`import\\s*\\{\\s*type\\s+${symbol}\\s*\\}\\s*from\\s*'${escaped}';`),
    // import { type X, ... } from '...'
    new RegExp(`import\\s*\\{([^}]*)\\btype\\s+${symbol}\\b([^}]*)\\}\\s*from\\s*'${escaped}';`),
  ];

  let result = source;
  // First pattern: the symbol is the only member.
  result = result.replace(patterns[0], `import { ${symbol} } from '${from}';`);
  // Second pattern: remove the `type` modifier but keep the rest.
  result = result.replace(patterns[1], (match, before, after) => {
    const members = `${before},${after}`
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean);
    const cleaned = members.map((m) =>
      m === `type ${symbol}` ? symbol : m.replace(new RegExp(`^type\\s+${symbol}$`), symbol),
    );
    return `import { ${cleaned.join(', ')} } from '${from}';`;
  });
  return result;
}

for (const relative of needsInject) {
  const file = `${base}/${relative}`;
  let source = readFileSync(file, 'utf8');

  // 1. Make every DI token importable as a value.
  for (const { symbol, from } of tokens) {
    if (source.includes(`'${from}'`)) {
      source = makeTokenAValueImport(source, symbol, from);
    }
  }

  // 2. Import the Inject helper.
  source = addInjectImport(source);

  // 3. Annotate every constructor parameter whose type is a DI token.
  for (const { symbol } of tokens) {
    const pattern = new RegExp(
      `(\\s*)(private readonly |readonly |private |protected |public )?${symbol}(\\??):\\s*${symbol}\\b`,
      'g',
    );
    source = source.replace(pattern, (match, indent, modifier = '', sym) => {
      if (match.includes('@Inject(')) return match;
      return `${indent}@Inject(${sym}) ${modifier}${sym}: ${sym}`;
    });
  }

  writeFileSync(file, source, 'utf8');
  console.log(`patched ${relative}`);
}
