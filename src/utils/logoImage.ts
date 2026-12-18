export async function optimizeLogoImage(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
      el.src = objectUrl;
    });

    const maxWidth = 260;
    const maxHeight = 140;
    const scale = Math.min(1, maxWidth / img.width, maxHeight / img.height);
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo procesar la imagen.');
    ctx.drawImage(img, 0, 0, width, height);

    const pngDataUrl = canvas.toDataURL('image/png');
    if (pngDataUrl.length <= 75000) return pngDataUrl;

    const webpDataUrl = canvas.toDataURL('image/webp', 0.82);
    if (webpDataUrl.length <= 75000) return webpDataUrl;

    const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.78);
    if (jpegDataUrl.length <= 75000) return jpegDataUrl;

    throw new Error('La imagen sigue siendo muy pesada. Prueba con un logo más simple.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function optimizeDishImage(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo leer la foto del platillo.'));
      el.src = objectUrl;
    });

    const maxWidth = 480;
    const maxHeight = 360;
    const scale = Math.min(1, maxWidth / img.width, maxHeight / img.height);
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo procesar la foto.');
    ctx.drawImage(img, 0, 0, width, height);

    const webpDataUrl = canvas.toDataURL('image/webp', 0.82);
    if (webpDataUrl.length <= 75000) return webpDataUrl;

    const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.78);
    if (jpegDataUrl.length <= 75000) return jpegDataUrl;

    canvas.width = Math.max(1, Math.round(width * 0.75));
    canvas.height = Math.max(1, Math.round(height * 0.75));
    const ctx2 = canvas.getContext('2d');
    if (!ctx2) throw new Error('No se pudo procesar la foto.');
    ctx2.drawImage(img, 0, 0, canvas.width, canvas.height);

    const webpSmall = canvas.toDataURL('image/webp', 0.75);
    if (webpSmall.length <= 75000) return webpSmall;

    const jpegSmall = canvas.toDataURL('image/jpeg', 0.72);
    if (jpegSmall.length <= 75000) return jpegSmall;

    throw new Error('La imagen sigue siendo muy pesada. Selecciona una foto de menor resolución.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function getRestaurantInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (words.length === 0) return 'LC';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}
