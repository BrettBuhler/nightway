// Every word on the site lives here. Edit this file to change the copy.
// `s` is how far along the road something sits (0 to 15000). `side` is -1 for left, 1 for right.

export const name = 'Nightway';
export const book = 'Book a pickup';

/** Painted on the road. Keep lines to about 10 letters. */
export const paint = [
  { s: 842, size: 70, lines: ['ASLEEP', 'BY TEN.', 'DELIVERED', 'BY SIX.'] },
  { s: 6990, size: 76, lines: ['YOU SLEEP.', 'WE DRIVE.'] },
  { s: 10330, size: 76, lines: ['WEATHER IS', 'OUR JOB.'] },
  { s: 15330, size: 78, lines: ['BEFORE', 'YOU’RE UP.'] },
];

export type Stop = {
  id: string;
  kind: 'intro' | 'step' | 'text' | 'track' | 'price' | 'quote';
  s: number;
  /** Position on phones, when it needs to differ. */
  phone?: number;
  side: -1 | 0 | 1;
  title: string;
  body: string;
  label?: string;
};

/** Rooftops, road signs and barns, in driving order. */
export const stops: Stop[] = [
  { id: 'intro', kind: 'intro', s: 640, phone: 1450, side: 1, title: 'The overnight courier for Alberta', body: 'Hand it over after dinner. It’s on their step before breakfast, anywhere between Edmonton and Calgary.' },
  { id: 'how', kind: 'step', s: 1980, side: -1, label: 'Before 10 PM', title: 'Leave it on your step', body: 'Book by nine. We knock once, scan it, and send you a photo.' },
  { id: 'how-2', kind: 'step', s: 2450, side: 1, label: 'All night', title: 'One van, one driver', body: 'Your parcel is loaded once and stays put. Nothing gets thrown between trucks.' },
  { id: 'how-3', kind: 'step', s: 2920, side: -1, label: 'By 6 AM', title: 'There when they wake', body: 'You get a second photo, taken on their step. If we’re late, it’s free.' },
  { id: 'depot', kind: 'text', s: 4250, side: 1, title: 'Sorted once, by people', body: 'Every parcel crosses this floor between eleven and midnight. Then the doors close and the vans go.' },
  { id: 'track', kind: 'track', s: 6250, side: -1, title: 'Where’s my parcel?', body: 'Type any tracking number. We’ll find it.' },
  { id: 'prices', kind: 'price', s: 11500, side: 0, label: 'Envelope', title: '$14', body: 'Up to 1 kg. Contracts, keys, passports.' },
  { id: 'prices-2', kind: 'price', s: 12050, side: 0, label: 'Box', title: '$22', body: 'Up to 15 kg. Most of what we carry.' },
  { id: 'prices-3', kind: 'price', s: 12600, side: 0, label: 'Bulky', title: '$48', body: 'Up to 60 kg. Two of us come, so you don’t lift.' },
  { id: 'words', kind: 'quote', s: 13300, side: -1, title: 'The part was on the bench before my crew was.', body: 'Machine shop, Red Deer' },
  { id: 'words-2', kind: 'quote', s: 13900, side: 1, title: 'I ship the cake at nine and stop worrying at six.', body: 'Bakery, Edmonton' },
];

export const nav = [
  { to: 'how', text: 'How it works' },
  { to: 'track', text: 'Track' },
  { to: 'prices', text: 'Prices' },
];

export const track = {
  label: 'Tracking number',
  button: 'Find it',
  found: (code: string) => `${code} is in this van. Look down.`,
  empty: 'Type a number first. Any number works.',
};

export const morning = {
  title: 'Tonight’s van leaves at ten',
  body: 'Tell us where it’s going. The price is the price, with no fuel fee and no surprise at the door.',
  from: 'Pick up from',
  to: 'Deliver to',
  size: 'What are you sending?',
  towns: ['Edmonton', 'Leduc', 'Wetaskiwin', 'Ponoka', 'Red Deer', 'Olds', 'Airdrie', 'Calgary'],
  sizes: [
    { name: 'Envelope', price: 14 },
    { name: 'Box', price: 22 },
    { name: 'Bulky', price: 48 },
  ],
  submit: 'Book it',
  same: 'Pick two different towns.',
  done: (size: string, from: string, to: string, price: number) => `${size}, ${from} to ${to}, $${price}. On a real site you’d be booked. This is a concept, so sleep well.`,
  faqTitle: 'Before you hand it over',
  faq: [
    ['What if nobody’s home?', 'Good. We leave it on the step at night, so nobody needs to be up. Choose a side door or a porch box if you prefer.'],
    ['What if the roads are bad?', 'We leave earlier. If the highway closes, we call you before midnight and you don’t pay.'],
    ['Can I send something fragile?', 'Yes. It rides in one van with one driver. Tell us when you book and it goes in the front.'],
    ['What won’t you carry?', 'Pets, fuel, cash, and anything over 60 kg.'],
  ],
  footer: 'A concept site by Brett Buhler. Nightway is a made-up business, and its customers are too.',
};
