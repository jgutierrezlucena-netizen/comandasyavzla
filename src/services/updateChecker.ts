import pkg from '../../package.json';

export interface UpdateInfo {
  version: string;
  url: string;
  notes: string;
}

interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  html_url?: string;
  body?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubReleaseAsset[];
}

export const GITHUB_REPO_SLUG = 'jgutierrezlucena-netizen/comandasyavzla';
export const GITHUB_RELEASES_LATEST_URL = `https://api.github.com/repos/${GITHUB_REPO_SLUG}/releases/latest`;
export const CURRENT_APP_VERSION: string = (pkg.version || '0.0.0').trim();

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string;
}

function parseSemver(raw: string): ParsedSemver | null {
  const cleaned = raw.trim().replace(/^v/i, '').split('+')[0];
  if (!cleaned) return null;

  const [corePart, ...preParts] = cleaned.split('-');
  const segments = corePart.split('.');
  if (segments.length === 0 || segments.some((s) => !/^\d+$/.test(s))) {
    return null;
  }

  return {
    major: Number(segments[0] || 0),
    minor: Number(segments[1] || 0),
    patch: Number(segments[2] || 0),
    prerelease: preParts.join('-'),
  };
}

export function normalizeVersionLabel(raw: string): string {
  return raw.trim().replace(/^v/i, '');
}

/**
 * Compara dos versiones semánticas (vX.Y.Z).
 * Devuelve 1 si `remote > current`, -1 si `remote < current`, 0 si son iguales o inválidas.
 */
export function compareSemver(remote: string, current: string): number {
  const a = parseSemver(remote);
  const b = parseSemver(current);
  if (!a || !b) return 0;

  if (a.major !== b.major) return a.major > b.major ? 1 : -1;
  if (a.minor !== b.minor) return a.minor > b.minor ? 1 : -1;
  if (a.patch !== b.patch) return a.patch > b.patch ? 1 : -1;

  if (a.prerelease === b.prerelease) return 0;
  if (!a.prerelease && b.prerelease) return 1;
  if (a.prerelease && !b.prerelease) return -1;
  return a.prerelease.localeCompare(b.prerelease, undefined, { numeric: true });
}

export function isSafeUpdateUrl(rawUrl: string | undefined): rawUrl is string {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function pickDownloadUrl(release: GitHubReleaseResponse): string | null {
  if (Array.isArray(release.assets)) {
    const exeAsset = release.assets.find(
      (asset) =>
        typeof asset?.name === 'string' &&
        asset.name.toLowerCase().endsWith('.exe') &&
        isSafeUpdateUrl(asset.browser_download_url)
    );
    if (exeAsset?.browser_download_url) {
      return exeAsset.browser_download_url;
    }
  }

  if (isSafeUpdateUrl(release.html_url)) {
    return release.html_url;
  }

  return null;
}

/**
 * Consulta silenciosamente el último release en GitHub.
 * Devuelve información de actualización si la versión remota es mayor a la actual, o `null` en cualquier otro caso.
 */
export async function checkForAppUpdate(
  currentVersion: string = CURRENT_APP_VERSION
): Promise<UpdateInfo | null> {
  if (typeof fetch !== 'function') return null;

  try {
    const response = await fetch(GITHUB_RELEASES_LATEST_URL, {
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
      },
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as GitHubReleaseResponse;
    if (!data || data.draft || data.prerelease || typeof data.tag_name !== 'string') {
      return null;
    }

    if (compareSemver(data.tag_name, currentVersion) <= 0) {
      return null;
    }

    const downloadUrl = pickDownloadUrl(data);
    if (!downloadUrl) {
      return null;
    }

    return {
      version: normalizeVersionLabel(data.tag_name),
      url: downloadUrl,
      notes: typeof data.body === 'string' ? data.body.trim() : '',
    };
  } catch {
    return null;
  }
}
