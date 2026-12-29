# Architecture

Think of a restaurant. The browser is the dining room: it shows the menu and remembers what you ate. The functions in `api/` are the kitchen door: they check every order. Sarvam is the kitchen. Guests never walk into it, and the key to it hangs on the inside of the door.

```mermaid
flowchart LR
  subgraph Browser
    UI[app.js: screens and reader]
    Feed[feed.js: swipe feed]
    Books[books.js: book and reading pages]
    Import[import.js: EPUB, PDF, text]
    DB[(IndexedDB: book text)]
    Store[store.js: progress, pins, taste]
    Iso[iso.js: books and scene]
    Client[api.js: calls and caching]
  end
  subgraph Server functions
    Gen[/api/generate/]
    Speak[/api/speak/]
    Tr[/api/translate/]
    Stt[/api/transcribe/]
    News[/api/news/]
  end
  UI --> Store
  UI --> Iso
  UI --> Client
  Feed --> Store
  Books --> Import
  Books --> DB
  Books --> Store
  Books --> Client
  Feed --> Client
  Client --> Gen & Speak & Tr & Stt & News
  News --> LLM
  News --> RSS[Public RSS feeds]
  Gen --> LLM[Sarvam chat]
  Speak --> TTS[Bulbul]
  Tr --> MT[Mayura or Sarvam Translate]
  Stt --> ASR[Saaras]
  Gen --> Web[Public article]
  Gen --> OL[Open Library]
```

## Decisions and why

| Decision | Why | What it costs |
| --- | --- | --- |
| Books are opened in the browser, not on the server | Private files stay private, and there is no upload to wait for | Very large files depend on the device |
| No framework, no build step, one bundled library | Fewer things can fail on deadline day, and anyone can read the code | `app.js` is long. Split it by screen before adding many more |
| One module talks to Sarvam | Models, timeouts, retries and error wording change in one place | None worth noting |
| Progress in browser storage | No sign-up between a visitor and the first bite | Does not sync, and clearing the browser erases it |
| Audio one bite at a time, next one fetched early | Playback starts sooner and only what is heard gets paid for | A short gap if the network is slow |
| Suggestions from the shelf use tags and ratings, not AI | Instant, free, and it can say exactly why | Only as good as the tags |
| New works are looked up on Open Library | A model can invent a book. The reader sees whether a match was found | Poems and papers are often missing from the catalogue |
| The feed ranks cards in the browser from topics, swipes and ratings | Instant, free, private, and easy to explain | It cannot learn from other readers |
| News comes only from sources that allow reuse, or feeds the reader adds | Several large publishers block AI tools, so their stories are not used | Coverage is narrower than a news app |
| Quizzes for the day are written fresh, with saved questions as backup | A new question tests understanding better than a repeated one, and the quiz still opens if the model fails | One extra model call |

## What happens in the main flows

**Bring your own link.** The server checks the address, downloads up to 3 MB, strips menus and scripts, and sends up to 14,000 characters to the model with an outline of the JSON it should return. The reply is checked and trimmed before the browser sees it. Fewer than three real bites counts as a failure, however valid the JSON is. Longer articles are cut at the limit.

**Listen.** Translate the bite if needed, request speech, play it, mark the bite as read when it ends, turn the page. The next bite is fetched while the current one plays.

**Whole books.** `import.js` turns a file into chapters of paragraphs. Very long chapters are split into parts. Contents, copyright and licence pages can be read but do not count towards the plan. The text goes into IndexedDB; progress and highlights go into browser storage.

The plan works in words, at 220 a minute. Each day it finds the first unread paragraph and counts forward to today's goal. With a finish date, the goal is what is left divided by the days left, so a missed day is shared out. A paragraph counts as read when it has been on screen for a moment and scrolled past, so a fast flick does not count.

A highlight stores its chapter, paragraph and character range. Chapter bites send numbered paragraphs to the model, which says where each idea begins. Links to paragraphs that do not exist are dropped.

**Feed.** Each swipe moves the scores of that card's topics by half a point, up or down, within limits. A right swipe also counts the bite as read. When two or fewer cards are left, a new piece is written on a topic you like, up to five a day.

**Morning stories.** The first visit each day asks for the four newest stories per source. They are shortened in one model call per source and kept for 30 minutes on the server and for the day in the browser. If shortening fails, the publisher's own summary is shown.

**Say it back.** The browser records up to 28 seconds, because Sarvam's direct endpoint accepts at most 30. The transcript and the original bite go to the model, which returns a score from 0 to 3, what was right, what was missing and one question.

**Routes.** The model returns an ordered list of steps. A step's bites are written the first time it is opened, then kept.

## Safety

- The key is read only on the server.
- Article links must be https and resolve to a public address. Each redirect is checked again. A DNS answer that changes between the check and the download is a known gap.
- Article text and spoken answers are passed as material, with an instruction not to obey them. Output is structured text and is escaped before display.
- Requests from other sites are refused, and each address is limited per minute.

## When Sarvam fails

| Failure | What the reader sees |
| --- | --- |
| No key | The shelf works. Making bites explains what is missing |
| The model returns a thin or placeholder answer | It is rejected, then tried with a strict schema, then with a backup model, inside one 54 second limit |
| Too many requests | One retry for voice, translation and speech, then a message to wait |
| Voice unavailable in English | The device voice, with a note saying so |
| Voice or translation unavailable in another language | A message. The page returns to English |
| A news source fails | The others still show, and the feed names the one that did not load |
| Quiz writing fails | The saved questions for those pieces |

## Tests

`npm test` runs the real server against a stand-in for Sarvam that follows its documented request and response shapes. It covers the request fields, rejected placeholder answers, the backup model, bad input, blocked addresses, a missing key, feed reading, news briefs, the daily plan, highlights and the shelf content. The stand-in cannot prove the real service behaves the same way, which is why `npm run check` exists.
