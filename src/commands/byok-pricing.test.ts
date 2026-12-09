import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { handleDataCommand } from './read.ts';
import { parseArgs } from '../lib/utils.ts';

// Public list_models price fields; see CONTRIBUTING.md for refreshing this snapshot.
const models = JSON.parse(
  readFileSync(new URL('../../test/fixtures/catalog-prices.json', import.meta.url), 'utf8'),
);

test('models JSON preserves the service own-key fees and recorded terms', async () => {
  const output: string[] = [];
  await handleDataCommand('models', parseArgs(['--json']), {
    client: async () => ({ call: async () => ({ models }) }),
    write: (text) => output.push(text),
  });
  assert.deepEqual(JSON.parse(output[0] ?? ''), { models });
  assert.deepEqual(
    models.find((model: { id: string }) => model.id === 'audio/lyria-3.5').price.own_key,
    { unit: 'second', credits: 2, seconds: 60, estimated_seconds: 180 },
  );
});

test('models JSON preserves the price surcharges the service declares', async () => {
  const output: string[] = [];
  await handleDataCommand('models', parseArgs(['--json']), {
    client: async () => ({ call: async () => ({ models }) }),
    write: (text) => output.push(text),
  });
  const printed = JSON.parse(output[0] ?? '') as { models: { id: string; terms: string; price: Record<string, unknown> }[] };
  const nb3 = printed.models.find((model) => model.id === 'image/gemini-nano-banana-3');
  assert.ok(nb3);
  assert.equal(nb3.terms, 'image/gemini-nano-banana-3#2');
  assert.deepEqual(nb3.price.surcharges, [
    { when: { thinking: 'medium' }, credits: 2.466456 },
    { when: { thinking: 'high' }, credits: 9.865824 },
    { slot: 'reference_video', credits: 1.430544 },
  ]);
  // Unconditional and per-slot surcharges arrive as the service wrote them.
  const maps = printed.models.find((model) => model.id === 'image/gemini-nano-banana-3-maps');
  assert.ok(maps);
  assert.deepEqual(maps.price.surcharges, [
    { credits: 9.865824 },
    { slot: 'source', credits: 0.184162 },
    { slot: 'reference_video', credits: 1.430544 },
  ]);
  const surcharged = printed.models.filter((model) => model.price.surcharges !== undefined).map(({ id }) => id);
  assert.deepEqual(surcharged, [
    'image/gemini-nano-banana-3',
    'image/gemini-nano-banana-3-cutout',
    'image/gemini-nano-banana-3-edit',
    'image/gemini-nano-banana-3-maps',
  ]);
});

test('estimate displays the account-aware service quote without applying managed-price arithmetic', async () => {
  const output: string[] = [];
  await handleDataCommand(
    'estimate',
    parseArgs(['--kind', 'video', '--model', 'video/h3-max', '--param', 'duration_seconds=8']),
    {
      client: async () => ({
        call: async (name) => {
          assert.equal(name, 'estimate_credits');
          return { credits: 5, balance_after_credits: 995, billing: 'own_key' };
        },
      }),
      write: (text) => output.push(text),
    },
  );
  assert.deepEqual(output, ['5 credits (995 after)']);
});
