// ================== CONFIG ==================
// Set this to your WordPress site URL (no trailing slash).
// Example: 'https://noticiarelampago.com.br'
const CMS_URL  = 'https://YOUR-WORDPRESS-SITE.com';
const WP_API   = `${CMS_URL}/wp-json/wp/v2`;
const PAGE_SIZE = 12;

// ================== TOPIC MAP ==================
// Maps the uppercase display labels (HTML) to the exact category names
// you created in WordPress. Add new ones here as needed.
const TOPIC_MAP = {
  'POLÍTICA':   'Política',
  'ECONOMIA':   'Economia',
  'MUNDO':      'Mundo',
  'SAÚDE':      'Saúde',
  'TECNOLOGIA': 'Tecnologia',
  'ESPORTE':    'Esporte',
  'CINEMA':     'Cinema',
  'GAMES':      'Games',
};

// Links that should never trigger a category filter when clicked
const NON_FILTER_LINKS = new Set([
  'NEWSLETTER','CONTATO','EQUIPE','PROGRAMAÇÃO','BLOGS','COLUNAS','MAPA DO SITE',
  'DISTRIBUIÇÃO DO SINAL','SOBRE A NOTÍCIA RELÂMPAGO','AVISO LEGAL E PRIVACIDADE',
  'TERMOS DE USO','FALE CONOSCO','AO VIVO','ASSINE/APOIE','ANUNCIE','SOBRE',
]);

const DEFAULT_TITLE = 'Notícia Relâmpago';
const DEFAULT_DESC  = 'As principais notícias do Brasil e do mundo, rápido e preciso.';

// ================== SEO HELPERS ==================
function setMetaName(name, content) {
  let el = document.querySelector(`meta[name="${name}"]`);
  if (!el) { el = document.createElement('meta'); el.name = name; document.head.appendChild(el); }
  el.content = content;
}
function setMetaProp(prop, content) {
  let el = document.querySelector(`meta[property="${prop}"]`);
  if (!el) { el = document.createElement('meta'); el.setAttribute('property', prop); document.head.appendChild(el); }
  el.content = content;
}

// Updates <title> and all social-sharing meta tags on every view change
function updateMeta({ title = DEFAULT_TITLE, description = DEFAULT_DESC, url = location.href, image = '' } = {}) {
  document.title = title === DEFAULT_TITLE ? title : `${title} | ${DEFAULT_TITLE}`;
  setMetaName('description', description);
  setMetaProp('og:title', title);
  setMetaProp('og:description', description);
  setMetaProp('og:url', url);
  if (image) setMetaProp('og:image', image);
  setMetaName('twitter:title', title);
  setMetaName('twitter:description', description);
}

// ================== UTILS ==================
function dateBR(iso) {
  return iso ? new Date(iso).toLocaleDateString('pt-BR') : '';
}

