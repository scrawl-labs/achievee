---
name: card-news
description: Make an Instagram card-news post (1080x1350 slides) for one emotion from the emotion dictionary, in the confirmed Achievee style: drawing cover, iPhone-Notes-style memo slides, closing question. Use when the owner asks for an Instagram post, 카드뉴스, 인스타 게시물, or slides for an emotion drawing.
---

# Card news for @achievee.app

One post is about one emotion word, built around the owner's drawing in `public/emotion-art/`.
The owner writes in Korean; reply in Korean.

## The four slides (confirmed with 홀가분하다, 2026-12-31)

All slides are 1080 x 1350 (Instagram's tallest card, 4:5), white background.

1. **cover**: the drawing on the left, the word in bold type to the right of its face.
2. **memo**: the owner's story, as an iPhone Notes screen. Title is a short scene ("걱정한 일을 다 마치고 난 밤의 홀가분함"), then the story in short paragraphs.
3. **memo**: the word itself. Title is the word; one paragraph on what it means, one on how it differs from its nearest word (from `near` in `src/lib/emotionArt.ts`).
4. **question**: a question back to readers ("여러분들은 / 어떨 때 / 홀가분한가요?") with a small copy of the drawing bottom right.

`examples/holgabun.json` is the first post, exactly as published. Copy it as the starting point.

## Making it

From the repo root (needs `npm install` for the font, and Playwright):

```bash
node .claude/skills/card-news/template/make.js my-post.json out/
```

It writes `out/<name>-1.png` and on. It warns when a memo's text runs past the bottom; trim the text then (a memo holds about 10 lines, blank lines included).

Slide fields:
- cover: `art` (path from repo root), `word`
- memo: `date` (as Notes shows it, e.g. `December 31, 2026 at 6:29 PM`; give slide 3 a time a minute or two after slide 2), `title`, `body` (array of paragraphs)
- question: `art`, `lines` (array, one per line)

Put the caption in `caption`: the owner's own story, the question, then `#<word> #오늘의감정 #감정일기`.

## Memo slide rules

- The top bar (back, undo, share, more) is cut from a real Notes screenshot: `template/chrome-buttons.png`. The time/battery row and the bottom toolbar are left out on purpose; the owner chose that so the card is not cramped.
- Text is Pretendard sized so line breaks fall where Notes puts them. Notes breaks inside words ("관 / 계를"); that is expected.
- Don't redraw the icons in SVG or restyle the screen. The owner wants it identical to the iPhone app.

## Taste (from the owner's feedback)

- Plain and quiet. No logo on slides, no labels, page numbers, pills, tinted cards or decorative dots.
- Type the word; don't use the owner's handwriting.
- No quote marks around words in the text.
- Split content across slides rather than crowding one.
- A comic/webtoon version was tried and rejected.
- Use the owner's words for the story; don't invent dialogue.

Keep finished PNGs outside the repo and send them to the owner; don't commit them.
