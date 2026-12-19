import { fetchHTML } from '../lib/http.mjs';
import { absolute, clean, toISODate } from '../lib/util.mjs';

/**
 * 大昌期貨 — 靜態頁，沒有分頁，一頁列完整個分類。
 * news_04（內控聲明書）屬邊緣分類不收；news_05 是表格版型，欄位和其他三頁不同。
 */
const LIST_FEEDS = [
  ['https://www.dcnf.com.tw/news_01.htm', '市場快訊'],
  ['https://www.dcnf.com.tw/news_02.htm', '交易公佈欄'],
  ['https://www.dcnf.com.tw/news_03.htm', '重大訊息'],
];

const TABLE_FEED = ['https://www.dcnf.com.tw/news_05.htm', '國外交易所訊息'];

/**
 * 大昌官網前面有資安防火牆（WAF），判定為異常請求時仍回 HTTP 200，
 * 但內容換成「網站存取異常」頁。不先攔下來的話只會看到「解析到 0 筆」，
 * 誤以為是選擇器失效。這裡直接拋出明確錯誤並附上事件號碼，方便向對方查詢。
 * 不嘗試繞過封鎖。
 */
async function load(url) {
  const $ = await fetchHTML(url);
  if (clean($('title').text()).includes('網站存取異常')) {
    const eventId = /事件號碼[^0-9]*(\d{6,})/.exec(clean($('body').text()))?.[1];
    throw new Error(`被大昌官網防火牆拒絕存取${eventId ? `（事件號碼 ${eventId}）` : ''}`);
  }
  return $;
}

export default async function dcnf() {
  const out = [];

  for (const [url, fallback] of LIST_FEEDS) {
    const $ = await load(url);
    $('ul.newsList > li').each((_, el) => {
      const $el = $(el);
      const link = $el.find('h3 a').first();
      // Rows come in three shapes: a linked heading, a plain-text heading, or no
      // heading at all with the whole notice sitting in <p>.
      const heading = clean($el.find('h3').first().text());
      const body = clean($el.find('p').first().text());
      const title = heading || body.slice(0, 60);
      if (!title) return;
      out.push({
        title,
        url: absolute(link.attr('href'), url) ?? url,
        date: toISODate($el.find('.newsDate b').text()),
        category: clean($el.find('.newIcon').text()) || fallback,
      });
    });
  }

  const [tableUrl, tableCategory] = TABLE_FEED;
  const $table = await load(tableUrl);
  $table('table tr').each((_, tr) => {
    const cells = $table(tr).find('td');
    if (cells.length < 4) return;
    const date = toISODate($table(cells[1]).text());
    const exchange = clean($table(cells[2]).text());
    const title = clean($table(cells[3]).text());
    if (!date || !title) return;
    const link = $table(cells[4] ?? cells[3]).find('a').attr('href');
    out.push({
      title: exchange ? `${exchange}｜${title}` : title,
      url: absolute(link, tableUrl) ?? tableUrl,
      date,
      category: tableCategory,
    });
  });

  return out;
}