// Strips HTML tags from WordPress rendered text (used for excerpt)
function stripHtml(html = '') {
  return html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

// Accent-insensitive, case-insensitive normalizer for filtering and search
const normalize = (s) =>
  (s || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// ================== NORMALISE POST (WordPress format) ==================
// WordPress REST API returns posts with a different shape than Strapi.
// This function maps the WP structure to the shape the rest of the app expects.
function normalizePost(item) {
  const titulo      = item.title?.rendered ?? '';
  const slug        = item.slug ?? '';
  const publishedAt = item.date;

  // WordPress wraps excerpt and content in { rendered: "<html>" }
  const excerpt = stripHtml(item.excerpt?.rendered ?? '');
  const conteudo = item.content?.rendered ?? ''; // already HTML — no block rendering needed

  // Featured image lives inside _embedded when ?_embed is used
  const media    = item._embedded?.['wp:featuredmedia']?.[0];
  const imageUrl = media?.source_url ?? '';

  // wp:term[0] = categories, wp:term[1] = tags
  const terms        = item._embedded?.['wp:term']?.[0] ?? [];
  const cat          = terms.find(t => t.taxonomy === 'category' && t.slug !== 'uncategorized');
  const categoriaNome = cat?.name ?? '';

  const autorNome = item._embedded?.author?.[0]?.name ?? 'Redação';

  return { slug, titulo, excerpt, publishedAt, imageUrl, categoriaNome, autorNome, conteudo };
}

// ================== STATE ==================
let ALL_POSTS          = [];
let CURRENT_PAGE       = 1;
let TOTAL_PAGES        = 1;
let IS_LOADING_MORE    = false;
let CURRENT_FILTER     = null;
let CURRENT_QUERY      = '';
let LAST_VIEW          = { filter: null, query: '' };
let CURRENTLY_LOADING_SLUG = null;

// ================== FILTER ==================
function applyFilters(posts) {
  let arr = [...posts];
  if (CURRENT_FILTER) {
    const nf = normalize(CURRENT_FILTER);
    arr = arr.filter(p => normalize(p.categoriaNome) === nf);
  }
  if (CURRENT_QUERY) {
    const q = normalize(CURRENT_QUERY);
    arr = arr.filter(p =>
      normalize(p.titulo).includes(q) ||
      normalize(p.excerpt).includes(q)
    );
  }
  return arr;
}

// ================== CARD RENDER ==================
function renderCard(p) {
  const href = p.slug ? `#/${encodeURIComponent(p.slug)}` : '#';
  return `
    <article class="nr-card">
      ${p.imageUrl
        ? `<a class="nr-card__media" href="${href}" aria-label="${p.titulo}">
             <img src="${p.imageUrl}" alt="${p.titulo}" loading="lazy">
           </a>`
        : `<div class="nr-card__media"></div>`}
      <div class="nr-card__body">
        <a href="#" class="nr-card__cat" data-cat="${p.categoriaNome}">${p.categoriaNome || 'Geral'}</a>
        <h2 class="nr-card__title"><a class="nr-card__link" href="${href}">${p.titulo}</a></h2>
        ${p.excerpt ? `<p class="nr-card__excerpt">${p.excerpt}</p>` : ''}
        <div class="nr-card__meta">${dateBR(p.publishedAt)} • ${p.autorNome}</div>
      </div>
    </article>
  `;
}

// ================== LOAD MORE BUTTON ==================
function renderLoadMoreBtn() {
  let btn = document.getElementById('nr-load-more');
  if (!btn) {
    btn = document.createElement('div');
    btn.id = 'nr-load-more';
    btn.className = 'nr-load-more-wrap';
    document.getElementById('feed')?.insertAdjacentElement('afterend', btn);
  }
  const hasMore = CURRENT_PAGE < TOTAL_PAGES && !CURRENT_FILTER && !CURRENT_QUERY;
  btn.innerHTML = hasMore ? `<button class="nr-load-more-btn" type="button">Carregar mais</button>` : '';
}

function renderFeedList(append = false) {
  const feed = document.getElementById('feed');
  if (!feed) return;
  const filtered = applyFilters(ALL_POSTS);
  if (!filtered.length) {
    feed.innerHTML = '<p class="nr-empty">Nenhum resultado encontrado.</p>';
    renderLoadMoreBtn();
    return;
  }
  const html = filtered.map(renderCard).join('');
  feed.innerHTML = append ? feed.innerHTML + html : html;
  renderLoadMoreBtn();
}

// ================== DEBOUNCE ==================
function debounce(fn, ms = 250) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

// ================== WORDPRESS API ==================
// Builds the WordPress REST API URL for listing posts.
// _embed includes featured image, category, and author in one request.
function buildListUrl(page) {
  return `${WP_API}/posts?_embed&status=publish&orderby=date&order=desc&per_page=${PAGE_SIZE}&page=${page}`;
}

async function fetchPage(page) {
  const res = await fetch(buildListUrl(page), { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  // WordPress sends total page count in the response header
  const totalPages = parseInt(res.headers.get('X-WP-TotalPages') || '1', 10);
  const data = await res.json();

  return { posts: data.map(normalizePost), pageCount: totalPages };
}

async function fetchPostBySlug(slug) {
  const url = `${WP_API}/posts?slug=${encodeURIComponent(slug)}&_embed&status=publish`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return data.length ? normalizePost(data[0]) : null;
}

// ================== FEED ==================
async function loadFeed(resetState = true) {
  const feed    = document.getElementById('feed');
  const article = document.getElementById('article');
  if (!feed) return;

  if (resetState) { ALL_POSTS = []; CURRENT_PAGE = 1; TOTAL_PAGES = 1; }

  article.hidden = true;
  feed.hidden    = false;
  window.scrollTo({ top: 0, behavior: 'instant' });

  if (!ALL_POSTS.length) {
    feed.innerHTML = '<p class="nr-loading">Carregando…</p>';
    try {
      const { posts, pageCount } = await fetchPage(1);
      ALL_POSTS   = posts;
      TOTAL_PAGES = pageCount;
    } catch (err) {
      console.error('Feed load error:', err);
      feed.innerHTML = '<p class="nr-error">Erro ao carregar posts. Verifique a conexão com o WordPress.</p>';
      return;
    }
  }

  updateMeta();
  renderFeedList();
}

async function loadMore() {
  if (IS_LOADING_MORE || CURRENT_PAGE >= TOTAL_PAGES) return;
  IS_LOADING_MORE = true;
  const btn = document.querySelector('.nr-load-more-btn');
  if (btn) btn.textContent = 'Carregando…';
  try {
    CURRENT_PAGE++;
    const { posts, pageCount } = await fetchPage(CURRENT_PAGE);
    ALL_POSTS   = [...ALL_POSTS, ...posts];
    TOTAL_PAGES = pageCount;
    renderFeedList(true);
  } catch (err) {
    console.error('Load more error:', err);
    CURRENT_PAGE--;
  } finally {
    IS_LOADING_MORE = false;
  }
}

// ================== ARTICLE SHELL ==================
function showArticleShell() {
  const feed    = document.getElementById('feed');
  const article = document.getElementById('article');
  const lm      = document.getElementById('nr-load-more');
  if (!feed || !article) return;
  feed.hidden    = true;
  article.hidden = false;
  if (lm) lm.hidden = true;
  article.innerHTML = '<p class="nr-loading">Abrindo…</p>';
  window.scrollTo({ top: 0, behavior: 'auto' });
}

// ================== SHARE BUTTONS ==================
function buildShareHTML(titulo, url) {
  const waUrl = `https://wa.me/?text=${encodeURIComponent(titulo + ' — ' + url)}`;
  const xUrl  = `https://twitter.com/intent/tweet?text=${encodeURIComponent(titulo)}&url=${encodeURIComponent(url)}`;
  return `
    <div class="nr-share">
      <span class="nr-share__label">Compartilhar:</span>
      <a class="nr-share__btn nr-share__btn--wa" href="${waUrl}" target="_blank" rel="noopener">WhatsApp</a>
      <a class="nr-share__btn nr-share__btn--x"  href="${xUrl}"  target="_blank" rel="noopener">X / Twitter</a>
      <button type="button" class="nr-share__btn nr-share__btn--copy">Copiar link</button>
    </div>
  `;
}

// ================== ARTICLE DETAIL ==================
async function loadPost(slug) {
  const article = document.getElementById('article');
  const lm      = document.getElementById('nr-load-more');
  if (!article) return;

  LAST_VIEW = { filter: CURRENT_FILTER, query: CURRENT_QUERY };
  showArticleShell();
  if (lm) lm.hidden = true;

  try {
    const p = await fetchPostBySlug(slug);

    if (!p) {
      article.innerHTML = `<p class="nr-empty">Post não encontrado.</p>
        <p class="nr-article__back"><a class="nr-back-link" href="#">← Voltar</a></p>`;
      updateMeta({ title: 'Post não encontrado' });
      return;
    }

    const articleUrl = location.href;

    updateMeta({
      title:       p.titulo,
      description: p.excerpt || DEFAULT_DESC,
      url:         articleUrl,
      image:       p.imageUrl || '',
    });

    // WordPress content.rendered is already HTML — render it directly
    article.innerHTML = `
      <article class="nr-article__wrap">
        <div class="nr-article__actions">
          <button type="button" class="nr-back-btn" aria-label="Voltar">← Voltar</button>
        </div>
        <p class="nr-breadcrumb"><a href="#">Início</a> / ${p.categoriaNome || 'Geral'}</p>
        <h1 class="nr-article__title">${p.titulo}</h1>
        <p class="nr-article__meta">${p.categoriaNome || ''} • ${dateBR(p.publishedAt)} • ${p.autorNome}</p>
        ${p.imageUrl ? `<figure class="nr-article__cover"><img src="${p.imageUrl}" alt="${p.titulo}"></figure>` : ''}
        <div class="nr-article-content">${p.conteudo}</div>
        ${buildShareHTML(p.titulo, articleUrl)}
        <p class="nr-article__back"><a class="nr-back-link" href="#">← Voltar</a></p>
      </article>
    `;

    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (e) {
    console.error('Article load error:', e);
    article.innerHTML = '<p class="nr-error">Erro ao carregar o post.</p><p class="nr-article__back"><a class="nr-back-link" href="#">← Voltar</a></p>';
  }
}

// ================== EVENT BINDINGS ==================

function closeDrawerIfOpen() {
  const btn     = document.querySelector('.nr-menu');
  const drawer  = document.getElementById('nr-drawer');
  const overlay = document.querySelector('.nr-overlay');
  if (!btn?.classList.contains('is-open')) return;
  btn.classList.remove('is-open');
  btn.setAttribute('aria-expanded', 'false');
  drawer?.classList.remove('open');
  if (overlay) overlay.hidden = true;
  if (drawer) setTimeout(() => { if (!btn.classList.contains('is-open')) drawer.hidden = true; }, 200);
}

function clearActiveCategory() {
  document.querySelectorAll('a[data-cat].is-active, .nr-topics a.is-active-topic, a[data-cat][aria-current="true"]')
    .forEach(el => { el.classList.remove('is-active', 'is-active-topic'); el.removeAttribute('aria-current'); });
}

function labelUpper(el) {
  return (el.textContent || '').replace(/\s+/g, ' ').trim().toUpperCase();
}

// Handles category filter clicks from topics bar, drawer, footer, and card chips
function bindCategoryClicks() {
  document.addEventListener('click', async (ev) => {
    const a = ev.target.closest('a');
    if (!a) return;

    const href       = (a.getAttribute('href') || '').trim();
    const isExternal = /^https?:\/\//i.test(href) || href.startsWith('mailto:') || href.startsWith('tel:');
    if (isExternal) return;

    const isPostLink = href.startsWith('#/') && !a.classList.contains('nr-card__cat');
    if (isPostLink) return;

    const raw = (a.getAttribute('data-cat') || a.textContent || '').replace(/\s+/g, ' ').trim();
    if (!raw) return;
    if (NON_FILTER_LINKS.has(raw.toUpperCase())) return;

    const inTopicsBar  = !!a.closest('.nr-topics');
    const inDrawer     = !!a.closest('#nr-drawer, .nr-sidebar__inner');
    const inFooterCols = !!a.closest('.nrf-cols');
    const isCardCat    = a.classList.contains('nr-card__cat');
    const hasDataCat   = a.hasAttribute('data-cat');

    if (!(inTopicsBar || inDrawer || inFooterCols || isCardCat || hasDataCat)) return;

    ev.preventDefault();

    const upper    = raw.toUpperCase();
    const cat      = TOPIC_MAP[upper] || raw;
    CURRENT_FILTER = cat;
    CURRENT_QUERY  = '';

    const feed    = document.getElementById('feed');
    const article = document.getElementById('article');
    const lm      = document.getElementById('nr-load-more');
    if (feed && article) { article.hidden = true; feed.hidden = false; }
    if (lm) lm.hidden = false;

    if (!ALL_POSTS.length) {
      try { const { posts, pageCount } = await fetchPage(1); ALL_POSTS = posts; TOTAL_PAGES = pageCount; }
      catch (e) { console.error(e); }
    }

    updateMeta({ title: cat });
    renderFeedList();
    closeDrawerIfOpen();
    clearActiveCategory();

    document.querySelectorAll(`a[data-cat="${cat}"]`).forEach(el => {
      el.classList.add(el.closest('.nr-topics') ? 'is-active-topic' : 'is-active');
      el.setAttribute('aria-current', 'true');
    });

    document.querySelectorAll('.nr-topics a:not([data-cat])').forEach(el => {
      const txt = labelUpper(el);
      if (TOPIC_MAP[txt] === cat || txt === cat.toUpperCase()) {
        el.classList.add('is-active-topic');
        el.setAttribute('aria-current', 'true');
      }
    });
  });
}

// Debounced search — filters cached posts client-side
function bindSearch() {
  const form  = document.querySelector('.nr-search');
  const input = document.getElementById('nr-search-input');
  if (!form || !input) return;

  const applySearch = () => {
    CURRENT_QUERY  = normalize(input.value);
    CURRENT_FILTER = null;
    clearActiveCategory();
    renderFeedList();
    updateMeta();
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    ALL_POSTS.length ? applySearch() : loadFeed().then(applySearch);
  });

  input.addEventListener('input', debounce(() => {
    if (ALL_POSTS.length) applySearch();
  }, 250));
}

// Restores previous feed state when Back is clicked inside an article
function bindBackNav() {
  document.addEventListener('click', (ev) => {
    const backBtn = ev.target.closest('.nr-back-btn, .nr-back-link');
    if (!backBtn) return;
    ev.preventDefault();
    CURRENT_FILTER = LAST_VIEW.filter;
    CURRENT_QUERY  = LAST_VIEW.query;
    const lm = document.getElementById('nr-load-more');
    if (lm) lm.hidden = false;
    loadFeed(false);
    history.pushState('', document.title, location.pathname + location.search);
  });
}

function bindLoadMore() {
  document.addEventListener('click', (ev) => {
    if (!ev.target.matches('.nr-load-more-btn')) return;
    loadMore();
  });
}

// Shows article shell instantly on click and fetches in parallel
function bindPostClicks() {
  document.addEventListener('click', (ev) => {
    if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    const a    = ev.target.closest('a');
    if (!a) return;
    const href = a.getAttribute('href') || '';
    if (!href.startsWith('#/') || a.classList.contains('nr-card__cat')) return;
    ev.preventDefault();
    const slug = decodeURIComponent(href.slice(2));
    if (!slug) return;
    CURRENTLY_LOADING_SLUG = slug;
    showArticleShell();
    location.hash = '#/' + encodeURIComponent(slug);
    loadPost(slug).finally(() => { CURRENTLY_LOADING_SLUG = null; });
  });
}

// Share button: copy link to clipboard
function bindShareCopy() {
  document.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.nr-share__btn--copy');
    if (!btn) return;
    navigator.clipboard?.writeText(location.href)
      .then(() => { btn.textContent = 'Copiado! ✓'; setTimeout(() => btn.textContent = 'Copiar link', 2500); })
      .catch(() => {});
  });
}

// ================== HASH ROUTER ==================
function getSlugFromHash() {
  return location.hash.startsWith('#/') ? decodeURIComponent(location.hash.slice(2)) : null;
}

async function router() {
  const slug = getSlugFromHash();
  if (slug && slug === CURRENTLY_LOADING_SLUG) return;
  slug ? (showArticleShell(), await loadPost(slug)) : await loadFeed();
}

window.addEventListener('hashchange', router);

document.addEventListener('DOMContentLoaded', () => {
  // Wire up admin button to wp-admin using the CMS_URL constant
  const adminLink = document.getElementById('nr-admin-link');
  if (adminLink) adminLink.href = `${CMS_URL}/wp-admin`;

  bindCategoryClicks();
  bindSearch();
  bindBackNav();
  bindLoadMore();
  bindPostClicks();
  bindShareCopy();
  router();
});
