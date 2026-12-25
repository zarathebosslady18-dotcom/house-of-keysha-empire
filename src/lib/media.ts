import heroPenthouse from '../assets/images/hero_dubai_penthouse_1795733888125.jpg';

export type GalleryCategory = 'keysha' | 'duo' | 'becky';

export interface EditorialMediaItem {
  id: string;
  src: string;
  thumbSrc?: string;
  title: string;
  caption: string;
  alt: string;
  category: GalleryCategory;
  aspect: '16:9' | '3:4';
  linkedPackageId: string;
  linkedServiceLabel: string;
}

export const HERO_MEDIA: EditorialMediaItem = {
  id: 'hero-penthouse',
  src: heroPenthouse,
  title: 'Dubai Private Penthouse',
  caption: 'Private obsidian and burnished-gold suite overlooking the Dubai skyline.',
  alt: 'Luxury obsidian and burnished gold penthouse salon overlooking Dubai at night',
  category: 'keysha',
  aspect: '16:9',
  linkedPackageId: 'curated',
  linkedServiceLabel: '1-Hour Curated · Mistress Keysha',
};

const KEYSHA_PHOTO_SPECS: Array<{
  id: string;
  ext: 'jpg' | 'png';
  title: string;
  caption: string;
  linkedPackageId: string;
  linkedServiceLabel: string;
}> = [
  {
    id: 'oASukwx',
    ext: 'jpg',
    title: 'Mistress Keysha — I',
    caption: 'Mistress Keysha · Signature Dubai domination portrait.',
    linkedPackageId: 'curated',
    linkedServiceLabel: '1-Hour Curated',
  },
  {
    id: 'oASueuj',
    ext: 'jpg',
    title: 'Mistress Keysha — II',
    caption: 'Mistress Keysha · Luxury evening couture & foot worship.',
    linkedPackageId: 'taste',
    linkedServiceLabel: '30-Minute Taste',
  },
  {
    id: 'oASuUMB',
    ext: 'jpg',
    title: 'Mistress Keysha — III',
    caption: 'Mistress Keysha · Commanding obedience & collar protocol.',
    linkedPackageId: 'puppet',
    linkedServiceLabel: 'Puppet Training',
  },
  {
    id: 'oASuSnV',
    ext: 'jpg',
    title: 'Mistress Keysha — IV',
    caption: 'Mistress Keysha · Structured bondage & restraint.',
    linkedPackageId: 'doll',
    linkedServiceLabel: 'Broken Doll',
  },
  {
    id: 'oASug6P',
    ext: 'jpg',
    title: 'Mistress Keysha — V',
    caption: 'Mistress Keysha · Unrestricted God Mode penthouse access.',
    linkedPackageId: 'god',
    linkedServiceLabel: 'God Mode',
  },
  {
    id: 'oASu4F1',
    ext: 'jpg',
    title: 'Mistress Keysha — VI',
    caption: 'Mistress Keysha · Gold & obsidian tailored domination.',
    linkedPackageId: 'curated',
    linkedServiceLabel: '1-Hour Curated',
  },
  {
    id: 'oASu6cF',
    ext: 'jpg',
    title: 'Mistress Keysha — VII',
    caption: 'Mistress Keysha · Poised verbal control & collar protocol.',
    linkedPackageId: 'puppet',
    linkedServiceLabel: 'Puppet Training',
  },
  {
    id: 'oASuP8g',
    ext: 'jpg',
    title: 'Mistress Keysha — VIII',
    caption: 'Mistress Keysha · Exclusive Dubai domination portfolio.',
    linkedPackageId: 'god',
    linkedServiceLabel: 'God Mode',
  },
  {
    id: 'oASus9a',
    ext: 'jpg',
    title: 'Mistress Keysha — IX',
    caption: 'Mistress Keysha · High-contrast bondage & impact play.',
    linkedPackageId: 'doll',
    linkedServiceLabel: 'Broken Doll',
  },
  {
    id: 'oASuLAJ',
    ext: 'jpg',
    title: 'Mistress Keysha — X',
    caption: 'Mistress Keysha · Private appointment glamour.',
    linkedPackageId: 'curated',
    linkedServiceLabel: '1-Hour Curated',
  },
  {
    id: 'oASuQwv',
    ext: 'jpg',
    title: 'Mistress Keysha — XI',
    caption: 'Mistress Keysha · Evening elegance & foot worship.',
    linkedPackageId: 'taste',
    linkedServiceLabel: '30-Minute Taste',
  },
  {
    id: 'oASuZtR',
    ext: 'jpg',
    title: 'Mistress Keysha — XII',
    caption: 'Mistress Keysha · Sovereign presence & obedience.',
    linkedPackageId: 'puppet',
    linkedServiceLabel: 'Puppet Training',
  },
  {
    id: 'oASubMN',
    ext: 'png',
    title: 'Mistress Keysha — XIII',
    caption: 'Mistress Keysha · Studio portrait edition.',
    linkedPackageId: 'god',
    linkedServiceLabel: 'God Mode',
  },
  {
    id: 'oASumPI',
    ext: 'png',
    title: 'Mistress Keysha — XIV',
    caption: 'Mistress Keysha · Private lounge restraint & denial.',
    linkedPackageId: 'doll',
    linkedServiceLabel: 'Broken Doll',
  },
  {
    id: 'oASA9cX',
    ext: 'png',
    title: 'Mistress Keysha — XV',
    caption: 'Mistress Keysha · Signature Empire domination frame.',
    linkedPackageId: 'curated',
    linkedServiceLabel: '1-Hour Curated',
  },
  {
    id: 'oASAHSn',
    ext: 'png',
    title: 'Mistress Keysha — XVI',
    caption: 'Mistress Keysha · Dubai elite showcase.',
    linkedPackageId: 'god',
    linkedServiceLabel: 'God Mode',
  },
];

