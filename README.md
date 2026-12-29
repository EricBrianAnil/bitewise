# Bitewise

A scroll that leaves you knowing something. Bitewise cuts books, texts and research into one-minute bites, reads them aloud in 11 languages, and checks that they stuck.

![Bitewise home: a bitten stack of books under a reading lamp](docs/images/hero.png)

Built for the Sarvam Year-End Hackathon, December 2026.

## The problem

Most of us scroll for an hour a day and keep nothing from it. The articles we save go unread. When we do read, rereading feels like learning, yet a 2006 study found that people who tested themselves remembered more a week later than people who reread ([Roediger and Karpicke](https://doi.org/10.1111/j.1467-9280.2006.01693.x)). Bitewise keeps the scroll and changes what is in it.

## What you can do

- **Read a whole book, a little each day.** Add an EPUB, PDF or text file. Pick minutes a day or a finish date, and a marker in the text shows where today ends. Jump between chapters, highlight lines, add notes, pin quotes, and listen.
- **Check each chapter.** Get bites and a quiz for any chapter. Each bite links to the passage it came from.
- **Swipe a feed.** One idea at a time. Right for more like this, left for less. It learns from your swipes and the topics you pick, and writes new bites when it runs low.
- **Morning stories.** Short briefs from Global Voices and NASA, plus up to three Substacks or RSS feeds you add. Each links to the original.
- **Read in bites.** Full-screen pages you swipe through. Each page you finish takes a bite out of the book on your shelf.
- **Listen.** The whole piece plays like an audiobook and turns its own pages, in English and 10 Indian languages.
- **Bring your own.** Give it a public article link, pasted text or a topic. You get five bites and a quiz.
- **Say it back.** Explain an idea aloud in your own words. Bitewise transcribes it, marks it out of 3 and tells you what you missed.
- **Prove it.** Quizzes for a piece, for today and for the week. A question you miss comes back the next day.
- **Follow a route.** Ask for "Rust" or "Mughal history" and get an ordered route of steps, each written when you open it, with a badge at the end.
- **Find the next thing.** Suggestions from the shelf come from your ratings and say why. "Look beyond the shelf" asks the model for new works, then looks each one up on Open Library and tells you when it was not found.
- **Pin** what is worth keeping. **Earn** crumbs, streaks and badges.

## Where Sarvam does the work

| Product | Model | Used for |
| --- | --- | --- |
| Chat completions | `sarvam-105b`, `gemma4` as backup | Bites, quizzes, routes, news briefs, marking, recommendations |
| Text to speech | `bulbul:v3` | Narration in 11 languages |
| Translation | `mayura:v1`, `sarvam-translate:v1` for long text | Reading in another language |
| Speech to text | `saaras:v4` | Say it back |

All calls go through `api/_lib/sarvam.js`. The key never reaches the browser.

## Run it

You need Node 20.12 or newer. There is nothing to install and no build step. The one library, PDF.js, is included and loads only when you open a PDF.

```bash
cp .env.example .env.local     # then add your SARVAM_API_KEY
npm run check                  # one real call to each Sarvam product
npm run dev                    # http://localhost:3000
```

Without a key the built-in shelf, saved quizzes, pins and progress still work, and narration in English falls back to your device voice.

| Command | What it does |
| --- | --- |
| `npm run dev` | The app and its API |
| `npm run dev:mock` | The same app against a pretend Sarvam, for UI work without spending credits |
| `npm run check` | Confirms your key, the models and the voices with small real calls |
| `npm test` | API, safety and content tests |

## Deploy to Vercel

1. Import the repo at vercel.com/new. Leave every build setting as it is.
2. Add `SARVAM_API_KEY` under Environment Variables.
3. Deploy.

## Honest limits

- Progress lives in your browser. There are no accounts yet, so it does not follow you to another device.
- AI writing can be wrong. Pieces made from a link or pasted text are told to use only that source. Pieces made from a topic have no source and say so.
- Books stay in the browser where you added them. Copy-protected books and scanned PDFs cannot be opened.
- PDFs do not store paragraphs or chapters reliably, so Bitewise rebuilds them. Expect some mistakes. EPUB is better when you have the choice.
- When you ask for chapter bites or press Listen, that text is sent to Sarvam. Nothing else from the book leaves your device.
- Morning stories load when you open the feed. Nothing is sent to you. The two built-in sources are not a full news service.
- The feed writes at most five new pieces a day per browser, to protect credits.
- Article links work for public web pages. Paywalled pages and links to PDFs do not. Add a PDF as a book instead.
- The rate limit is per server instance. It slows abuse but is not a spending cap.

## Docs

- [Architecture](docs/ARCHITECTURE.md)
- [Design system](docs/DESIGN_SYSTEM.md)
- [Roadmap](docs/ROADMAP.md)
- [Changelog](CHANGELOG.md)

## Content and licences

Code is MIT. PDF.js is by Mozilla, under the Apache 2.0 licence in `public/vendor`. The shelf holds original summaries, each linked to its source. Bricolage Grotesque and Anek are used under the SIL Open Font License.
