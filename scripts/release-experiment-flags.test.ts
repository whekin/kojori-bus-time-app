import { describe, expect, it } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { checkExperimentFlags, enabledExperimentFlags, parseEnvFile } from './release-experiment-flags';

describe('enabledExperimentFlags', () => {
  it('ignores unset and explicitly-off values', () => {
    expect(enabledExperimentFlags({})).toEqual([]);
    expect(
      enabledExperimentFlags({
        EXPO_PUBLIC_GZAAP_TYPICAL: 'false',
        EXPO_PUBLIC_GZAAP_OBSERVATIONS: '',
        EXPO_PUBLIC_GZAAP_PASSED_EARLY: '0',
        EXPO_PUBLIC_GZAAP_ARRIVALS: 'ttc',
        EXPO_PUBLIC_GZAAP_API_URL: 'https://example.invalid',
      }),
    ).toEqual([]);
  });

  it('reports switches that are on', () => {
    expect(
      enabledExperimentFlags({ EXPO_PUBLIC_GZAAP_TYPICAL: 'true', EXPO_PUBLIC_GZAAP_ARRIVALS: 'gzaap' }),
    ).toEqual(['EXPO_PUBLIC_GZAAP_ARRIVALS', 'EXPO_PUBLIC_GZAAP_TYPICAL']);
  });
});

describe('parseEnvFile', () => {
  it('reads KEY=VALUE lines, quotes and export', () => {
    expect(parseEnvFile('# c\nexport A="1"\nB=\'two\'\n\nC = x\nbad')).toEqual({ A: '1', B: 'two', C: 'x' });
  });
});

describe('checkExperimentFlags', () => {
  it('finds flags in .env files and honours the override', () => {
    const root = mkdtempSync(join(tmpdir(), 'gzaap-flags-'));
    writeFileSync(join(root, '.env.local'), 'OTHER_KEY=x\nEXPO_PUBLIC_GZAAP_PASSED_EARLY=true\n');
    expect(checkExperimentFlags(root, {})).toEqual({
      enabled: ['EXPO_PUBLIC_GZAAP_PASSED_EARLY (.env.local)'],
      overridden: false,
    });
    expect(checkExperimentFlags(root, { GZAAP_ALLOW_EXPERIMENTS: '1' }).overridden).toBe(true);
  });
});
