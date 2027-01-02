/**
 * Download the libmpv Terso plays films with and place it in `src-tauri/libmpv/`.
 *
 * Not committed, for the reasons `fetch-ffmpeg.mjs` gives: it is 100MB of somebody
 * else's build output. Unlike that one this is a single build, by name and by
 * SHA-256. libmpv changes what its options mean between versions, and the file
 * runs inside Terso's own process.
 *
 * The LGPL build only. Terso is proprietary, and a GPL libmpv may not ship with
 * it. To move to another version, publish a copy of it as `ADDRESS` says, change
 * that, `BUILD` and both sums, read what its recipe links in, and bring
 * `src-tauri/notices/libmpv/` up to date.
 */
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const target = join(root, 'src-tauri', 'libmpv');
const notices = join(root, 'src-tauri', 'notices', 'libmpv');
const scratch = join(root, 'src-tauri', '.libmpv-download');

const BUILD = 'mpv-dev-lgpl-x86_64-20270101-git-d24e7fb002';
/* Our own copy of zhongfly/mpv-winbuild's archive: upstream keeps the last thirty
   days of builds and deletes the rest. The sums say it is the same file. Its tag
   must not start with `v`, which is what starts the release workflow. */
const ADDRESS = `https://github.com/mohanvd/terso/releases/download/libmpv-20270101/${BUILD}.7z`;
const ARCHIVE_SHA256 = '58a6f4fb631abf597938e474f34cfc600cbe34547b3467ab92e974dd95a2f65c';
const LIBRARY = 'libmpv-2.dll';
const LIBRARY_SHA256 = '1bb4a37e98e8b38618fca9c9d2ad6ea4758a830ea551e5ea32980c7fca89ab04';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function check(name, bytes, wanted) {
  const found = sha256(bytes);
  if (found !== wanted) throw new Error(`${name} is not the one that was pinned (SHA-256 ${found})`);
}

/** The licence goes where the library goes: see `fetch-ffmpeg.mjs`. */
async function placeNotices() {
  const texts = await readdir(notices);
  if (!texts.includes('libmpv-NOTICE.txt')) throw new Error('its notice is missing from the repository');
  for (const name of texts) await copyFile(join(notices, name), join(target, name));
}

async function main() {
  const library = join(target, LIBRARY);
  if (existsSync(library) && sha256(await readFile(library)) === LIBRARY_SHA256) {
    await placeNotices();
    console.log('libmpv already present.');
    return;
  }

  console.log(`Fetching ${BUILD}...`);
  const response = await fetch(ADDRESS);
  if (!response.ok) throw new Error(`${response.status} ${response.statusText} for ${ADDRESS}`);
  const archive = Buffer.from(await response.arrayBuffer());
  check('the archive', archive, ARCHIVE_SHA256);

  await rm(scratch, { recursive: true, force: true });
  await mkdir(scratch, { recursive: true });
  await writeFile(join(scratch, 'libmpv.7z'), archive);
  // Windows' own tar, which reads 7z: see `fetch-ffmpeg.mjs`.
  const tar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
  await promisify(execFile)(tar, ['-xf', join(scratch, 'libmpv.7z'), '-C', scratch, LIBRARY]);
  check(LIBRARY, await readFile(join(scratch, LIBRARY)), LIBRARY_SHA256);

  await rm(target, { recursive: true, force: true });
  await mkdir(target, { recursive: true });
  await rename(join(scratch, LIBRARY), library);
  await placeNotices();
  await rm(scratch, { recursive: true, force: true });
  console.log('Placed libmpv and its licences in src-tauri/libmpv/');
}

main().catch((err) => {
  console.error(`Could not fetch libmpv: ${err.message}`);
  process.exitCode = 1;
});
