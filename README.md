# Personal site — Jekyll on GitHub Pages

Personal site for Muhammad Maikudi ISAH: **About**, **Research**, **Publications**, **Software**, **CV** and a
**Blog**. Built from the same minimal template as [(Luca Nigro) ngrlcu.github.io](https://github.com/ngrlcu/ngrlcu.github.io/tree/master). 
GitHub builds it every time you push; there is no build step on your side.

## Publish it

1. Create a public GitHub repo named **`<your-username>.github.io`** (must match your GitHub username, e.g. **`iammisah.github.io`**).
2. Upload the contents of this folder to it, or use `GIT commands`; `git init && git add . && git commit -m "First commit" && git push` .
3. Go to repo **Settings → Pages → Build and deployment**, set **Source** to **Deploy from a branch** , branch `main`,
   folder `/ (root)`. Save.
4. After ~1 minute the site is live at **`https://<your-username>.github.io`** (e.g. `https://iammisah.github.io`).

## What to edit

| What | Where |
|---|---|
| Name, links, email, portrait | `_config.yml` |
| Bio and "Now" | `index.html` |
| News items on the front page | `_data/news.yml` |
| Research page | `research.html` |
| Software page | `software.html` |
| CV (and the PDF at `assets/files/CV_Muhammad_Maikudi_ISAH.pdf`) | `_data/cv.yml` |
| Publications | `_data/publications.yml` |
| Navigation | `_data/navigation.yml` |
| Colours, fonts, spacing | `assets/css/style.css` (tokens at the top) |

## Writing a Blog entry

Create `_posts/YYYY-MM-DD-short-name.md`:

```markdown
---
title: Title of the entry
dek: One-line standfirst shown under the title and on the index.
category: notes
cover: /assets/img/blog/name/cover.jpg   # optional
published: true                          # optional, true or false
---

Your text in Markdown.
```

Posts dated in the future are not published until that date. Photos can be added with
`{% include figure.html src="/assets/img/..." caption="..." %}`.

## Preview locally (optional)

```bash
bundle install
bundle exec jekyll serve     # → http://localhost:4000
```

## Notes

- Fonts (Inter, Newsreader — SIL Open Font License) are self-hosted in `assets/fonts/`.
- Light/dark follows the visitor's system; the footer toggle overrides it.
- The About background (`assets/js/slit.js`) and the Papers μSR figure (`assets/js/muon.js`) respect
  "reduce motion" and pause when off screen.
- The visitor counter (`assets/js/visits.js`) uses the free abacus.jasoncameron.dev service; delete the script
  tag in `_layouts/default.html` and the `#visits` line in `index.html` to remove it.
