// Offline build: one set of pictures for every screen. The hosted build uses picture-files.site.ts instead.
export const full = import.meta.glob<string>('../tex/*.{avif,webp}', { eager: true, query: '?url', import: 'default' });
export const small: Record<string, string> = {};
export const strip: Record<string, string> = {};
