# Design system

**The idea: a reading room at night, and books you eat.** One lamp lights a dark green room. Pages are the bright thing in it. Progress is shown by the book itself: read a bite and a bite is gone.

## Colour: 60, 30, 10

| Share | Role | Token | Value |
| --- | --- | --- | --- |
| 60 | The room | `--room`, `--room-deep`, `--room-lift` | `#0f231c`, `#0a1914`, `#183229` |
| 30 | The page | `--page`, `--ink` | `#e9ead9`, `#18261f` |
| 10 | The lamp | `--lamp` | `#e3f06a` |

Lamp yellow marks the main action, finished steps, earned badges and news cards in the feed. Nothing else. Cover colours (oxblood, cobalt, ochre, plum, moss, clay, ink, pine) appear only on books.

## Type

| Face | Job | Why |
| --- | --- | --- |
| Bricolage Grotesque, extra bold | Headings, logo, book covers | Chunky, with sharp notches cut into the letters. They look like small bites |
| Anek | Reading, buttons, labels | An Indian type family with matching designs across Indian scripts, so Hindi and English pages feel like one book |

| Step | Size / line height |
| --- | --- |
| Hero | 80 / 80, scales down on phones |
| H2 | 40 / 48, 32 / 40 on phones |
| H3 | 24 / 32 |
| Reading | 20 / 32, 18 / 28 on phones |
| Interface | 18 / 24 |
| Small | 16 / 24 |
| Label | 14 / 16 |

Devanagari ships with the app. Other scripts use the device's own fonts for now.

## Space

An 8 point grid: 8, 16, 24, 32, 40, 48, 64, 96. Half steps of 4 are allowed inside small controls.

## Depth

- **Isometric** for objects: books, route steps, the hero stack. All drawn by `iso.js` with one projection. Books are built from stacked slices, so a bite shows real page edges.
- **Glass** only for things that float: navigation, the reader dock, the hero panels.
- **Cards** in the feed are thrown, not scrolled. They tilt with your thumb and say More or Less before you let go. Buttons and arrow keys do the same job.
- **Paper** for anything you read or answer. In a whole book the page fills the screen and everything else steps back. Highlights are lamp yellow, like light on the line. A dark card in the text marks where today ends. The reader is a stack of sheets, quizzes are ruled index cards.
- **Real-object cues** only where they explain a control: a ribbon you pull to pin, a mic button that presses in.
- **Light** comes from the lamp. On a computer it follows the pointer in the hero.

## Behaviour

- **Shared element:** the book you tap on the shelf grows into the cover in the reader, and shrinks back when you leave.
- **Progressive disclosure:** a bite shows one idea. "Go deeper" adds the example or the limit. Voice and speed sit in You, not in the reader. Route steps list their concepts only when they are next or done.
- **Motion answers an action.** Nothing loops except the short waiting dots. Reduced motion is respected.

## Words

Say what happens. "Make bites", not "Generate". Errors say what went wrong and what to do. No long dashes.

## Accessibility

Visible focus, labels on icon buttons, live announcements for results, and right or wrong shown in words as well as colour. Not yet tested with a screen reader.
