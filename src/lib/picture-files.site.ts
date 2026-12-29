// Hosted build: phones get their own small set.
export const full = import.meta.glob<string>('../tex/*.{avif,webp}', { eager: true, query: '?url', import: 'default' });
export const small = import.meta.glob<string>('../tex/small/*.{avif,webp}', { eager: true, query: '?url', import: 'default' });
export const strip = import.meta.glob<string>('../strip/*.{avif,webp}', { eager: true, query: '?url', import: 'default' });
