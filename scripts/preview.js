const path = require('path');
const fetch = require('node-fetch');
const cheerio = require('cheerio');

async function getOgpData(url) {
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/108.0.0.0 Safari/537.36',
      },
    });
    if (!response.ok) {
      throw new Error(`Failed to fetch: ${response.statusText}`);
    }
    const html = await response.text();
    const $ = cheerio.load(html);

    const getMetaContent = (prop) =>
      $(`meta[property="${prop}"]`).attr('content') || $(`meta[name="${prop}"]`).attr('content');

    let description = getMetaContent('og:description') || getMetaContent('description');
    if (description === 'NULL') {
      description = '';
    }

    const ogp = {
      title: getMetaContent('og:title') || $('title').text(),
      description: description, // 取得したdescriptionを設定
      image: getMetaContent('og:image'),
      siteName: getMetaContent('og:site_name'),
      favicon: $('link[rel="icon"], link[rel="shortcut icon"]').attr('href'),
    };

    if (ogp.favicon && !ogp.favicon.startsWith('http')) {
      const urlObj = new URL(url);
      ogp.favicon = `${urlObj.protocol}//${urlObj.hostname}${ogp.favicon}`;
    }

    return ogp;
  } catch (error) {
    console.error(`Error fetching OGP data for ${url}:`, error);
    return null;
  }
}

const PARTIAL = path.join(hexo.theme_dir, 'layout', '_partial', 'link-preview.ejs');

// URL -> OGP。hexo server では生成のたびに取り直さない
const cache = new Map();
// テンプレートから引くぶん。helper は同期なので取り終えた値を持つ
const resolved = new Map();

function ogpOf(url) {
  if (!cache.has(url)) cache.set(url, getOgpData(url));
  return cache.get(url);
}

// 結果が null のときは呼び出し側が自前の題で描く
async function previewData(url) {
  const data = await ogpOf(url);
  if (!data || !data.title) return null;
  return {
    url,
    title: data.title,
    description: data.description || '',
    image: data.image || null,
    siteName: data.siteName || new URL(url).hostname,
    favicon: data.favicon || null,
  };
}

hexo.extend.tag.register(
  'link_preview',
  async function (args) {
    const url = args[0];
    if (!url) return '';

    const data = await previewData(url);
    if (!data) {
      return `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`;
    }
    return hexo.render.render({ path: PARTIAL }, data);
  },
  { async: true },
);

// EJS の helper は同期なので、テンプレートが引く URL は生成の前に取っておく。
// いまは開催中のアドベントカレンダーだけ（/specials/advent-calendar/）
hexo.extend.filter.register('before_generate', async function () {
  const calendars = hexo.locals.get('data').advent_calendar || [];
  const current = calendars[0];
  if (current && Number(current.year) === new Date().getFullYear()) {
    resolved.set(current.url, await previewData(current.url));
  }
});

hexo.extend.helper.register('link_preview_data', function (url) {
  return resolved.get(url) || null;
});
