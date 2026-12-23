// Five real pumper-tenders, plus the federal design vehicle. Colours, cab shape and axle counts follow
// CustomFIRE's photos and published "weight with water" figures. The 3D models are simplified drawings.
export interface Theme {
  paint: string;   // main panels of the site
  onPaint: string; // text on paint
  trim: string;    // reflective stripe
  accent: string;  // readable on white
}

export interface TruckSpec {
  id: string;
  name: string;
  town: string;
  tons: number;
  rear: 1 | 2;
  chassis: 'conventional' | 'cabover';
  crew: boolean;
  lettering: string[];
  letterColor: string;
  look: 'brule' | 'boscobel' | 'superior' | 'sharon' | 'glarus' | 'federal';
  body: string;
  source?: string;
  theme: Theme;
}

const cf = 'https://www.customfire.com/trucks/';

export const TRUCKS: TruckSpec[] = [
  {
    id: 'brule', name: 'Brule', town: 'Brule Fire Department', tons: 20.4, rear: 1, chassis: 'conventional', crew: false,
    lettering: ['BRULE', 'FIRE DEPT'], letterColor: '#22301a', look: 'brule', body: '#c3d42a',
    source: cf + 'brules-tender-pumper/',
    theme: { paint: '#c8da2e', onPaint: '#14180a', trim: '#f4f6f0', accent: '#59630a' },
  },
  {
    id: 'boscobel', name: 'Boscobel', town: 'Boscobel Rural Fire District', tons: 23.5, rear: 2, chassis: 'conventional', crew: false,
    lettering: ['BOSCOBEL RURAL', 'DISTRICT', 'NO. 1'], letterColor: '#f1d58a', look: 'boscobel', body: '#c4151c',
    source: cf + 'boscobel-pumper-tender/',
    theme: { paint: '#c4151c', onPaint: '#ffffff', trim: '#d8dde2', accent: '#b01218' },
  },
  {
    id: 'superior', name: 'Superior', town: 'Town of Superior', tons: 25.3, rear: 2, chassis: 'conventional', crew: false,
    lettering: ['TOWN OF SUPERIOR', 'VOL', 'FIRE DEPT'], letterColor: '#f1d58a', look: 'superior', body: '#d3221b',
    source: cf + 'town-of-superiors-tandem-pumper-tender/',
    theme: { paint: '#d92b20', onPaint: '#ffffff', trim: '#ffffff', accent: '#bd1f16' },
  },
  {
    id: 'sharon', name: 'Sharon', town: 'Town of Sharon', tons: 27.2, rear: 2, chassis: 'conventional', crew: true,
    lettering: ['SHARON', 'FIRE DEPT'], letterColor: '#ffffff', look: 'sharon', body: '#cc1a1f',
    source: cf + 'sharons-pumper-tender/',
    theme: { paint: '#17171b', onPaint: '#ffffff', trim: '#d61f26', accent: '#b5151c' },
  },
  {
    id: 'glarus', name: 'New Glarus', town: 'New Glarus Fire District', tons: 30.1, rear: 2, chassis: 'cabover', crew: true,
    lettering: ['NEW GLARUS', 'FIRE DIST.'], letterColor: '#e8bd55', look: 'glarus', body: '#a80f17',
    source: cf + 'new-glaruss-tandem-pumper-tender/',
    theme: { paint: '#8e0d15', onPaint: '#fbe7b4', trim: '#e8bd55', accent: '#8e0d15' },
  },
  {
    id: 'federal', name: 'Federal maximum', town: 'EV3 rating vehicle, not a real truck', tons: 43, rear: 2, chassis: 'cabover', crew: false,
    lettering: ['EV3', '86,000 LB'], letterColor: '#ffb000', look: 'federal', body: '#4a5158',
    source: 'https://www.fhwa.dot.gov/bridge/loadrating/fast1410_qa.pdf',
    theme: { paint: '#2b3036', onPaint: '#ffffff', trim: '#ffb000', accent: '#8a5a00' },
  },
];
