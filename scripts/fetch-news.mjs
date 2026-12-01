// 재무업무 지원센터 뉴스 수집기 — Claude 같은 AI 없이 동작합니다.
// Google 뉴스 RSS 검색 결과를 받아 키워드 규칙으로 분야(회계·세무·Finance·경영·화장품)를 나누고,
// 정치·스포츠·광고성 기사를 걸러 news.json 으로 저장합니다. Node 18 이상, 외부 패키지 없음.
//
// 해외 기사 제목 번역(선택): 아래 환경 변수 중 하나가 있으면 한국어로 번역해 저장합니다.
//   DEEPL_API_KEY            — DeepL API (Free 요금제는 월 50만 자까지 무료)
//   GOOGLE_TRANSLATE_API_KEY — Google Cloud Translation API (월 50만 자까지 무료)
// 둘 다 없으면 원문 제목으로 저장하고, 페이지(브라우저)에서 번역합니다.
//
// 기사 요약: Bing 뉴스 RSS(요약문 + 원문 주소 제공)를 함께 받고, 원문 기사 페이지에서
// 앞부분 몇 문단(최대 약 600자)을 발췌해 summary 로 저장합니다. 전문은 저장하지 않습니다.
import { writeFile, readFile } from 'node:fs/promises';

const OUT = new URL('../news.json', import.meta.url);
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- 수집할 피드 ----------
// kind: finance(회계·세무·Finance·경영 중 키워드로 분류) | cosmetics(화장품)
const FEEDS = [
  { region: 'kr', kind: 'finance', hl: 'ko', gl: 'KR', ceid: 'KR:ko', q: '(회계 OR 회계기준 OR 감사보고서 OR 재무제표 OR 감사인)' },
  { region: 'kr', kind: 'finance', hl: 'ko', gl: 'KR', ceid: 'KR:ko', q: '(세무 OR 세법 OR 국세청 OR 법인세 OR 부가세 OR 세무조사)' },
  { region: 'kr', kind: 'finance', hl: 'ko', gl: 'KR', ceid: 'KR:ko', q: '(자금조달 OR 유동성 OR 회사채 OR 현금흐름 OR CFO OR 원가관리 OR 경영전략)' },
  { region: 'kr', kind: 'cosmetics', hl: 'ko', gl: 'KR', ceid: 'KR:ko', q: '(화장품 OR K뷰티 OR 뷰티업계 OR 아모레퍼시픽 OR LG생활건강 OR 코스맥스 OR 한국콜마 OR 에이피알)' },
  { region: 'us', kind: 'finance', hl: 'en-US', gl: 'US', ceid: 'US:en', q: '(accounting OR auditor OR "accounting standards" OR FASB OR restatement)' },
  { region: 'us', kind: 'finance', hl: 'en-US', gl: 'US', ceid: 'US:en', q: '(IRS OR "corporate tax" OR "tax code" OR "tax filing")' },
  { region: 'us', kind: 'finance', hl: 'en-US', gl: 'US', ceid: 'US:en', q: '(CFO OR "finance chief" OR "free cash flow" OR "corporate treasury" OR "cost cutting")' },
  { region: 'us', kind: 'cosmetics', hl: 'en-US', gl: 'US', ceid: 'US:en', q: '("beauty industry" OR "cosmetics industry" OR "Estée Lauder" OR Ulta OR "e.l.f. Beauty" OR "Korean beauty" OR Sephora)' },
  { region: 'eu', country: '영국', kind: 'finance', hl: 'en-GB', gl: 'GB', ceid: 'GB:en', q: '(accountancy OR "audit reform" OR HMRC OR IFRS OR "finance director" OR auditor)' },
  { region: 'eu', country: '독일', kind: 'finance', hl: 'de', gl: 'DE', ceid: 'DE:de', q: '(Wirtschaftsprüfer OR Steuerrecht OR Finanzchef OR Finanzvorstand OR Bilanzierung OR Rechnungslegung OR Controlling)', days: 7 },
  { region: 'eu', country: '프랑스', kind: 'finance', hl: 'fr', gl: 'FR', ceid: 'FR:fr', q: '(comptabilité OR fiscalité OR trésorerie OR "directeur financier" OR IFRS OR "expert-comptable")' },
  { region: 'eu', country: '영국', kind: 'cosmetics', hl: 'en-GB', gl: 'GB', ceid: 'GB:en', q: '(cosmetics OR "beauty industry" OR "beauty brand" OR "skincare brand")' },
  { region: 'eu', country: '독일', kind: 'cosmetics', hl: 'de', gl: 'DE', ceid: 'DE:de', q: '(Kosmetikbranche OR Beiersdorf OR Kosmetikindustrie OR Naturkosmetik)', days: 7 },
  { region: 'eu', country: '프랑스', kind: 'cosmetics', hl: 'fr', gl: 'FR', ceid: 'FR:fr', q: '(cosmétiques OR "L\'Oréal" OR "secteur de la beauté" OR "industrie cosmétique")' },
  { region: 'jp', kind: 'finance', hl: 'ja', gl: 'JP', ceid: 'JP:ja', q: '(会計 OR 監査 OR 税務 OR 税制 OR 資金繰り OR 決算 OR CFO OR 管理会計)' },
  { region: 'jp', kind: 'cosmetics', hl: 'ja', gl: 'JP', ceid: 'JP:ja', q: '(化粧品 OR 資生堂 OR コーセー OR 韓国コスメ OR 化粧品業界)' },
  { region: 'cn', kind: 'finance', hl: 'zh-CN', gl: 'CN', ceid: 'CN:zh-Hans', q: '(会计准则 OR 审计机构 OR 税务 OR 财务造假 OR 管理会计 OR 现金流 OR 首席财务官)' },
  { region: 'cn', kind: 'cosmetics', hl: 'zh-CN', gl: 'CN', ceid: 'CN:zh-Hans', q: '(化妆品 OR 美妆 OR 珀莱雅 OR 国货美妆 OR 化妆品行业)' },
];

