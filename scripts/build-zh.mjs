// Builds what the Chinese pages need offline: Chinese names of places, and a font with just the characters in use.
// Sources: Natural Earth 1:10m (public domain) for the names, LXGW WenKai (SIL Open Font License) for the font.
// Run it after changing public/js/zh.js or the Chinese in boot.js, airports.json or sights.json, and `npm run build` after it.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import subset from 'subset-font';
import { load, named, lakeName } from './natural-earth.mjs';
import { distance } from '../public/js/geo.js';
const { Converter } = createRequire(import.meta.url)('opencc-js'), simple = Converter({ from: 't', to: 'cn' });
const FONT = 'v1.520', read = f => JSON.parse(fs.readFileSync(`public/data/${f}.json`, 'utf8'));

// The source mixes simplified and traditional characters, and some entries hold a remark in brackets.
const chinese = x => { const s = simple(x.name_zh ?? '').replace(/\s*[(（].*$/, '').trim(); return /\p{Script=Han}/u.test(s) ? s : ''; };
const plain = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\b(city|saint|st)\b|[^\p{L}\d]/gu, '');

const [towns, ports, ...sights] = await Promise.all(['10m_cultural/ne_10m_populated_places', '10m_cultural/ne_10m_airports', '10m_physical/ne_10m_geography_regions_polys', '10m_physical/ne_10m_geography_regions_elevation_points', '10m_physical/ne_10m_geography_marine_polys', '10m_physical/ne_10m_lakes'].map(load));

