#!/usr/bin/env bun
/**
 * Refuses a store/release build when an EXPO_PUBLIC_GZAAP_* experiment switch is
 * on. These flags are inlined into the JS bundle at build time, and the privacy
 * policy and Play Data Safety answers assume every experiment is off in shipped
 * builds (only the anonymous usage count talks to the Gzaap API).
 *
 * Checks the process environment and the .env files Expo loads when bundling.
 * Only flag names are printed, never values.
 *
 * Override (deliberate experiment build): GZAAP_ALLOW_EXPERIMENTS=1
 *
 * Run: bun scripts/release-experiment-flags.ts
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Switches read in src/transit/* and src/app/_layout.tsx. Patterns and API URL only scope them. */
export const EXPERIMENT_FLAGS = [
  'EXPO_PUBLIC_GZAAP_OBSERVATIONS',
  'EXPO_PUBLIC_GZAAP_ARRIVALS',
  'EXPO_PUBLIC_GZAAP_TYPICAL',
  'EXPO_PUBLIC_GZAAP_TYPICAL_DEMO',
  'EXPO_PUBLIC_GZAAP_PASSED_EARLY',
  'EXPO_PUBLIC_GZAAP_PASSED_DEMO',
  'EXPO_PUBLIC_GZAAP_ETA_PREVIEW',
  'EXPO_PUBLIC_GZAAP_ETA_DEMO',
] as const;

export const OVERRIDE_ENV = 'GZAAP_ALLOW_EXPERIMENTS';

/** .env files @expo/env loads for a production bundle. */
export const ENV_FILES = ['.env', '.env.local', '.env.production', '.env.production.local'];

/** Values that leave a flag at its shipped default. */
function isOff(name: string, value: string | undefined) {
  const v = (value ?? '').trim().toLowerCase();
  if (v === '' || v === 'false' || v === '0') return true;
  return name === 'EXPO_PUBLIC_GZAAP_ARRIVALS' && v === 'ttc';
}

export function enabledExperimentFlags(env: Record<string, string | undefined>): string[] {
  return EXPERIMENT_FLAGS.filter(name => !isOff(name, env[name]));
}

/** Minimal KEY=VALUE parser; enough to see whether a flag is switched on. */
export function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split('\n')) {
    const line = raw.trim().replace(/^export\s+/, '');
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const value = line.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
    out[line.slice(0, eq).trim()] = value;
  }
  return out;
}

export interface ExperimentFlagReport {
  /** "NAME (source)" entries, values never included. */
  enabled: string[];
  overridden: boolean;
}

export function checkExperimentFlags(
  root: string,
  env: Record<string, string | undefined> = process.env,
): ExperimentFlagReport {
  const enabled = enabledExperimentFlags(env).map(name => `${name} (environment)`);
  for (const file of ENV_FILES) {
    const path = resolve(root, file);
    if (!existsSync(path)) continue;
    for (const name of enabledExperimentFlags(parseEnvFile(readFileSync(path, 'utf-8')))) {
      enabled.push(`${name} (${file})`);
    }
  }
  return { enabled, overridden: env[OVERRIDE_ENV] === '1' };
}

/** Prints the result; returns false when the build must stop. */
export function assertNoExperimentFlags(root: string, env: Record<string, string | undefined> = process.env) {
  const { enabled, overridden } = checkExperimentFlags(root, env);
  if (!enabled.length) {
    console.log('Experiment flags off ✓');
    return true;
  }
  const list = enabled.map(entry => `  - ${entry}`).join('\n');
  if (overridden) {
    console.warn(`⚠ ${OVERRIDE_ENV}=1: building with experiment flags on:\n${list}`);
    console.warn('  The privacy policy and Data Safety answers assume these are off. Do not ship this build to the store.');
    return true;
  }
  console.error(`Experiment flags are on for this build:\n${list}`);
  console.error('Store and release builds must ship with them off (the privacy policy relies on it).');
  console.error(`Unset them, or set ${OVERRIDE_ENV}=1 for a deliberate experiment build.`);
  return false;
}

if (import.meta.main) {
  if (!assertNoExperimentFlags(resolve(import.meta.dir, '..'))) process.exit(1);
}