// ---------- 분류 키워드 (앞에 있는 분야가 우선) ----------
const CATS = [
  ['세무', /세무|세법|국세청|법인세|부가세|소득세|상속세|과세|세금|조세|세정|절세|\btax|\bIRS\b|HMRC|Steuer|fiscal|impôt|TVA|税務|税制|国税|法人税|消費税|課税|税理士|税务|税收|个税|增值税|纳税/i],
  ['회계', /회계|감사보고서|감사인|감사의견|재무제표|분식|K-IFRS|IFRS|GAAP|accounting|auditor|\baudit|FASB|PCAOB|restatement|financial statement|Bilanz|Wirtschaftsprüf|Rechnungslegung|comptab|commissaire aux comptes|会計|監査|有価証券報告書|会计|审计|财务造假|财报|信披/i],
  ['Finance', /자금|유동성|회사채|현금흐름|조달|차입|채권|전환사채|신용등급|treasury|liquidity|cash flow|\bbonds?\b|financing|refinanc|credit rating|Liquidität|Anleihe|Finanzierung|trésorerie|financement|資金|社債|キャッシュフロー|格付|资金|现金流|融资|债券|流动性/i],
  ['경영', /CFO|CEO|경영|실적|영업이익|매출|구조조정|원가|비용 절감|finance chief|chief financial|earnings|cost[- ]cutting|restructur|profit|revenue|margin|Finanzchef|Finanzvorstand|Controlling|Umsatz|Gewinn|Marge|directeur financier|résultats|chiffre d'affaires|経営|業績|売上|増益|減益|首席财务官|经营|业绩|营收|利润/i],
];
const COSMETICS = /화장품|뷰티|코스메틱|스킨케어|K뷰티|아모레|LG생활건강|코스맥스|콜마|올리브영|에이피알|cosmetic|beauty|skincare|L'Oréal|L’Oréal|Estée Lauder|Ulta|e\.l\.f|Sephora|Kosmetik|Beiersdorf|Nivea|cosmétique|beauté|化粧品|コスメ|資生堂|コーセー|花王|化妆品|美妆|珀莱雅|护肤|彩妆/i;

// ---------- 제외 키워드: 정치·스포츠·광고성·주가 게시물 ----------
const EXCLUDE = new RegExp([
  // 정치
  '대통령|국회|여당|야당|정당|선거|의원|탄핵|민주당|국민의힘|특검|장관|청와대|대통령실|북한|정부 세법개정안|FTA|한중|한미|한일|무역협정|관세',
  '\\bTrump|\\bBiden|\\bHarris|Congress|Senate|Republican|Democrat|election|parliament|Starmer|Labour|Tory|Conservative|White House|minister|tariff|Modi|Tharoor|Prime Minister|\\bPM\\b|thaw|trade deal|sanction',
  'Wahl|Bundestag|\\bAfD\\b|\\bCDU\\b|\\bSPD\\b|Merz|Kanzler|élection|Macron|Assemblée|député|ministre|gouvernement',
  '首相|総理|選挙|与党|野党|自民党|国会|政権|大臣|長官|候補者|习近平|选举|人大|政协|外交部|国务院|关税',
  // 스포츠·연예·광고성
  '駅伝|クイーンズ|Fußball|Bundesliga|football|soccer|NFL|NBA|축구|야구|Black Friday|Cyber Monday|% off|\\bdeal|\\bsale\\b|giveaway|ASAP|Shop Here|BuzzFeed|horoscope|Fortnite|Roblox|Valorant|Showdown|in-game|player|game|게임|used car|会計額|お会計|대학교|대학|과학대|재개발조합|입찰공고|사회공헌상|간부회의|채용 공고|loves|steal|stole|sextoy|calendrier de l’Avent',
  // 공시 원문·주가 게시판
  'Form 4|insider|buys \\$|sells \\$|achète pour|vend des actions|veräußert Aktien|主力资金|两融|涨停|株価・株式情報|掲示板|Kurs Xetra|Kursziel|Trading-Empfehlungen'
].join('|'), 'i');

const LIMITS = { kr: 16, us: 14, eu: 14, jp: 12, cn: 12 };
const PER_CAT = { 회계: 4, 세무: 4, Finance: 4, 경영: 4, 화장품: 7 };
const MAX_AGE_H = 96;

function decode(s) {
  return s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).trim();
}
function parseRss(xml) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => {
    const get = t => { const r = m[1].match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)); return r ? decode(r[1]) : ''; };
    const source = get('source'); let title = get('title');
    if (source && title.endsWith(' - ' + source)) title = title.slice(0, -(source.length + 3)).trim();
    return { title, source, pub: get('pubDate'), link: get('link') };
  });
}
async function fetchFeed(f) {
  const u = new URL('https://news.google.com/rss/search');
  u.searchParams.set('q', `${f.q} when:${f.days || 3}d`);
  u.searchParams.set('hl', f.hl); u.searchParams.set('gl', f.gl); u.searchParams.set('ceid', f.ceid);
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; finance-news/1.0)' } });
      if (res.status === 429 || res.status >= 500) { await sleep(15000 * (attempt + 1)); continue; }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return parseRss(await res.text());
    } catch (e) {
      if (attempt === 2) { console.warn(`[실패] ${f.region} ${f.q}: ${e.message}`); return []; }
      await sleep(5000);
    }
  }
  return [];
}
// ---------- Bing 뉴스 RSS (요약문·원문 주소 포함) ----------
const BING_MKT = { KR: 'ko-KR', US: 'en-US', GB: 'en-GB', DE: 'de-DE', FR: 'fr-FR', JP: 'ja-JP', CN: 'zh-CN' };
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const stripTags = h => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ');
const squash = t => t.replace(/[\s\u00a0]+/g, ' ').trim();
function realUrl(link) {
  try { const u = new URL(link); if (/bing\.com$/i.test(u.hostname) && u.searchParams.get('url')) return u.searchParams.get('url'); } catch (e) {}
  return link;
}
export function parseBing(xml) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => {
    const get = t => { const r = m[1].match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, 'i')); return r ? decode(r[1]) : ''; };
    return { title: squash(stripTags(get('title'))), source: squash(get('News:Source')), pub: get('pubDate'),
      link: realUrl(get('link')), summary: squash(decode(stripTags(get('description')))) };
  });
}
async function fetchBing(f) {
  const mkt = BING_MKT[f.gl]; if (!mkt) return [];
  const u = new URL('https://www.bing.com/news/search');
  u.searchParams.set('q', f.q); u.searchParams.set('format', 'rss'); u.searchParams.set('mkt', mkt);
  u.searchParams.set('setlang', f.hl.slice(0, 2)); u.searchParams.set('qft', 'sortbydate="1"');
  try {
    const res = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return parseBing(await res.text());
  } catch (e) { console.warn(`[Bing 실패] ${f.region} ${f.q.slice(0, 30)}: ${e.message}`); return []; }
}

