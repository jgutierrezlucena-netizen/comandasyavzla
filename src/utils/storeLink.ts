export function buildStoreAccessUrl(
  restaurantName: string,
  origin?: string
): string {
  const base =
    origin || (typeof window !== 'undefined' ? window.location.origin : '');
  const cleanName = restaurantName.trim().slice(0, 80) || 'Mi-Restaurante';
  const slug = cleanName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const safeSlug = encodeURIComponent(slug || 'Mi-Restaurante');
  return `${base}/#${safeSlug}`;
}

export function buildStoreInviteMessage(
  restaurantName: string,
  origin?: string
): string {
  const cleanName = restaurantName.trim().slice(0, 80) || 'Mi Restaurante';
  const url = buildStoreAccessUrl(cleanName, origin);
  return `${cleanName} — Favor de ingresar al sistema:\n${url}`;
}

function sanitizeLocalSlug(raw: string): string {
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }
  return decoded
    .replace(/^#\/?/, '')
    .replace(/^\/+/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s.&'-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

export function getStorePromptFromUrl(): {
  localName: string;
  hasAccessPrompt: boolean;
} {
  if (typeof window === 'undefined') {
    return { localName: '', hasAccessPrompt: false };
  }

  const hashValue = window.location.hash || '';
  const fromHash =
    hashValue && hashValue !== '#' && hashValue !== '#/'
      ? sanitizeLocalSlug(hashValue)
      : '';

  const pathname = window.location.pathname || '';
  const isReservedPath =
    pathname === '/' ||
    pathname === '/index.html' ||
    pathname.startsWith('/src/') ||
    pathname.startsWith('/assets/');
  const fromPath = !isReservedPath ? sanitizeLocalSlug(pathname) : '';

  const params = new URLSearchParams(window.location.search);
  const rawQueryLocal = params.get('local') || '';
  const rawPrompt = params.get('acceso') || '';
  const fromQuery = rawQueryLocal ? sanitizeLocalSlug(rawQueryLocal) : '';

  const localName = fromHash || fromPath || fromQuery;

  return {
    localName,
    hasAccessPrompt:
      Boolean(localName) ||
      rawPrompt.toLowerCase().includes('favor') ||
      rawPrompt.toLowerCase().includes('ingresar'),
  };
}
