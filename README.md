# Notícia Relâmpago

A fast, CNN-style news portal built with a **Strapi 5 headless CMS** backend and a **vanilla JS / HTML / CSS** frontend — no build step required on the client side.

## Project structure

```
relampago-news/
├── index.html          # Single-page app shell (hash router)
├── styles.css          # All styles — responsive, dark footer, card grid
├── assets/
│   └── js/
│       └── app.js      # Strapi API client, router, feed & article rendering
├── favicon.png
├── noticia-relampago-logo.png
└── cms/                # Strapi 5 backend (headless CMS)
    ├── config/         # Database, server, API, middleware config
    ├── src/
    │   └── api/
    │       ├── post/       # Content type: Post (title, slug, excerpt, cover, content, category, author)
    │       ├── categoria/  # Content type: Category
    │       └── autor/      # Content type: Author
    ├── database/
    ├── types/
    ├── public/
    ├── package.json
    └── .env.example
```

## Tech stack

| Layer    | Tech |
|----------|------|
| CMS      | [Strapi 5](https://strapi.io) (SQLite by default, supports MySQL / PostgreSQL) |
| Frontend | Vanilla JS, HTML5, CSS3 — no framework, no build step |
| Routing  | Hash-based SPA (`#/post-slug`) |
| Hosting  | CMS → any Node host (Railway, Render, Strapi Cloud). Frontend → GitHub Pages, Netlify, Vercel |

## Getting started

### 1. Start the CMS

```bash
cd cms
cp .env.example .env   # fill in APP_KEYS, JWT_SECRET, etc.
npm install
npm run dev            # http://localhost:1337/admin
```

> **Node requirement:** 18 – 22.x

After the first run, open the Strapi admin, create at least one **Category**, one **Author**, and one **Post**, then set **Public** read permissions in *Settings → Roles → Public* for `post`, `categoria`, and `autor`.

### 2. Point the frontend to your CMS

Open [assets/js/app.js](assets/js/app.js) and update the `CMS_URL` constant:

```js
const CMS_URL = 'http://localhost:1337'; // local dev
// or your cloud URL, e.g. 'https://my-strapi.railway.app'
```

### 3. Open the frontend

Serve the root folder with any static server:

```bash
# Python (no install needed)
python -m http.server 8080

# Node
npx serve .
```

Or just open `index.html` directly in the browser — it works via `file://` as long as your Strapi instance allows CORS from the origin you're using.

## Features

- **Feed page** — post cards in a responsive 3-column grid, sorted by publish date
- **Article detail** — full article rendered inside the same page (no page reload)
- **Category filtering** — click any topic in the header bar, sidebar, card chip, or footer
- **Debounced search** — instant client-side search across title, excerpt, and body
- **Hash router** — shareable URLs like `/#/my-post-slug`
- **Back navigation** — restores the previous filter / search state
- **CMS admin** — publish, draft, schedule posts from the Strapi dashboard
- **Responsive** — 3 → 2 → 1 column layout, mobile-friendly drawer menu

## Publishing on GitHub Pages

1. Push this repo to GitHub.
2. Go to **Settings → Pages → Source** and select the root of your main branch.
3. Update `CMS_URL` in `app.js` to your production Strapi URL.
4. Your site will be live at `https://<username>.github.io/<repo>/`.

> The `cms/` folder does **not** get served by GitHub Pages — it needs its own server.

## Content types (Strapi)

### Post
| Field      | Type       | Notes |
|------------|------------|-------|
| titulo     | String     | Required |
| slug       | UID        | Auto-generated from title |
| excerpt    | Text       | Short summary shown on cards |
| conteudo   | Rich Text (Blocks) | Full article body |
| capa       | Media      | Cover image |
| categoria  | Relation (many-to-one) | → Categoria |
| autor      | Relation (many-to-one) | → Autor |

### Categoria
| Field | Type   |
|-------|--------|
| nome  | String |
| slug  | UID    |

### Autor
| Field | Type       |
|-------|------------|
| nome  | String     |
| bio   | Rich Text  |

## License

MIT
