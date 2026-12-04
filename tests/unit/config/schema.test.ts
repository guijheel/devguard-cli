import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CONFIG_SCHEMA, CONFIG_SCHEMA_URL } from '../../../src/core/config/schema';
import { ruleIds } from '../../../src/rules';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const schemaPath = path.join(projectRoot, 'schema', 'config.schema.json');

interface SchemaNode {
  $id?: string;
  enum?: string[];
  properties?: Record<string, SchemaNode>;
  items?: SchemaNode;
}

interface SchemaFile extends SchemaNode {
  properties: Record<string, SchemaNode>;
}

function readSchema(): SchemaFile {
  return JSON.parse(readFileSync(schemaPath, 'utf8')) as SchemaFile;
}

describe('schema/config.schema.json', () => {
  it('matches the schema generated from the source of truth', () => {
    expect(readSchema()).toEqual(CONFIG_SCHEMA);
  });

  it('uses a stable public $id for editor autocomplete', () => {
    const schema = readSchema();
    expect(CONFIG_SCHEMA_URL.startsWith('https://')).toBe(true);
    expect(schema.$id).toBe(CONFIG_SCHEMA_URL);
  });

  it('lists every rule id for ignoreRules and rules', () => {
    const schema = readSchema();

    expect([...(schema.properties.ignoreRules?.items?.enum ?? [])].sort()).toEqual(
      [...ruleIds].sort(),
    );
    expect(Object.keys(schema.properties.rules?.properties ?? {}).sort()).toEqual(
      [...ruleIds].sort(),
    );
  });
});
