import { readFileSync, writeFileSync } from 'node:fs';

const base = 'C:/Users/Hassan.Saeed/Documents/My Projects/pos-saas-platform/apps/api/src';

/**
 * Annotates every NestJS constructor dependency with an explicit `@Inject()`
 * token.
 *
 * See scripts/fix-nestjs-di.mjs for the root cause: `isolatedModules: true`
 * makes TypeScript elide type-only imports, so the emitted
 * `design:paramtypes` was `[Function, Function]` and NestJS could not
 * resolve the guard's dependencies - the API never started.
 */
const edits = [
  {
    file: 'auth/jwt-auth.guard.ts',
    replacements: [
      [
        '  constructor(\n    private readonly reflector: Reflector,\n    private readonly verifier: SupabaseJwtVerifier,\n  ) {}',
        '  constructor(\n    @Inject(Reflector) private readonly reflector: Reflector,\n    @Inject(SupabaseJwtVerifier) private readonly verifier: SupabaseJwtVerifier,\n  ) {}',
      ],
    ],
  },
  {
    file: 'auth/supabase-jwt-verifier.service.ts',
    replacements: [
      [
        '  constructor(config: ConfigService) {',
        '  constructor(@Inject(ConfigService) config: ConfigService) {',
      ],
    ],
  },
  {
    file: 'tenants/supabase-user-client.factory.ts',
    replacements: [
      [
        '  constructor(private readonly config: ConfigService) {}',
        '  constructor(@Inject(ConfigService) private readonly config: ConfigService) {}',
      ],
    ],
  },
  {
    file: 'tenants/tenants.service.ts',
    replacements: [
      [
        '  constructor(private readonly clients: SupabaseUserClientFactory) {}',
        '  constructor(\n    @Inject(SupabaseUserClientFactory) private readonly clients: SupabaseUserClientFactory,\n  ) {}',
      ],
    ],
  },
  {
    file: 'tenants/tenants.controller.ts',
    replacements: [
      [
        '  constructor(private readonly tenants: TenantsService) {}',
        '  constructor(@Inject(TenantsService) private readonly tenants: TenantsService) {}',
      ],
    ],
  },
  {
    file: 'catalog/catalog.service.ts',
    replacements: [
      [
        '  constructor(private readonly clients: SupabaseUserClientFactory) {}',
        '  constructor(\n    @Inject(SupabaseUserClientFactory) private readonly clients: SupabaseUserClientFactory,\n  ) {}',
      ],
    ],
  },
  {
    file: 'catalog/catalog.controller.ts',
    replacements: [
      [
        '  constructor(private readonly catalog: CatalogService) {}',
        '  constructor(@Inject(CatalogService) private readonly catalog: CatalogService) {}',
      ],
    ],
  },
  {
    file: 'inventory/inventory.service.ts',
    replacements: [
      [
        '  constructor(private readonly clients: SupabaseUserClientFactory) {}',
        '  constructor(\n    @Inject(SupabaseUserClientFactory) private readonly clients: SupabaseUserClientFactory,\n  ) {}',
      ],
    ],
  },
  {
    file: 'inventory/inventory.controller.ts',
    replacements: [
      [
        '  constructor(private readonly inventory: InventoryService) {}',
        '  constructor(@Inject(InventoryService) private readonly inventory: InventoryService) {}',
      ],
    ],
  },
];

let applied = 0;
for (const { file, replacements } of edits) {
  const path = `${base}/${file}`;
  let source = readFileSync(path, 'utf8');
  for (const [from, to] of replacements) {
    if (!source.includes(from)) {
      console.warn(`SKIP (pattern not found) ${file}: ${from.slice(0, 60)}...`);
      continue;
    }
    source = source.replace(from, to);
    applied += 1;
  }
  writeFileSync(path, source, 'utf8');
}

console.log(`\n${applied} of ${edits.length} constructor injections annotated.`);