/* ---------- airports ---------- */
// Cities that the source leaves out, or writes in a way that does not match OurAirports.
const CITY = {
  KEWR: '纽瓦克', EKCH: '哥本哈根', LFMN: '尼斯', EDDF: '法兰克福', RCTP: '桃园', BKPR: '普里什蒂纳', CYYR: '古斯湾', EBBR: '布鲁塞尔', EBLG: '列日', EBOS: '奥斯坦德', EDDP: '莱比锡', EDJA: '梅明根', EDLV: '韦策',
  EDSB: '卡尔斯鲁厄', EFIV: '伊瓦洛', EFKS: '库萨莫', EFKT: '基蒂莱', EGHQ: '纽基', EGLF: '范堡罗', EGPK: '普雷斯蒂克', EHLE: '莱利斯塔德', EKBI: '比隆', EPKK: '克拉科夫', EPMO: '华沙', EPRZ: '热舒夫',
  ETAD: '特里尔', FIMP: '毛里求斯', FMEE: '留尼汪', GCLP: '大加那利岛', GCTS: '特内里费', GCXO: '特内里费', GCFV: '富埃特文图拉', GMMD: '贝尼迈拉勒', GMMI: '索维拉', GMMW: '纳祖尔', GMMZ: '瓦尔扎扎特', GMTN: '得土安',
  GMFF: '非斯', GMFO: '乌季达', GVAC: '萨尔岛', HECP: '开罗', HESH: '沙姆沙伊赫', HEMA: '马萨阿拉姆', HEBL: '阿布辛拜勒', HETB: '塔巴', KASE: '阿斯彭', KEGE: '伊格尔', KIAD: '华盛顿', KONT: '安大略',
  KPHF: '纽波特纽斯', KSWF: '纽堡', KVPS: '瓦尔帕莱索', KWYS: '西黄石', KVNY: '凡奈斯', LATI: '地拉那', LDZA: '萨格勒布', LEDA: '莱里达', LEIB: '伊维萨', LEMH: '马翁', LEMI: '穆尔西亚', LERS: '雷乌斯',
  LFBP: '波城', LFLL: '里昂', LFML: '马赛', LFQQ: '里尔', LFRG: '多维尔', LFKF: '菲加里', LGAV: '雅典', LGAL: '亚历山德鲁波利斯', LGSA: '哈尼亚', LGPZ: '普雷韦扎', LICT: '特拉帕尼', LICA: '拉默齐亚泰尔梅',
  LICB: '科米索', LIEA: '阿尔盖罗', LIMC: '米兰', LIME: '贝加莫', LIMF: '都灵', LIMJ: '热那亚', LIML: '米兰', LIPK: '弗利', LIPR: '里米尼', LIPX: '维罗纳', LIPY: '安科纳', LIPZ: '威尼斯',
  LIRN: '那不勒斯', LJLJ: '卢布尔雅那', LKMT: '俄斯特拉发', LLER: '埃拉特', LOWG: '格拉茨', LOWK: '克拉根福', LPPS: '圣港岛', LPLA: '特塞拉岛', LQBK: '巴尼亚卢卡', LQTZ: '图兹拉', LROP: '布加勒斯特', LSME: '埃门',
  LTAG: '阿达纳', LTBJ: '伊兹密尔', LTBS: '达拉曼', LTFE: '博德鲁姆', LWOH: '奥赫里德', LWSK: '斯科普里', LYBT: '贝尔格莱德', LYTV: '蒂瓦特', LZTT: '波普拉德', MDPC: '蓬塔卡纳', MMBT: '瓦图尔科', MMSD: '圣何塞德尔卡沃',
  MMTL: '图卢姆', MMZH: '伊斯塔帕', MPTO: '巴拿马城', OEAO: '欧拉', OEYN: '延布', OIBK: '基什岛', OIKQ: '格什姆岛', OMBY: '巴尼亚斯岛', OODQ: '杜古姆', OOKB: '海塞卜', OPSD: '斯卡杜', OTBH: '多哈',
  PGUA: '关岛', PGSN: '塞班', PGWT: '天宁岛', PHJR: '卡波雷', PWAK: '威克岛', RCBS: '金门', RCKU: '嘉义', RCQC: '澎湖', RJAA: '成田', RJAH: '茨城', RJCM: '女满别', RJDC: '宇部',
  RJEC: '旭川', RJGG: '名古屋', RJNS: '静冈', RJOH: '米子', RJOK: '高知', RJSF: '福岛', RJSI: '花卷', RJSM: '三泽', RJSS: '仙台', RJTY: '福生', RKJB: '务安', RKPS: '泗川',
  RKTY: '醴泉', RKNY: '襄阳郡', RORS: '宫古岛', RPLC: '克拉克', RPSP: '薄荷岛', RPVI: '伊洛伊洛', SARI: '伊瓜苏港', SCIP: '复活节岛', SOCA: '卡宴', SUMU: '蒙得维的亚', TNCB: '博奈尔', UHBB: '布拉戈维申斯克',
  UHWW: '符拉迪沃斯托克', UKBB: '基辅', UKDE: '扎波罗热', UKWW: '文尼察', ULAA: '阿尔汉格尔斯克', URMM: '矿水城', URKA: '阿纳帕', UUDL: '雅罗斯拉夫尔', UWLW: '乌里扬诺夫斯克', VANM: '新孟买', VDSV: '西哈努克', VLLB: '琅勃拉邦',
  VMMC: '澳门', VOCL: '卡利卡特', VOGA: '果阿', VOGO: '果阿', VOKN: '坎努尔', VRMG: '甘岛', VVPC: '归仁', VVPQ: '富国岛', VVVD: '云屯', VYBG: '蒲甘', WAJJ: '查亚普拉', WBKL: '纳闽',
  WIDD: '巴淡岛', WIMM: '棉兰', WMKA: '亚罗士打', WMKK: '吉隆坡', WMKL: '兰卡威', WMSA: '梳邦', WSAP: '新加坡', YBSU: '阳光海岸', YWLM: '纽卡斯尔', ZBDS: '鄂尔多斯', ZBHZ: '霍林郭勒', ZBLL: '吕梁',
  ZBUC: '乌兰察布', ZBYC: '运城', ZBYZ: '巴彦淖尔', ZBZL: '扎兰屯', ZGBS: '百色', ZGDY: '张家界', ZGOW: '揭阳', ZGWZ: '梧州', ZGXX: '湘西', ZHEC: '鄂州', ZHSN: '神农架', ZJQH: '琼海',
  ZLDL: '德令哈', ZLGL: '果洛', ZLGY: '固原', ZLHB: '海北', ZLLN: '陇南', ZLQY: '庆阳', ZLXH: '甘南', ZLXN: '西宁', ZLYA: '延安', ZLYS: '玉树', ZLZW: '中卫', ZPCW: '沧源',
  ZPDQ: '迪庆', ZPJM: '澜沧', ZPNL: '宁蒗', ZPSM: '普洱', ZSDY: '东营', ZSLQ: '台州', ZSTX: '黄山', ZSZS: '舟山', ZUAL: '阿里', ZUBD: '昌都', ZUBJ: '毕节', ZUBZ: '巴中',
  ZUDA: '达州', ZUDC: '稻城', ZUDR: '日喀则', ZUGZ: '甘孜', ZUHY: '红原', ZUJZ: '九寨沟', ZUKD: '康定', ZUKJ: '凯里', ZULS: '拉萨', ZUPL: '普兰', ZUWL: '武隆', ZUWS: '巫山',
  ZUXC: '西昌', ZWAL: '阿拉尔', ZWBL: '博乐', ZWCM: '且末', ZWFY: '富蕴', ZWKN: '布尔津', ZWRQ: '若羌', ZWTS: '图木舒克', ZWYT: '于田', ZYDU: '五大连池', ZYFY: '抚远', ZYJS: '建三江',
  ZYSQ: '松原',
};
const byName = new Map(); for (const x of towns) if (chinese(x)) for (const n of new Set([x.name_en, x.name, x.nameascii, x.namealt].flatMap(s => String(s ?? '').split('|')).map(plain))) if (n) (byName.get(n) ?? byName.set(n, []).get(n)).push(x);
// The source is some years old. A name that shares no word with today's one belongs to an airport that has moved or been renamed.
const words = n => String(n).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\d]+/u).filter(w => w.length > 2 && !/^(international|airport|aeroport|regional|intl|the|base|air|field|municipal)$/.test(w));
const cities = {}, airports = {}, missing = [];
for (const [icao, iata, title, place, , lat, lon, , , rwy] of read('airports')) {
  const city = place.replace(/\s*\(.*\)$/, ''), near = [city, ...city.split(/\s*[,/]\s*|\s+-\s+/)].flatMap(n => byName.get(plain(n)) ?? []).map(x => [distance(x.shape, [lat, lon]), x]).filter(([d]) => d < 120).sort((a, b) => a[0] - b[0])[0];
  if (CITY[icao] || near) cities[icao] = CITY[icao] ?? chinese(near[1]); else if (rwy.some(r => r[2] > 8000)) missing.push(`${icao} ${city}`);
  const p = ports.find(x => x.iata_code === iata && distance(x.shape, [lat, lon]) < 30); if (p && chinese(p) && words(p.name_en).some(w => words(title).includes(w))) airports[icao] = chinese(p);
}

