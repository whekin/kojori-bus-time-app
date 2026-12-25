#!/usr/bin/env bun
/**
 * Full release pipeline: experiment-flag guard → preflight → changelog → bake TTC data (+ freshness check) → stamp version → prebuild → build APK → commit → tag → push → GitHub release → iOS CI → Android EAS update.
 * Release notes are pulled from CHANGELOG.md. During normal development,
 * add notes under "## [UNRELEASED]"; release renames that heading to the
 * concrete version tag.
 *
 * Usage:
 *   bun scripts/release.ts
 *   bun scripts/release.ts 2026.5.1
 *   bun scripts/release.ts --continue
 *   bun scripts/release.ts 2026.5.1 --continue
 *   bun scripts/release.ts --runtime-base=<ref>
 *   bun scripts/release.ts --skip-runtime-check
 *
 * Refuses to run while any EXPO_PUBLIC_GZAAP_* experiment switch is on (in the
 * environment or an Expo .env file): both the APK and the EAS update bundle JS
 * locally, and the privacy policy assumes experiments are off in shipped builds.
 * GZAAP_ALLOW_EXPERIMENTS=1 overrides that for a deliberate experiment build.
 *
 * The runtime guard compares the working tree against the latest release tag and
 * insists on a runtimeVersion bump when native files moved. Two escape hatches,
 * for when the native drift genuinely does not need a new JS runtime:
 * --runtime-base=<ref> narrows what the guard diffs against, and
 * --skip-runtime-check drops it entirely. Reach for either only after checking
 * that no native module was added or removed and that the JS bundle still runs
 * against the shipped binary; otherwise bump expo.runtimeVersion instead.
 *
 * If the requested date tag already exists, the script re-releases that version:
 * it bumps the Android build suffix, force-updates the tag, replaces the GitHub
 * release asset/notes, and publishes a fresh EAS update.
 */