// ---------- 원문 기사에서 앞부분 발췌 ----------
const BOILER = /무단\s*전재|재배포\s*금지|저작권자|Copyright|All rights reserved|기자\s*=|@[\w.-]+\.(com|kr|net)|구독|로그인|Sign up|Subscribe|newsletter|cookies?|광고|Advertisement|関連記事|版权|责任编辑|免责声明/i;
export function extractSummary(html, max = 600) {
  const meta = n => { const r = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${n}["'][^>]*>`, 'i')); const c = r && r[0].match(/content=["']([^"']*)["']/i); return c ? squash(decode(c[1])) : ''; };
  const scope = (html.match(/<article[\s\S]*?<\/article>/i) || [html])[0];
  const paras = [...scope.matchAll(/<p[\s>][\s\S]*?<\/p>/gi)].map(m => squash(decode(stripTags(m[0]))))
    .filter(t => t.length >= 40 && !BOILER.test(t));
  let lead = '';
  for (const t of paras) { if (lead.length >= max) break; lead += (lead ? ' ' : '') + t; }
  // 본문 문단 대신 줄바꿈 없이 <br>로 쓰는 국내 언론사 대응
  if (lead.length < 120) {
    const body = scope.match(/<div[^>]+(?:id|class)=["'][^"']*(?:article[_-]?(?:body|txt|view|content)|news[_-]?(?:body|content|text)|story[_-]?body|articleBody)[^"']*["'][\s\S]*?<\/div>/i);
    if (body) { const t = squash(decode(stripTags(body[0].replace(/<br\s*\/?>/gi, ' ')))); if (t.length > lead.length) lead = t; }
  }
  const desc = meta('og:description') || meta('description') || meta('twitter:description');
  let out = lead.length >= 120 ? lead : (desc.length > lead.length ? desc : lead);
  if (out.length > max) {
    const cut = out.slice(0, max); const end = Math.max(...['. ', '다. ', '。', '！', '？', '! ', '? '].map(s => cut.lastIndexOf(s)));
    out = (end > max * 0.5 ? cut.slice(0, end + 1) : cut).trim() + ' …';
  }
  return out;
}
function decodeBody(buf, ctype) {
  let cs = (ctype.match(/charset=([\w-]+)/i) || [])[1];
  if (!cs) { const head = new TextDecoder('latin1').decode(buf.slice(0, 4000)); cs = (head.match(/<meta[^>]+charset=["']?([\w-]+)/i) || [])[1]; }
  try { return new TextDecoder((cs || 'utf-8').toLowerCase()).decode(buf); } catch (e) { return new TextDecoder().decode(buf); }
}
async function fetchArticle(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ko,en;q=0.8' }, redirect: 'follow', signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const ct = res.headers.get('content-type') || ''; if (!/html/i.test(ct)) throw new Error('not html');
  const buf = new Uint8Array(await res.arrayBuffer());
  return decodeBody(buf.slice(0, 1500000), ct);
}
const isDirect = l => /^https?:\/\//.test(l) && !/news\.google\.com|bing\.com/i.test(l);
async function enrichSummaries(regions) {
  const list = Object.values(regions).flatMap(v => v.items).filter(it => isDirect(it.link));
  let ok = 0, i = 0;
  async function worker() {
    while (i < list.length) {
      const it = list[i++];
      try {
        const s = extractSummary(await fetchArticle(it.link));
        if (s && s.length >= 60 && s.length >= Math.min(200, (it.summary || '').length)) { it.summary = s; ok++; }
      } catch (e) { /* 원문을 못 받으면 RSS 요약문을 그대로 둡니다 */ }
    }
  }
  await Promise.all([1, 2, 3, 4].map(worker));
  for (const v of Object.values(regions)) for (const it of v.items) { if (it.summary && it.summary.length < 30) delete it.summary; }
  console.log(`기사 요약 발췌: ${ok}/${list.length}건`);
}

// ---------- 번역 ----------
async function translateDeepL(texts, key) {
  const host = key.trim().endsWith(':fx') ? 'https://api-free.deepl.com' : 'https://api.deepl.com';
  const out = [];
  for (let i = 0; i < texts.length; i += 50) {
    const res = await fetch(host + '/v2/translate', {
      method: 'POST',
      headers: { 'Authorization': 'DeepL-Auth-Key ' + key.trim(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: texts.slice(i, i + 50), target_lang: 'KO' })
    });
    if (!res.ok) throw new Error('DeepL HTTP ' + res.status);
    const j = await res.json();
    out.push(...j.translations.map(t => t.text));
  }
  return out;
}
async function translateGoogle(texts, key) {
  const out = [];
  for (let i = 0; i < texts.length; i += 100) {
    const res = await fetch('https://translation.googleapis.com/language/translate/v2?key=' + encodeURIComponent(key.trim()), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: texts.slice(i, i + 100), target: 'ko', format: 'text' })
    });
    if (!res.ok) throw new Error('Google Translate HTTP ' + res.status);
    const j = await res.json();
    out.push(...j.data.translations.map(t => t.translatedText));
  }
  return out;
}
async function translateTitles(regions) {
  const items = Object.entries(regions).filter(([r]) => r !== 'kr').flatMap(([, v]) => v.items);
  if (!items.length) return null;
  const deepl = process.env.DEEPL_API_KEY, google = process.env.GOOGLE_TRANSLATE_API_KEY;
  if (!deepl && !google) return null;
  const texts = items.map(it => it.title);
  const withSum = items.filter(it => it.summary);
  try {
    const ko = deepl ? await translateDeepL(texts, deepl) : await translateGoogle(texts, google);
    if (ko.length !== texts.length) throw new Error('번역 개수가 맞지 않아요');
    items.forEach((it, i) => { if (ko[i] && ko[i].trim() && ko[i].trim() !== it.title) { it.orig = it.title; it.title = ko[i].trim(); } });
    try {
      const sums = withSum.map(it => it.summary);
      const ks = sums.length ? (deepl ? await translateDeepL(sums, deepl) : await translateGoogle(sums, google)) : [];
      withSum.forEach((it, i) => { if (ks[i] && ks[i].trim()) { it.summaryOrig = it.summary; it.summary = ks[i].trim(); } });
    } catch (e) { console.warn('[요약 번역 실패] 브라우저에서 번역해요: ' + e.message); }
    return deepl ? 'DeepL' : 'Google 번역';
  } catch (e) {
    console.warn('[번역 실패] 원문 제목으로 저장해요: ' + e.message);
    return null;
  }
}
const norm = t => t.toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '').slice(0, 28);
// 해외 지역에 섞여 들어오는 한국 언론의 영문·외국어판, 기계번역 사이트는 뺍니다.
// 미국·유럽 피드에 섞이는 인도·파키스탄 지역 기사
const OFF_REGION = { us: /India|Indian|Kerala|Ker\b|Malappuram|Pakistan|Mumbai|Delhi/i, eu: /India|Indian|Kerala|Ker\b|Malappuram|Pakistan|Mumbai|Delhi|Vietnam|Australia/i };
const FOREIGN_BAD_SOURCE = /[가-힣]|Chosunbiz|Korea Herald|Korea JoongAng|Korea Times|Seoul Economic|Yonhap|BusinessKorea|BigGo|Vietnam\.vn|Laodong|36kr|Smartkarma|Kalkine|KuCoin/i;
// 같은 사건을 다룬 기사(표현만 다른 제목)는 하나만 남깁니다.
function tokens(t) {
  const s = t.toLowerCase(); const out = new Set();
  for (const w of s.match(/[a-z0-9À-ɏ]{3,}/g) || []) out.add(w);
  const cjk = s.replace(/[^぀-ヿ㐀-鿿가-힯]/g, '');
  for (let i = 0; i < cjk.length - 1; i++) out.add(cjk.slice(i, i + 2));
  return out;
}
function similar(a, b) { let inter = 0; for (const x of a) if (b.has(x)) inter++; return inter / Math.max(1, Math.min(a.size, b.size)); }

async function main() {
  const now = Date.now();
  const byRegion = { kr: [], us: [], eu: [], jp: [], cn: [] };
  const seen = new Set(); let fetched = 0;
  for (const f of FEEDS) {
    const items = [...await fetchBing(f), ...await fetchFeed(f)]; fetched += items.length;
    for (const it of items) {
      if (!it.title || !/^https?:\/\//.test(it.link)) continue;
      const t = Date.parse(it.pub); if (!t || now - t > MAX_AGE_H * 3600e3) continue;
      if (EXCLUDE.test(it.title)) continue;
      if (f.region !== 'kr' && FOREIGN_BAD_SOURCE.test(it.source || '')) continue;
      if (OFF_REGION[f.region] && (OFF_REGION[f.region].test(it.title) || /India|Excelsior|Hans India|South First|Hindustan|Economic Times|Business Standard/i.test(it.source || ''))) continue;
      let cat = null;
      if (f.kind === 'cosmetics') { if (COSMETICS.test(it.title)) cat = '화장품'; }
      else { const hit = CATS.find(([, re]) => re.test(it.title)); if (hit) cat = hit[0]; }
      if (!cat) continue;
      const key = norm(it.title); if (seen.has(key)) continue; seen.add(key);
      const item = { title: it.title, cat, source: it.source, pub: new Date(t).toISOString(), link: it.link };
      if (it.summary && it.summary.length >= 30 && norm(it.summary) !== key) item.summary = it.summary;
      if (f.country) item.country = f.country;
      if (f.region !== 'kr') item.lang = f.hl.slice(0, 2);
      byRegion[f.region].push(item);
    }
    await sleep(1500);
  }
  const regions = {}; let total = 0;
  for (const [r, list] of Object.entries(byRegion)) {
    list.sort((a, b) => b.pub.localeCompare(a.pub));
    const count = {}; const out = []; const toks = [];
    for (const it of list) {
      if ((count[it.cat] || 0) >= PER_CAT[it.cat]) continue;
      const tk = tokens(it.title); const dup = toks.findIndex(o => similar(tk, o) >= 0.45);
      if (dup >= 0) { if (it.summary && !out[dup].summary && isDirect(it.link)) out[dup] = it; continue; } toks.push(tk);
      count[it.cat] = (count[it.cat] || 0) + 1; out.push(it);
      if (out.length >= LIMITS[r]) break;
    }
    regions[r] = { items: out }; total += out.length;
  }
  if (total < 10) {
    console.error(`기사가 ${total}건뿐이라 news.json 을 바꾸지 않았어요. (받은 항목 ${fetched}건)`);
    process.exitCode = 1; return;
  }
  await enrichSummaries(regions);
  const engine = await translateTitles(regions);
  const doc = {
    updated: new Date().toISOString(), source: 'Google 뉴스 지역판 검색', mode: 'auto',
    focus: '회계·세무·Finance·경영·화장품 산업 (정치 기사 제외)',
    note: engine ? `키워드 규칙으로 자동 분류 · 해외 기사는 ${engine}로 자동 번역하고 원문 제목을 함께 표시`
      : '키워드 규칙으로 자동 분류 · 해외 기사는 원문 제목과 번역 링크로 표시',
    regions
  };
  await writeFile(OUT, JSON.stringify(doc, null, 1) + '\n');
  console.log(`news.json 저장: ` + Object.entries(regions).map(([r, v]) => `${r} ${v.items.length}`).join(', ') + ` (총 ${total}건)`);
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) main().catch(e => { console.error(e); process.exitCode = 1; });