/* ---------- sights ---------- */
// Keyed by the English name. Where two places share one but differ in Chinese, cities are told apart by country and the rest stay in English.
const { points, areas } = read('sights'), found = new Map(), put = (n, z) => { if (n && z) (found.get(n) ?? found.set(n, new Set()).get(n)).add(z); };
for (const x of towns) if (chinese(x)) { put(named(x), chinese(x)); put(`${named(x)}|${x.iso_a2}`, chinese(x)); }
sights.forEach((l, i) => { for (const x of l) put(i === 3 ? lakeName(x) : named(x), chinese(x)); });
const places = {}; for (const [, name, , , , , cc] of [...points, ...areas.map(a => [0, a[1]])]) { const k = found.get(name)?.size === 1 ? name : `${name}|${cc}`; if (found.get(k)?.size === 1) places[k] = [...found.get(k)][0]; }
fs.writeFileSync('public/data/names-zh.json', JSON.stringify({ cities, airports, places }));

/* ---------- font ---------- */
const file = `.cache/LXGWWenKai-${FONT}.ttf`;
if (!fs.existsSync(file)) { const r = await fetch(`https://github.com/lxgw/LxgwWenKai/releases/download/${FONT}/LXGWWenKai-Regular.ttf`); if (!r.ok) throw new Error(`font: ${r.status}`); fs.writeFileSync(file, Buffer.from(await r.arrayBuffer())); }
// Dates and countries come from the phone itself, in characters that are not in any file here.
const dates = '年月日周一二三四五六七八九十上下午', regions = [...new Set(read('airports').map(a => a[4]))].map(c => { try { return new Intl.DisplayNames(['zh-CN'], { type: 'region' }).of(c); } catch { return ''; } }).join('');
const source = ['zh', 'app', 'boot'].map(f => fs.readFileSync(`public/js/${f}.js`, 'utf8')).join('') + JSON.stringify({ cities, airports, places }) + dates + regions;
const text = [...new Set(source)].filter(c => /[\p{Script=Han}\u3000-\u303f\uff00-\uffef]/u.test(c)).sort().join('');
fs.writeFileSync('public/fonts/lxgw-wenkai-subset.woff2', await subset(fs.readFileSync(file), text, { targetFormat: 'woff2' }));
fs.writeFileSync('scripts/zh-chars.txt', text);
const size = f => `${Math.round(fs.statSync(f).size / 1024)} KB`;
console.log(Object.keys(cities).length, 'cities,', Object.keys(airports).length, 'airports,', Object.keys(places).length, 'of', new Set([...points, ...areas].map(p => p[1])).size, 'sights,', size('public/data/names-zh.json'));
console.log([...text].length, 'characters,', size('public/fonts/lxgw-wenkai-subset.woff2'));
if (process.argv.includes('--missing')) console.log(missing.join('\n'));