import { execSync } from 'child_process';
import { existsSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { resolve } from 'path';

import { assertNoExperimentFlags } from './release-experiment-flags';

const root = resolve(import.meta.dir, '..');
const appJsonPath = resolve(root, 'app.json');
const pkgJsonPath = resolve(root, 'package.json');
const changelogPath = resolve(root, 'CHANGELOG.md');
const apkPath = resolve(root, 'android/app/build/outputs/apk/release/app-release.apk');
const statePath = resolve(root, '.release-state.json');
const toolPath = ['/opt/homebrew/bin', '/usr/local/bin', process.env.PATH].filter(Boolean).join(':');
const unreleasedHeading = '## [UNRELEASED]';

type Phase =
  | 'preflight'
  | 'changelog'
  | 'bake_ttc'
  | 'stamp'
  | 'prebuild'
  | 'build'
  | 'commit_push'
  | 'github_release'
  | 'ios_release'
  | 'eas_update';

type ReleaseState = {
  version: string;
  buildNumber: string;
  versionCode: number;
  tag: string;
  rerelease?: boolean;
  completed: Phase[];
};

function step(label: string) {
  console.log(`\n${'─'.repeat(60)}\n  ${label}\n${'─'.repeat(60)}`);
}

function run(cmd: string, opts: { stdio?: 'inherit' | 'pipe'; allowFailure?: boolean } = {}) {
  try {
    return execSync(cmd, {
      cwd: root,
      env: {
        ...process.env,
        PATH: toolPath,
      },
      stdio: opts.stdio ?? 'inherit',
      encoding: opts.stdio === 'pipe' ? 'utf-8' : undefined,
    });
  } catch (err) {
    if (opts.allowFailure) return null;
    throw err;
  }
}

function saveState(state: ReleaseState) {
  writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n');
}

function loadState(): ReleaseState | null {
  if (!existsSync(statePath)) return null;
  return JSON.parse(readFileSync(statePath, 'utf-8')) as ReleaseState;
}

function clearState() {
  if (existsSync(statePath)) rmSync(statePath);
}

function markDone(state: ReleaseState, phase: Phase) {
  if (!state.completed.includes(phase)) {
    state.completed.push(phase);
    saveState(state);
  }
}

function isDone(state: ReleaseState, phase: Phase) {
  return state.completed.includes(phase);
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function shellQuote(value: string) {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function stripMarkdown(value: string) {
  return value
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`#]/g, '')
    .trim();
}

function releaseNoteBullets(notes: string) {
  return notes
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.startsWith('- '))
    .map(line => stripMarkdown(line.slice(2)))
    .filter(Boolean);
}

function createUpdateMessage(version: string, notes: string) {
  const bullets = releaseNoteBullets(notes);
  const first = bullets[0];
  if (!first) return `Gzaap v${version}`;

  const suffix = bullets.length > 1 ? ` (+${bullets.length - 1} more)` : '';
  return `Gzaap v${version}: ${first}${suffix}`;
}

function findChangelogSection(heading: string): string | null {
  if (!existsSync(changelogPath)) return null;

  const content = readFileSync(changelogPath, 'utf-8');
  const headingMatch = new RegExp(`^${escapeRegExp(heading)}\\s*$`, 'm').exec(content);
  if (!headingMatch || headingMatch.index === undefined) return null;

  const afterHeading = headingMatch.index + headingMatch[0].length;
  const remaining = content.slice(afterHeading);
  const nextHeading = /^## /m.exec(remaining);
  const section =
    !nextHeading || nextHeading.index === undefined
      ? content.slice(afterHeading)
      : content.slice(afterHeading, afterHeading + nextHeading.index);

  return section.trim() || null;
}

function extractChangelog(version: string): string | null {
  return findChangelogSection(`## v${version}`);
}

function extractReleaseNotes(version: string): string | null {
  return findChangelogSection(unreleasedHeading) ?? extractChangelog(version);
}

function finalizeChangelog(version: string) {
  if (!existsSync(changelogPath)) return;

  const content = readFileSync(changelogPath, 'utf-8');
  const existingReleaseNotes = extractChangelog(version);
  const unreleasedNotes = findChangelogSection(unreleasedHeading);

  if (existingReleaseNotes && unreleasedNotes) {
    const withoutUnreleased = removeChangelogSection(content, unreleasedHeading);
    const versionHeading = `## v${version}`;
    const headingMatch = new RegExp(`^${escapeRegExp(versionHeading)}\\s*$`, 'm').exec(withoutUnreleased);
    if (!headingMatch || headingMatch.index === undefined) return;

    const insertAt = headingMatch.index + headingMatch[0].length;
    const next = `${withoutUnreleased.slice(0, insertAt)}\n${unreleasedNotes}\n\n${withoutUnreleased.slice(insertAt).trimStart()}`;
    writeFileSync(changelogPath, next);
    return;
  }

  if (existingReleaseNotes) return;

  const next = content.replace(
    new RegExp(`^${escapeRegExp(unreleasedHeading)}\\s*$`, 'm'),
    `## v${version}`,
  );

  if (next === content) {
    console.error(`No "${unreleasedHeading}" section found in CHANGELOG.md.`);
    process.exit(1);
  }

  writeFileSync(changelogPath, next);
}

function removeChangelogSection(content: string, heading: string) {
  const headingMatch = new RegExp(`^${escapeRegExp(heading)}\\s*$`, 'm').exec(content);
  if (!headingMatch || headingMatch.index === undefined) return content;

  const start = headingMatch.index;
  const afterHeading = headingMatch.index + headingMatch[0].length;
  const remaining = content.slice(afterHeading);
  const nextHeading = /^## /m.exec(remaining);
  const end =
    !nextHeading || nextHeading.index === undefined
      ? content.length
      : afterHeading + nextHeading.index;

  return `${content.slice(0, start)}${content.slice(end).replace(/^\n+/, '\n')}`;
}

function getReleaseArtifactsStatus(tag: string) {
  const existingTags = String(run('git tag --list', { stdio: 'pipe' }) ?? '');
  const tagExists = existingTags.split('\n').includes(tag);

  const commitForTag = String(
    run(`git rev-list -n 1 ${tag}`, { stdio: 'pipe', allowFailure: true }) ?? ''
  ).trim();

  const head = String(run('git rev-parse HEAD', { stdio: 'pipe' }) ?? '').trim();

  return {
    tagExists,
    tagPointsAtHead: !!commitForTag && commitForTag === head,
    apkExists: existsSync(apkPath),
  };
}

function checkRuntimeVersion(baseRef: string) {
  run(`node scripts/check-runtime-version.js --base=${shellQuote(baseRef)}`);
}

function getRuntimeCheckBase() {
  if (runtimeBaseArg) return runtimeBaseArg;
  return String(
    run('git describe --tags --match "v*" --abbrev=0 || git rev-parse HEAD', { stdio: 'pipe' }) ?? ''
  ).trim();
}

function getTagExists(tag: string) {
  const existingTags = String(run(`git tag --list ${shellQuote(tag)}`, { stdio: 'pipe' }) ?? '').trim();
  return existingTags.split('\n').includes(tag);
}

function createBuildMetadata(version: string, rerelease: boolean) {
  const [y, m, d] = version.split('.').map(Number);
  const base = `${y}${String(m).padStart(2, '0')}${String(d).padStart(2, '0')}`;
  let suffix = 0;

  if (rerelease && existsSync(appJsonPath)) {
    const appJson = JSON.parse(readFileSync(appJsonPath, 'utf-8'));
    const currentVersionCode = Number(appJson.expo?.android?.versionCode);
    const currentVersion = appJson.expo?.version;
    if (currentVersion === version && Number.isInteger(currentVersionCode)) {
      const currentBuild = String(currentVersionCode);
      if (currentBuild.startsWith(base)) {
        suffix = Number(currentBuild.slice(base.length) || '0') + 1;
      }
    }
  }

  if (suffix > 99) {
    console.error(`Build suffix overflow for ${version}. Expected suffix <= 99, got ${suffix}.`);
    process.exit(1);
  }

  const buildNumber = `${base}${String(suffix).padStart(2, '0')}`;
  return {
    buildNumber,
    versionCode: Number(buildNumber),
  };
}

// ── Parse args ──────────────────────────────────────────────────────────────

const args = process.argv.slice(2);
const continueMode = args.includes('--continue');
const skipRuntimeCheck = args.includes('--skip-runtime-check');
const runtimeBaseArg = args.find(a => a.startsWith('--runtime-base='))?.slice('--runtime-base='.length);
const versionArg = args.find(a => !a.startsWith('--'));

const now = new Date();
let version = versionArg ?? `${now.getFullYear()}.${now.getMonth() + 1}.${now.getDate()}`;

const parts = version.split('.');
if (parts.length !== 3 || parts.some(p => isNaN(Number(p)))) {
  console.error(`Invalid version format: ${version}. Expected YYYY.M.D`);
  process.exit(1);
}

let tag = `v${version}`;
const initialRerelease = getTagExists(tag);
let { buildNumber, versionCode } = createBuildMetadata(version, initialRerelease);

let state: ReleaseState = {
  version,
  buildNumber,
  versionCode,
  tag,
  rerelease: initialRerelease,
  completed: [],
};

if (continueMode) {
  const saved = loadState();
  if (!saved) {
    console.error('No .release-state.json found. Nothing to continue.');
    process.exit(1);
  }
  if (saved.version !== version) {
    console.error(`Saved release is ${saved.version}, but you requested ${version}.`);
    process.exit(1);
  }
  state = saved;
  version = state.version;
  buildNumber = state.buildNumber;
  versionCode = state.versionCode;
  tag = state.tag;
}

console.log(`Version:     ${version}`);
console.log(`Build:       ${buildNumber}`);
console.log(`Tag:         ${tag}`);
console.log(`Mode:        ${state.rerelease ? 're-release existing tag' : 'new release'}`);
console.log(`Continue:    ${continueMode ? 'yes' : 'no'}`);

const runtimeCheckBase = continueMode || skipRuntimeCheck ? null : getRuntimeCheckBase();

// Checked on every run, including --continue: the APK build and the EAS update
// both inline EXPO_PUBLIC_* values into the JS bundle.
if (!assertNoExperimentFlags(root)) process.exit(1);

// ── 1. Preflight ────────────────────────────────────────────────────────────

step('1/10  Preflight');

if (!isDone(state, 'preflight')) {
  const status = String(run('git status --porcelain', { stdio: 'pipe' }) ?? '').trim();
  const { tagExists } = getReleaseArtifactsStatus(tag);

  if (!continueMode && status) {
    console.error('Uncommitted changes detected. Commit or stash first.');
    process.exit(1);
  }

  if (continueMode) {
    console.log('Continue mode: allowing existing release-related working tree changes.');
  } else {
    console.log('Clean working tree ✓');
  }

  if (tagExists && !state.rerelease) {
    console.error(`Tag ${tag} already exists.`);
    process.exit(1);
  }

  if (state.rerelease) {
    console.log(`Tag ${tag} exists; re-release mode will replace the tag and GitHub asset.`);
  } else {
    console.log(`Tag ${tag} available ✓`);
  }
  if (runtimeCheckBase) {
    checkRuntimeVersion(runtimeCheckBase);
  } else if (skipRuntimeCheck && !continueMode) {
    console.log('Runtime guard skipped by --skip-runtime-check.');
  }
  // Dispatch requires the workflow to exist on the default branch. Check before
  // baking, building, or publishing anything rather than failing after release.
  const iosWorkflow = String(run('gh workflow view ios-sidestore.yml --yaml', { stdio: 'pipe' }) ?? '');
  if (!iosWorkflow.includes('release_tag:')) {
    throw new Error('Merge the release-capable iOS workflow into the default branch before releasing.');
  }
  markDone(state, 'preflight');
} else {
  console.log('Already completed ✓');
}

// ── 2. Changelog ────────────────────────────────────────────────────────────

step('2/10  Changelog');

let releaseNotes = extractReleaseNotes(version);
if (!releaseNotes) {
  console.error(`No entry for "## v${version}" or "${unreleasedHeading}" found in CHANGELOG.md.`);
  console.error(`Add release notes under "${unreleasedHeading}" before running this script.`);
  process.exit(1);
}

if (!isDone(state, 'changelog')) {
  console.log(releaseNotes);
  markDone(state, 'changelog');
} else {
  console.log('Already completed ✓');
}

// ── 3. Bake TTC data ────────────────────────────────────────────────────────

step('3/10  Bake TTC data + freshness check');

if (!isDone(state, 'bake_ttc')) {
  // Without TTC the release goes on with the timetable it has; the check below says whether that is fine.
  run('bun run bake:ttc --keep-if-unavailable');
  markDone(state, 'bake_ttc');
} else {
  console.log('Bake already completed ✓');
}

// Always verified, including on --continue runs where the bake itself was skipped:
// a timetable nobody has confirmed for a month must not ship.
run('bun run bake:check');

// ── 4. Stamp version ────────────────────────────────────────────────────────

step('4/10  Stamp version');

if (!isDone(state, 'stamp')) {
  const appJson = JSON.parse(readFileSync(appJsonPath, 'utf-8'));
  appJson.expo.version = version;
  appJson.expo.ios.buildNumber = buildNumber;
  appJson.expo.android.versionCode = versionCode;
  writeFileSync(appJsonPath, JSON.stringify(appJson, null, 2) + '\n');

  const pkgJson = JSON.parse(readFileSync(pkgJsonPath, 'utf-8'));
  pkgJson.version = version;
  writeFileSync(pkgJsonPath, JSON.stringify(pkgJson, null, 2) + '\n');

  finalizeChangelog(version);
  releaseNotes = extractChangelog(version) ?? releaseNotes;

  console.log(`app.json + package.json + CHANGELOG.md → ${version}`);
  markDone(state, 'stamp');
} else {
  console.log('Already completed ✓');
}

// ── 5. Prebuild ─────────────────────────────────────────────────────────────

step('5/10  Prebuild');

if (!isDone(state, 'prebuild')) {
  run('NODE_ENV=production EXPO_UPDATE_CHANNEL=production bunx --env-file=.env.local expo prebuild --platform android');
  console.log('Fresh native project ✓');
  markDone(state, 'prebuild');
} else {
  console.log('Already completed ✓');
}

// ── 6. Build APK ────────────────────────────────────────────────────────────

step('6/10  Build APK');

if (!isDone(state, 'build')) {
  run('cd android && ./gradlew --stop', { allowFailure: true });
  // Gradle does not treat EXPO_PUBLIC_* values as JS bundle inputs, so a bundle
  // left by scripts/build-observations-preview.ts (experiment flags on) would be
  // reused as up to date. Force a fresh bundle for the release APK.
  rmSync(resolve(root, 'android/app/build/generated/assets/react/release'), { recursive: true, force: true });
  // Nor does the expo-updates task track assets: a reused app.manifest misses files
  // added since, and the app then shows nothing in their place.
  rmSync(resolve(root, 'android/app/build/generated/assets/createReleaseUpdatesResources'), { recursive: true, force: true });
  run('bun android:apk:release');

  if (!existsSync(apkPath)) {
    console.error(`\nBuild finished but APK not found at: ${apkPath}`);
    console.error(`Resume later with: bun scripts/release.ts ${version} --continue`);
    process.exit(1);
  }

  console.log('APK built ✓');
  markDone(state, 'build');
} else {
  console.log('Already completed ✓');
}

// ── 7. Commit, tag, push ────────────────────────────────────────────────────

step('7/10  Commit & push');

if (!isDone(state, 'commit_push')) {
  run('git add app.json package.json CHANGELOG.md assets/ttc-baked.ts');

  const diff = String(
    run('git diff --cached --quiet || echo changed', { stdio: 'pipe' }) ?? ''
  ).trim();

  if (diff === 'changed') {
    run(`git commit -m "Release ${tag}"`);
  } else {
    console.log('Nothing new to commit, skipping commit.');
  }

  run(`git tag ${state.rerelease ? '-fa' : '-a'} ${tag} -m "Release ${tag}"`);
  run('git push');
  run(`git push ${state.rerelease ? '--force ' : ''}origin ${tag}`);

  console.log(`Pushed ${tag}${state.rerelease ? ' replacement' : ''} ✓`);
  markDone(state, 'commit_push');
} else {
  console.log('Already completed ✓');
}

// ── 8. GitHub release ───────────────────────────────────────────────────────

step('8/10  GitHub release');

if (!isDone(state, 'github_release')) {
  const apkName = `gzaap-${tag}.apk`;
  const renamedApkPath = resolve(root, `android/app/build/outputs/apk/release/${apkName}`);
  const notesFile = resolve(tmpdir(), `gzaap-release-${tag}.md`);
  writeFileSync(notesFile, `${releaseNotes}\n\n### iPhone installation\n\nThe unsigned SideStore IPA and its SHA-256 checksum are attached after the iOS build and UI checks pass. If only the APK is visible, check [iOS build progress](https://github.com/whekin/kojori-bus-time-app/actions/workflows/ios-sidestore.yml).\n\n[Install on iPhone](https://github.com/whekin/kojori-bus-time-app/blob/${tag}/README.md#install-on-iphone) (iOS 16.4+; SideStore signs the IPA with your Apple Account).\n`);

  try {
    // Copy APK with proper name to avoid browser download issues
    run(`cp "${apkPath}" "${renamedApkPath}"`);

    if (state.rerelease) {
      const releaseExists = run(`gh release view ${tag}`, { stdio: 'pipe', allowFailure: true }) !== null;
      if (!releaseExists) {
        run(
          `gh release create ${tag} "${renamedApkPath}" --title "Gzaap ${tag}" --notes-file "${notesFile}"`
        );
      } else {
        run(`gh release edit ${tag} --title "Gzaap ${tag}" --notes-file "${notesFile}"`);
        run(`gh release upload ${tag} "${renamedApkPath}" --clobber`);
      }
    } else {
      run(
        `gh release create ${tag} "${renamedApkPath}" --title "Gzaap ${tag}" --notes-file "${notesFile}"`
      );
    }
  } finally {
    if (existsSync(notesFile)) unlinkSync(notesFile);
    if (existsSync(renamedApkPath)) unlinkSync(renamedApkPath);
  }

  console.log(`\n🎉 Release ${tag} ${state.rerelease ? 're-published' : 'published'}!`);
  markDone(state, 'github_release');
}

// iOS builds asynchronously on GitHub's macOS runner. Dispatch on the release
// tag so its IPA always contains the exact source shipped with this APK.
step('9/10  Queue iOS release build');

if (!isDone(state, 'ios_release')) {
  run(`gh workflow run ios-sidestore.yml --ref ${shellQuote(tag)} -f ${shellQuote(`release_tag=${tag}`)}`);
  console.log('iOS build queued. After device + simulator checks pass, CI attaches the IPA and SHA-256 to this GitHub release.');
  console.log('Track progress: gh run list --workflow ios-sidestore.yml --event workflow_dispatch');
  markDone(state, 'ios_release');
} else {
  console.log('iOS build already queued; check GitHub Actions for its result.');
}

// ── 10. EAS update ──────────────────────────────────────────────────────────

step('10/10  Android EAS update');

if (!isDone(state, 'eas_update')) {
  const updateMessage = createUpdateMessage(version, releaseNotes);
  run(
    `NODE_ENV=production bunx eas update --platform android --channel production --environment production --message ${shellQuote(updateMessage)} --non-interactive`
  );

  console.log(`EAS production update published: ${updateMessage}`);
  markDone(state, 'eas_update');
} else {
  console.log('Already completed ✓');
}

clearState();
console.log('Release state cleared ✓');
