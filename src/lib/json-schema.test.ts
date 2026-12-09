import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { assertJsonSchema, validateJsonSchema } from './json-schema.ts';

// A snapshot of the parameter schemas the service's model catalog emits; see
// CONTRIBUTING.md for how it is refreshed.
const catalog = JSON.parse(
  readFileSync(new URL('../../test/fixtures/catalog-params.json', import.meta.url), 'utf8'),
) as { id: string; schema: unknown }[];

test('accepts every parameter schema in the model catalog snapshot', () => {
  for (const entry of catalog) assertJsonSchema(entry.schema, entry.id);
});

test('accepts Nano Banana 2.1 4K settings from the service catalog', () => {
  const entry = catalog.find((model) => model.id === 'image/gemini-nano-banana-2.1');
  assert.ok(entry);
  assertJsonSchema(entry.schema);
  assert.deepEqual(validateJsonSchema(entry.schema, { resolution: '4k' }), {
    ok: true,
    value: { aspect_ratio: '1:1', resolution: '4k' },
  });
  assert.equal(validateJsonSchema(entry.schema, { resolution: '8k' }).ok, false);
});

test('accepts Kling 4.0 length, resolution, and frame settings from the service catalog', () => {
  const entry = catalog.find((model) => model.id === 'video/kling-4');
  assert.ok(entry);
  assertJsonSchema(entry.schema);
  assert.deepEqual(validateJsonSchema(entry.schema, {}), {
    ok: true,
    value: { duration_seconds: 5, resolution: '720p', aspect_ratio: '16:9' },
  });
  assert.equal(
    validateJsonSchema(entry.schema, { duration_seconds: 30, resolution: '1080p', aspect_ratio: '21:9' }).ok,
    true,
  );
  assert.equal(validateJsonSchema(entry.schema, { duration_seconds: 2 }).ok, false);
  assert.equal(validateJsonSchema(entry.schema, { duration_seconds: 31 }).ok, false);
  assert.equal(validateJsonSchema(entry.schema, { resolution: '4k' }).ok, false);
});

test('accepts Nano Banana 3 aspect ratios and fills its thinking and background defaults', () => {
  const entry = catalog.find((model) => model.id === 'image/gemini-nano-banana-3');
  assert.ok(entry);
  assertJsonSchema(entry.schema);
  assert.deepEqual(validateJsonSchema(entry.schema, { aspect_ratio: '1:8' }), {
    ok: true,
    value: { aspect_ratio: '1:8', background: 'opaque', resolution: '1k', thinking: 'minimal' },
  });
  assert.equal(validateJsonSchema(entry.schema, { aspect_ratio: '1:16' }).ok, false);
  assert.equal(validateJsonSchema(entry.schema, { thinking: 'extreme' }).ok, false);
});

test('accepts the Nano Banana 3 operation settings from the service catalog', () => {
  const schema = (id: string) => {
    const entry = catalog.find((model) => model.id === id);
    assert.ok(entry, id);
    assertJsonSchema(entry.schema, id);
    return entry.schema;
  };
  const upscale = schema('image/gemini-nano-banana-3-upscale');
  assert.deepEqual(validateJsonSchema(upscale, { resolution: '8k' }), { ok: true, value: { resolution: '8k' } });
  assert.equal(validateJsonSchema(upscale, { resolution: '16k' }).ok, false);

  const maps = schema('image/gemini-nano-banana-3-maps');
  assert.deepEqual(validateJsonSchema(maps, { map: 'mask' }), {
    ok: true,
    value: { map: 'mask', resolution: '2k' },
  });
  assert.equal(validateJsonSchema(maps, { map: 'albedo' }).ok, false);

  const cutout = schema('image/gemini-nano-banana-3-cutout');
  assert.deepEqual(validateJsonSchema(cutout, { placement: 'centred' }), {
    ok: true,
    value: { placement: 'centred', resolution: '2k' },
  });
  assert.equal(validateJsonSchema(cutout, { placement: 'centered' }).ok, false);

  const edit = schema('image/gemini-nano-banana-3-edit');
  assert.deepEqual(validateJsonSchema(edit, {}), { ok: true, value: { resolution: '1k', thinking: 'medium' } });
  assert.equal(validateJsonSchema(edit, { resolution: '4k' }).ok, false);
});

