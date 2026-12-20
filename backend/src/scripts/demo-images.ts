/**
 * Original, license-free product illustrations for the demo catalog (simple flat
 * line-art SVGs drawn here). Each product gets a colour variant so the grid isn't uniform.
 */

export type Shape =
  | 'bed' | 'sofa' | 'table' | 'chair' | 'wardrobe' | 'mattress' | 'desk' | 'office_chair'
  | 'fridge' | 'washer' | 'ac' | 'tv' | 'microwave' | 'purifier' | 'dishwasher'
  | 'kitchen' | 'storage' | 'lamp' | 'decor';

const BACKGROUNDS = ['#EDE7DC', '#E4EBE2', '#F1E6DA', '#E8E6EF', '#E6EEF0', '#F3EBDD'];
const ACCENTS = ['#173D32', '#7C5A3C', '#5E7F6F', '#A0522D', '#3E5C76', '#8B6F47', '#4A4A48'];
const SOFT = ['#A8B9A5', '#D9C3A5', '#C9D6DF', '#E3C9B8', '#B8C4A6', '#CFC6E0'];

function hash(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

/** Drawing primitives inside a 400×300 canvas; the floor line sits at y = 250. */
function body(shape: Shape, a: string, s: string): string {
  const st = `stroke="${a}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"`;
  switch (shape) {
    case 'bed':
      return `<rect x="70" y="95" width="40" height="155" rx="8" fill="${a}"/><rect x="100" y="165" width="240" height="55" rx="10" fill="${s}" ${st}/><rect x="110" y="140" width="75" height="32" rx="14" fill="#fff" ${st}/><rect x="190" y="150" width="140" height="22" rx="8" fill="${a}" opacity=".85"/><path d="M110 220v30M330 220v30" ${st}/>`;
    case 'sofa':
      return `<rect x="85" y="115" width="230" height="75" rx="18" fill="${s}" ${st}/><rect x="65" y="150" width="45" height="80" rx="16" fill="${a}"/><rect x="290" y="150" width="45" height="80" rx="16" fill="${a}"/><rect x="105" y="180" width="190" height="45" rx="10" fill="${s}" ${st}/><path d="M200 182v40M95 230v20M305 230v20" ${st}/>`;
    case 'table':
      return `<rect x="80" y="140" width="240" height="22" rx="6" fill="${a}"/><path d="M105 162v88M295 162v88M140 162l-12 88M260 162l12 88" ${st}/><rect x="170" y="112" width="34" height="28" rx="6" fill="${s}" ${st}/><path d="M232 140c0-26 14-34 22-34s22 8 22 34" fill="${s}" ${st}/>`;
    case 'chair':
      return `<rect x="150" y="70" width="100" height="95" rx="16" fill="${s}" ${st}/><rect x="135" y="160" width="130" height="26" rx="8" fill="${a}"/><path d="M150 186l-10 64M250 186l10 64M170 186v50M230 186v50" ${st}/>`;
    case 'wardrobe':
      return `<rect x="120" y="45" width="160" height="200" rx="10" fill="${s}" ${st}/><path d="M200 50v190" ${st}/><path d="M188 135v20M212 135v20" ${st}/><rect x="132" y="215" width="136" height="22" rx="4" fill="${a}" opacity=".85"/><path d="M135 245v8M265 245v8" ${st}/>`;
    case 'mattress':
      return `<path d="M70 170l50-45h220l-50 45z" fill="#fff" ${st}/><path d="M70 170h220v55H70z" fill="${s}" ${st}/><path d="M290 170l50-45v55l-50 45z" fill="${a}" opacity=".9"/><path d="M95 197h170" stroke="${a}" stroke-width="4" stroke-dasharray="10 10"/>`;
    case 'desk':
      return `<rect x="70" y="135" width="260" height="20" rx="5" fill="${a}"/><rect x="250" y="155" width="70" height="95" rx="6" fill="${s}" ${st}/><path d="M265 185h40M265 215h40M85 155v95" ${st}/><rect x="120" y="85" width="80" height="50" rx="5" fill="${s}" ${st}/><path d="M160 135v-6" ${st}/>`;
    case 'office_chair':
      return `<rect x="150" y="50" width="100" height="105" rx="30" fill="${a}"/><rect x="140" y="160" width="120" height="28" rx="12" fill="${s}" ${st}/><path d="M200 188v35M150 245l50-22 50 22M200 223v22" ${st}/><circle cx="150" cy="248" r="6" fill="${a}"/><circle cx="250" cy="248" r="6" fill="${a}"/>`;
    case 'fridge':
      return `<rect x="135" y="30" width="130" height="220" rx="14" fill="${s}" ${st}/><path d="M140 110h120" ${st}/><path d="M245 60v30M245 130v45" ${st}/><rect x="152" y="45" width="40" height="8" rx="4" fill="${a}" opacity=".5"/>`;
    case 'washer':
      return `<rect x="120" y="55" width="160" height="195" rx="14" fill="${s}" ${st}/><path d="M125 95h150" ${st}/><circle cx="200" cy="170" r="50" fill="#fff" ${st}/><circle cx="200" cy="170" r="30" fill="${a}" opacity=".25"/><circle cx="150" cy="75" r="7" fill="${a}"/><rect x="200" y="70" width="60" height="10" rx="5" fill="${a}" opacity=".6"/>`;
    case 'ac':
      return `<rect x="60" y="90" width="280" height="90" rx="18" fill="#fff" ${st}/><path d="M85 155h230M85 167h230" stroke="${a}" stroke-width="4"/><rect x="270" y="105" width="45" height="12" rx="6" fill="${s}"/><path d="M110 200c10 15 0 25 10 40M170 200c10 15 0 25 10 40M230 200c10 15 0 25 10 40M290 200c10 15 0 25 10 40" stroke="${s}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
    case 'tv':
      return `<rect x="70" y="55" width="260" height="155" rx="10" fill="${a}"/><rect x="82" y="67" width="236" height="131" rx="4" fill="${s}"/><path d="M82 170l60-50 45 35 40-28 91 63" fill="none" stroke="#fff" stroke-width="5" opacity=".7"/><path d="M160 210l-20 40M240 210l20 40M125 250h150" ${st}/>`;
    case 'microwave':
      return `<rect x="80" y="95" width="240" height="140" rx="14" fill="${s}" ${st}/><rect x="100" y="115" width="150" height="100" rx="8" fill="${a}" opacity=".85"/><path d="M270 120v14M270 150h25M270 170h25M270 190h25" ${st}/><path d="M100 245v5M300 245v5" ${st}/>`;
    case 'purifier':
      return `<rect x="145" y="40" width="110" height="210" rx="18" fill="#fff" ${st}/><rect x="160" y="60" width="80" height="85" rx="10" fill="${s}"/><path d="M200 75c-14 20-20 30-20 40a20 20 0 0040 0c0-10-6-20-20-40z" fill="${a}"/><path d="M200 175v25h20" ${st}/><circle cx="175" cy="225" r="5" fill="${a}"/>`;
    case 'dishwasher':
      return `<rect x="120" y="60" width="160" height="190" rx="12" fill="${s}" ${st}/><path d="M125 100h150" ${st}/><rect x="170" y="74" width="60" height="10" rx="5" fill="${a}"/><path d="M150 140h100M150 170h100M150 200h100" stroke="${a}" stroke-width="4" opacity=".6"/>`;
    case 'kitchen':
      return `<path d="M110 140h180l-14 95a14 14 0 01-14 12H138a14 14 0 01-14-12z" fill="${s}" ${st}/><path d="M95 140h210M290 150h30" ${st}/><path d="M165 115c-10-14 10-22 0-36M200 115c-10-14 10-22 0-36M235 115c-10-14 10-22 0-36" stroke="${a}" stroke-width="5" fill="none" stroke-linecap="round" opacity=".6"/>`;
    case 'storage':
      return `<rect x="110" y="50" width="180" height="200" rx="8" fill="#fff" ${st}/><path d="M115 115h170M115 180h170" ${st}/><rect x="130" y="70" width="55" height="40" rx="4" fill="${s}"/><rect x="200" y="135" width="70" height="40" rx="4" fill="${a}" opacity=".8"/><rect x="135" y="200" width="45" height="45" rx="4" fill="${s}"/>`;
    case 'lamp':
      return `<path d="M150 70h100l30 80H120z" fill="${s}" ${st}/><path d="M200 150v85M160 248h80" ${st}/><circle cx="200" cy="175" r="0"/><path d="M135 160l-20 18M265 160l20 18M200 160v0" stroke="${a}" stroke-width="4" opacity=".4" stroke-linecap="round"/>`;
    case 'decor':
      return `<path d="M165 250h70l10-80h-90z" fill="${a}"/><path d="M200 170c-5-40-40-60-60-55 5 30 30 50 60 55zM200 170c5-40 40-60 60-55-5 30-30 50-60 55zM200 165c0-45 0-70 0-90" fill="${s}" ${st}/>`;
  }
}

export function productSvg(shape: Shape, seed: string): string {
  const h = hash(seed);
  const bg = BACKGROUNDS[h % BACKGROUNDS.length];
  const a = ACCENTS[(h >>> 3) % ACCENTS.length];
  const s = SOFT[(h >>> 6) % SOFT.length];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="800" height="600"><rect width="400" height="300" fill="${bg}"/><circle cx="330" cy="60" r="70" fill="#fff" opacity=".35"/><rect x="0" y="250" width="400" height="50" fill="#000" opacity=".04"/>${body(shape, a, s)}</svg>`;
}
