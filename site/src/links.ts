const REPO_PATH = 'mohanvd/cadence';
const REPO = `https://github.com/${REPO_PATH}`;

export const REPO_URL = REPO;
export const RELEASES_URL = `${REPO}/releases`;
export const CHANGELOG_URL = `${REPO}/blob/main/CHANGELOG.md`;
export const ISSUES_URL = `${REPO}/issues/new/choose`;
export const SECURITY_URL = `${REPO}/security/policy`;
export const BRAND_URL = `${REPO}/tree/main/brand`;
export const LICENCE_URL = `${REPO}/blob/main/LICENSE`;
export const CONTACT_EMAIL = 'me@mohanadtarek.com';
export const CONTACT_URL = `mailto:${CONTACT_EMAIL}`;

// The release keeps this alias for older installs. Match the redirect in vercel.json.
const INSTALLER_ASSET = 'Cadence-Setup.exe';
export const INSTALLER_URL = '/download';

interface Release {
  assets?: { name: string; size: number }[];
}

// Only show a size if we can measure the actual download at build time.
export async function resolveInstallerSize(): Promise<string | null> {
  try {
    const response = await fetch(
      `https://api.github.com/repos/${REPO_PATH}/releases/latest`,
      {
        headers: { accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!response.ok) return null;

    const release = (await response.json()) as Release;
    const size = release.assets?.find((asset) => asset.name === INSTALLER_ASSET)?.size;
    return size && size > 0 ? `${(size / 1024 / 1024).toFixed(1)} MB` : null;
  } catch {
    return null;
  }
}
