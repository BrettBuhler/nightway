import { full, small, strip } from './picture-files';

const find = (set: Record<string, string>, name: string) => Object.entries(set).find(([k]) => k.replace(/^.*\/|\.\w+$/g, '') === name)![1];
/** The street as one long picture, for phones. Only the hosted build has it. */
export const hasStrip = Object.keys(strip).length > 0;
export const stripUrl = (name: string) => find(strip, name);

/** Far down the road, so they download after the street is showing. */
export const LATER = ['field', 'metal', 'shingle'];
const NAMES = ['trees', 'trees-normal', ...['road', 'walk', 'gravel', 'bitumen', 'brick', 'grass', 'concrete'].flatMap((n) => [n, `${n}-detail`])];
const asked = new Map<string, Promise<HTMLImageElement>>();

/** One surface picture. Asking twice gives the same download. */
export const picture = (name: string, phone: boolean) => {
  let p = asked.get(name); if (p) return p;
  const set = phone && Object.keys(small).length ? small : full, url = find(set, name), image = new Image();
  if (!url.startsWith('data:')) image.crossOrigin = 'anonymous';
  image.src = url; p = image.decode().then(() => image); asked.set(name, p); return p;
};
/** Starts the downloads for the opening street. The page does this first, before the code that draws it has arrived. */
export const startPictures = (phone: boolean) => NAMES.forEach((n) => picture(n, phone).catch(() => {})); // createScene reports a failure