test('validates the arrays, objects, bounds, required fields, and defaults emitted by the catalog', () => {
  const schema = {
    type: 'object',
    properties: {
      mode: { enum: ['short', 'long'], default: 'short' },
      fixed: { const: true },
      strength: { type: 'number', minimum: 0, maximum: 1 },
      title: { type: 'string', minLength: 2, maxLength: 5 },
      clips: {
        type: 'array',
        minItems: 1,
        maxItems: 2,
        items: {
          type: 'object',
          properties: { asset: { type: 'string' }, at: { type: 'integer', minimum: 0 } },
          required: ['asset', 'at'],
          additionalProperties: false,
        },
      },
      size: {
        anyOf: [
          {
            type: 'array',
            prefixItems: [{ const: 1920 }, { const: 1080 }],
            items: false,
            minItems: 2,
            maxItems: 2,
          },
          { const: 'match' },
        ],
      },
    },
    required: ['fixed', 'strength', 'title', 'clips', 'size'],
    additionalProperties: false,
  };
  assertJsonSchema(schema);
  assert.deepEqual(
    validateJsonSchema(schema, {
      fixed: true,
      strength: 0.5,
      title: 'Shot',
      clips: [{ asset: 'as_one', at: 0 }],
      size: [1920, 1080],
    }),
    {
      ok: true,
      value: {
        mode: 'short',
        fixed: true,
        strength: 0.5,
        title: 'Shot',
        clips: [{ asset: 'as_one', at: 0 }],
        size: [1920, 1080],
      },
    },
  );

  for (const value of [
    { fixed: false, strength: 0.5, title: 'Shot', clips: [{ asset: 'as_one', at: 0 }], size: 'match' },
    { fixed: true, strength: 2, title: 'Shot', clips: [{ asset: 'as_one', at: 0 }], size: 'match' },
    { fixed: true, strength: 0.5, title: 'S', clips: [{ asset: 'as_one', at: 0 }], size: 'match' },
    { fixed: true, strength: 0.5, title: 'Shot', clips: [], size: 'match' },
    {
      fixed: true,
      strength: 0.5,
      title: 'Shot',
      clips: [{ asset: 'as_one', at: 0, extra: true }],
      size: 'match',
    },
    { fixed: true, strength: 0.5, title: 'Shot', clips: [{ asset: 'as_one' }], size: 'match' },
    { fixed: true, strength: 0.5, title: 'Shot', clips: [{ asset: 'as_one', at: 0 }], size: [1080, 1920] },
  ]) {
    assert.equal(validateJsonSchema(schema, value).ok, false);
  }
});

test('rejects malformed or unsupported schema instead of ignoring it', () => {
  assert.throws(() => assertJsonSchema({ type: 'object', pattern: '^x' }), /unsupported keyword/);
  assert.throws(() => assertJsonSchema({ type: 'array', items: 'string' }), /items must be an object/);
  assert.throws(() => assertJsonSchema({ minItems: 2, maxItems: 1 }), /must not exceed/);
});

test('accepts Tripo segmentation and rig settings from the service catalog', () => {
  const segment = catalog.find((model) => model.id === '3d/tripo-segment')!;
  const rig = catalog.find((model) => model.id === '3d/tripo-rig')!;
  assertJsonSchema(segment.schema);
  assertJsonSchema(rig.schema);
  assert.deepEqual(validateJsonSchema(segment.schema, {}), {
    ok: true, value: { segmentation_granularity: 'balanced', split_by_connectivity: true },
  });
  assert.deepEqual(validateJsonSchema(rig.schema, { spec: 'unity', animation: 'walk' }), {
    ok: true, value: { spec: 'unity', animation: 'walk' },
  });
  assert.equal(validateJsonSchema(rig.schema, { animation: 'dance' }).ok, false);
});
