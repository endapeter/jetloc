// The language of the page. English is written in the code; Chinese is looked up in zh.js, with the English as the key.
// No DOM. Anything without a translation is shown in English, so a missing one never leaves a gap.
import { ZH } from './zh.js';

let lang = 'en', names = null;
export const zh = () => lang === 'zh';
/** For Intl: dates and names of countries. */
export const locale = () => zh() ? 'zh-CN' : 'en-GB';

/** Switches the language. Chinese place names are read the first time they are needed; without them places keep their English names. */
export async function setLang(l) {
  lang = l === 'zh' ? 'zh' : 'en';
  if (zh() && !names) names = await fetch('/data/names-zh.json').then(r => r.ok ? r.json() : null).catch(() => null);
}

/** The key of a tagged template: its text with {0}, {1} and so on where the values go. */
const keyOf = s => s.reduce((a, x, i) => `${a}{${i - 1}}${x}`);
/** tr`Departs in ${x}` gives the sentence in the chosen language. tr(text) does the same for text that was set aside with mark. */
export function tr(s, ...v) {
  if (typeof s === 'string') return zh() ? ZH[s] ?? s : s;
  const t = zh() ? ZH[keyOf(s)] : undefined;
  return t === undefined ? s.reduce((a, x, i) => a + v[i - 1] + x) : v.length ? tidy(t.replace(/\{(\d+)\}/g, (_, i) => v[i])) : t;
}
/** Chinese spacing once the values are in: none between Chinese characters or beside full-width punctuation, one between Chinese and Latin letters or figures. Dates stay closed up. */
const tidy = t => t.replace(/([一-鿿，。；：、！？（）]) +(?=[一-鿿，。；：、！？（）])/g, '$1').replace(/([，。；：、！？]) +/g, '$1').replace(/([一-鿿])(?<![年月日])(?=[0-9A-Za-z])/g, '$1 ').replace(/([0-9A-Za-z])(?=[一-鿿])(?![年月日号])/g, '$1 ');
/** Marks text in a table for translation without translating it yet, because the language can change after the table is made. */
export const mark = s => s[0];

/** A place by its Chinese name, if there is one. A country settles names that several places share. */
export const places = (name, cc) => zh() ? names?.places[`${name}|${cc}`] ?? names?.places[name] ?? name : name;
/** An airport's city or full name. */
export const airportName = (icao, name) => zh() ? names?.airports[icao] ?? name : name;
export const cityName = (icao, city) => zh() ? names?.cities[icao] ?? city : city;
