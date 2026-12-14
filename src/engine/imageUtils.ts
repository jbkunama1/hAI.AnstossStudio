/**
 * Resizes an uploaded image file to a compact max 160x160 PNG data URL
 * so custom club logos persist cleanly in browser localStorage.
 */
export function processLogoUpload(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Bitte wähle eine gültige Bilddatei (PNG, JPG, WebP oder SVG).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Datei konnte nicht gelesen werden.'));
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onerror = () => reject(new Error('Bildformat konnte nicht verarbeitet werden.'));
      img.onload = () => {
        const maxSize = 160;
        let width = img.width || maxSize;
        let height = img.height || maxSize;

        if (width > height) {
          if (width > maxSize) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          }
        } else if (height > maxSize) {
          width = Math.round((width * maxSize) / height);
          height = maxSize;
        }

        const canvas = document.createElement('canvas');
        canvas.width = maxSize;
        canvas.height = maxSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }

        ctx.clearRect(0, 0, maxSize, maxSize);
        const offsetX = Math.round((maxSize - width) / 2);
        const offsetY = Math.round((maxSize - height) / 2);
        ctx.drawImage(img, offsetX, offsetY, width, height);

        resolve(canvas.toDataURL('image/png'));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}