export const KEYSHA_MEDIA: EditorialMediaItem[] = KEYSHA_PHOTO_SPECS.map((item) => ({
  id: `keysha-${item.id}`,
  src: `https://iili.io/${item.id}.${item.ext}`,
  thumbSrc: `https://iili.io/${item.id}.th.${item.ext}`,
  title: item.title,
  caption: item.caption,
  alt: `${item.title} (${item.linkedServiceLabel}) — Mistress Keysha Dubai`,
  category: 'keysha',
  aspect: '3:4',
  linkedPackageId: item.linkedPackageId,
  linkedServiceLabel: item.linkedServiceLabel,
}));

export const DUO_MEDIA: EditorialMediaItem[] = [
  {
    id: 'keysha-becky-throne',
    src: '/assets/aistudio/03_9d4c5504.jpg',
    title: 'Mistress Keysha & Becky — Throne',
    caption: 'Mistress Keysha in command with Becky at her side and a suited submissive kneeling.',
    alt: 'Mistress Keysha seated in black leather with Becky kneeling beside her and a suited submissive',
    category: 'duo',
    aspect: '3:4',
    linkedPackageId: 'royal_duo',
    linkedServiceLabel: 'Royal Duo: Keysha & Becky',
  },
  {
    id: 'keysha-becky-command',
    src: '/assets/aistudio/10_bdc13990.jpg',
    title: 'Absolute Obedience',
    caption: 'Mistress Keysha presiding over the suite with Becky and a devoted submissive.',
    alt: 'Mistress Keysha standing in black leather with Becky and a kneeling submissive in a private suite',
    category: 'duo',
    aspect: '3:4',
    linkedPackageId: 'royal_duo',
    linkedServiceLabel: 'Royal Duo: Keysha & Becky',
  },
  {
    id: 'keysha-becky-lounge',
    src: '/assets/aistudio/06_fd3ab1a0.jpg',
    title: 'House of Keysha Lounge',
    caption: 'Mistress Keysha and Becky in the private crimson lounge suite.',
    alt: 'Mistress Keysha and Becky inside the House of Keysha crimson lounge',
    category: 'duo',
    aspect: '3:4',
    linkedPackageId: 'royal_duo',
    linkedServiceLabel: 'Royal Duo: Keysha & Becky',
  },
  {
    id: 'keysha-becky-audience',
    src: '/assets/aistudio/01_e523e0dd.jpg',
    title: 'Private Audience',
    caption: 'Mistress Keysha seated with Becky beside her during a private duo dynamic.',
    alt: 'Mistress Keysha seated with Becky during a private Dubai duo session',
    category: 'duo',
    aspect: '3:4',
    linkedPackageId: 'royal_duo',
    linkedServiceLabel: 'Royal Duo: Keysha & Becky',
  },
];

