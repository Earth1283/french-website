# Docs and names that lie

Trust the code over these.

## README.rst

- It's reStructuredText, not Markdown. Edit it with RST syntax (`.. code-block::`, double backticks).
- **Unit numbers** ("Unit 1" emergency, "Unit 4" money, "Unit 10" false friends, "Unit 11" grammar) are from an older ordering. There are now 32 units, and pronunciation and building-blocks come first.
- "Audio Pronunciation … Uses the Web Speech API — no API key, works offline" is still true for the device voice. The optional Gemini voices are described separately further down.

## Three product names

| Name | Used in |
|---|---|
| **Oh Non! Le French Website** | `README.rst`, `server/README.md` |
| **Bonjour Survival** | `index.html` `<title>`/OG tags, `manifest.json`, SW cache name, the demo video |
| **french-website** | repo, `package.json`, deploy path, localStorage prefix (`french-*`) |

The user-facing name is **Bonjour Survival**, which is what the demo video uses. Don't introduce a fourth name, and don't "unify" them without asking.

## Code comments

- `unit12Mode` / `isUnit12Unlocked` mean "the slang unit", not unit #12 (see [content.md](content.md#unit12mode)).

## Store and file names

- `conversationStore` holds the Gemini key for **all** AI features, not just conversation.
- `src/data/lessons/grammar-survival.ts` belongs to the unit with id and slug `grammar`.
- The `deepLessons` "reading chapters" are called "Full lesson" in the UI, "deep lesson" in code, and "explore" phase in `Lesson.tsx`.