const BECKY_PHOTO_SPECS: Array<{
  id: string;
  ext: 'jpg' | 'png';
  title: string;
  caption: string;
  linkedPackageId: string;
  linkedServiceLabel: string;
}> = [
  // New 20 Becky photos linked directly to Becky's signature services
  {
    id: 'oASDDIR',
    ext: 'jpg',
    title: 'Becky — Catgirl & Pet I',
    caption: 'Becky · Signature playful catgirl & devoted pet roleplay session.',
    linkedPackageId: 'becky_pet',
    linkedServiceLabel: "Becky's Pet & Catgirl",
  },
  {
    id: 'oASDZmv',
    ext: 'jpg',
    title: 'Becky — Oral Devotion I',
    caption: 'Becky · Direct, unhurried oral-focused private session.',
    linkedPackageId: 'dumpster',
    linkedServiceLabel: 'Cum Dumpster',
  },
  {
    id: 'oASDL7a',
    ext: 'jpg',
    title: 'Becky — Filmed Showcase I',
    caption: 'Becky · Private filmed Pornstar session with curated looks.',
    linkedPackageId: 'pornstar',
    linkedServiceLabel: 'Pornstar (Filmed)',
  },
  {
    id: 'oASbHrX',
    ext: 'png',
    title: 'Becky — Royal Duo Muse I',
    caption: 'Becky · Devoted companion beside Mistress Keysha in a Duo session.',
    linkedPackageId: 'royal_duo',
    linkedServiceLabel: 'Royal Duo: Keysha & Becky',
  },
  {
    id: 'oASbd2n',
    ext: 'png',
    title: 'Becky — Catgirl & Pet II',
    caption: 'Becky · Sensual pet & worship dynamic in the Dubai suite.',
    linkedPackageId: 'becky_pet',
    linkedServiceLabel: "Becky's Pet & Catgirl",
  },
  {
    id: 'oASbfI4',
    ext: 'png',
    title: 'Becky — Filmed Showcase II',
    caption: 'Becky · Curated wardrobe & studio lighting for filmed sessions.',
    linkedPackageId: 'pornstar',
    linkedServiceLabel: 'Pornstar (Filmed)',
  },
  {
    id: 'oASb3kG',
    ext: 'jpg',
    title: 'Becky — Oral Devotion II',
    caption: 'Becky · Deep throat, blowjob, facial worship & rimming specialist.',
    linkedPackageId: 'dumpster',
    linkedServiceLabel: 'Cum Dumpster',
  },
  {
    id: 'oASbqhl',
    ext: 'jpg',
    title: 'Becky — Catgirl & Pet III',
    caption: 'Becky · Playful pet roleplay & attentive sensual worship.',
    linkedPackageId: 'becky_pet',
    linkedServiceLabel: "Becky's Pet & Catgirl",
  },
  {
    id: 'oASbBQ2',
    ext: 'jpg',
    title: 'Becky — Filmed Showcase III',
    caption: 'Becky · Full production Pornstar experience with wardrobe changes.',
    linkedPackageId: 'pornstar',
    linkedServiceLabel: 'Pornstar (Filmed)',
  },
  {
    id: 'oASboE7',
    ext: 'jpg',
    title: 'Becky — Oral Devotion III',
    caption: 'Becky · Intense oral-focused private appointment.',
    linkedPackageId: 'dumpster',
    linkedServiceLabel: 'Cum Dumpster',
  },
  {
    id: 'oASbx49',
    ext: 'jpg',
    title: 'Becky — Royal Duo Muse II',
    caption: 'Becky · Available alongside Mistress Keysha for Duo appointments.',
    linkedPackageId: 'royal_duo',
    linkedServiceLabel: 'Royal Duo: Keysha & Becky',
  },
  {
    id: 'oASbI2e',
    ext: 'jpg',
    title: 'Becky — Catgirl & Pet IV',
    caption: 'Becky · Custom catgirl roleplay & sensual devotion.',
    linkedPackageId: 'becky_pet',
    linkedServiceLabel: "Becky's Pet & Catgirl",
  },
  {
    id: 'oASbTYu',
    ext: 'jpg',
    title: 'Becky — Filmed Showcase IV',
    caption: 'Becky · Private filmed content & tailored fantasy direction.',
    linkedPackageId: 'pornstar',
    linkedServiceLabel: 'Pornstar (Filmed)',
  },
  {
    id: 'oASbukb',
    ext: 'jpg',
    title: 'Becky — Oral Devotion IV',
    caption: 'Becky · Deep throat & facial worship private menu.',
    linkedPackageId: 'dumpster',
    linkedServiceLabel: 'Cum Dumpster',
  },
  {
    id: 'oASb5Tx',
    ext: 'jpg',
    title: 'Becky — Catgirl & Pet V',
    caption: 'Becky · Signature pink-accented pet dynamic.',
    linkedPackageId: 'becky_pet',
    linkedServiceLabel: "Becky's Pet & Catgirl",
  },
  {
    id: 'oASbcCB',
    ext: 'jpg',
    title: 'Becky — Royal Duo Muse III',
    caption: 'Becky · Reserve a Royal Duo with Mistress Keysha & Becky.',
    linkedPackageId: 'royal_duo',
    linkedServiceLabel: 'Royal Duo: Keysha & Becky',
  },
  {
    id: 'oASblEP',
    ext: 'jpg',
    title: 'Becky — Filmed Showcase V',
    caption: 'Becky · Exclusive 2-hour filmed Pornstar session.',
    linkedPackageId: 'pornstar',
    linkedServiceLabel: 'Pornstar (Filmed)',
  },
  {
    id: 'oASbE3F',
    ext: 'jpg',
    title: 'Becky — Oral Devotion V',
    caption: 'Becky · Unfiltered oral devotion in the private Dubai suite.',
    linkedPackageId: 'dumpster',
    linkedServiceLabel: 'Cum Dumpster',
  },
  {
    id: 'oASbMva',
    ext: 'jpg',
    title: 'Becky — Catgirl & Pet VI',
    caption: 'Becky · Attentive pet worship & playful roleplay.',
    linkedPackageId: 'becky_pet',
    linkedServiceLabel: "Becky's Pet & Catgirl",
  },
  {
    id: 'oASbVyJ',
    ext: 'jpg',
    title: 'Becky — Filmed Showcase VI',
    caption: 'Becky · Private filmed showcase & wardrobe styling.',
    linkedPackageId: 'pornstar',
    linkedServiceLabel: 'Pornstar (Filmed)',
  },
  // Original 6 Becky portraits preserved & linked to her services
  {
    id: 'oA8tSB1',
    ext: 'jpg',
    title: 'Becky — Portrait I',
    caption: 'Becky · Available for solo pet sessions or Royal Duo with Mistress Keysha.',
    linkedPackageId: 'royal_duo',
    linkedServiceLabel: 'Royal Duo: Keysha & Becky',
  },
  {
    id: 'oA8tvLP',
    ext: 'jpg',
    title: 'Becky — Portrait II',
    caption: 'Becky · Signature sensual worship & catgirl roleplay.',
    linkedPackageId: 'becky_pet',
    linkedServiceLabel: "Becky's Pet & Catgirl",
  },
  {
    id: 'oA8teIV',
    ext: 'jpg',
    title: 'Becky — Portrait III',
    caption: 'Becky · Studio look for private filmed Pornstar appointments.',
    linkedPackageId: 'pornstar',
    linkedServiceLabel: 'Pornstar (Filmed)',
  },
  {
    id: 'oA8tkhB',
    ext: 'jpg',
    title: 'Becky — Portrait IV',
    caption: 'Becky · Private Dubai suite oral-focused session.',
    linkedPackageId: 'dumpster',
    linkedServiceLabel: 'Cum Dumpster',
  },
  {
    id: 'oA8tgrg',
    ext: 'jpg',
    title: 'Becky — Portrait V',
    caption: 'Becky · Editorial showcase for solo & duo bookings.',
    linkedPackageId: 'becky_pet',
    linkedServiceLabel: "Becky's Pet & Catgirl",
  },
  {
    id: 'oA8t42a',
    ext: 'jpg',
    title: 'Becky — Portrait VI',
    caption: 'Becky · Reserve directly in the Booking Studio below.',
    linkedPackageId: 'royal_duo',
    linkedServiceLabel: 'Royal Duo: Keysha & Becky',
  },
];

export const BECKY_MEDIA: EditorialMediaItem[] = BECKY_PHOTO_SPECS.map((item) => ({
  id: `becky-${item.id}`,
  src: `https://iili.io/${item.id}.${item.ext}`,
  thumbSrc: `https://iili.io/${item.id}.th.${item.ext}`,
  title: item.title,
  caption: item.caption,
  alt: `${item.title} (${item.linkedServiceLabel}) — Becky at House of Keysha Dubai`,
  category: 'becky',
  aspect: '3:4',
  linkedPackageId: item.linkedPackageId,
  linkedServiceLabel: item.linkedServiceLabel,
}));

export const GALLERY_MEDIA: EditorialMediaItem[] = [...KEYSHA_MEDIA, ...DUO_MEDIA, ...BECKY_MEDIA];
