# Project Context: Bangle.js 2 (Espruino)

## Target Runtime & Constraints
- Target hardware: **Bangle.js 2** (nRF52840, 176×176 always-on color LCD, 1 side button `BTN1`/`BTN`, touchscreen).
- Engine: **Espruino JavaScript** (ES5/partial ES6 subset — NOT Node.js, NOT a browser).
- **Never use:** `async`/`await`, `fetch()`, `import`/`export`, DOM APIs, Node built-ins (`fs`, `path`), optional chaining (`?.`), nullish coalescing (`??`), or heavy array allocations inside render loops.
- Keep RAM usage minimal. Prefer pre-allocated buffers/variables, reuse strings, and avoid unnecessary closures in frequent callbacks.

## Core Bangle.js / Espruino APIs
- Graphics: Global `g` object (`g.clear()`, `g.setFont()`, `g.drawString()`, `g.fillRect()`, `g.flip()` only when needed). Use `g.reset()` before changing colors/fonts.
- UI & Input: Use `Bangle.setUI(...)` to register button/touch/swipe handlers so previous handlers are properly cleaned up. Use `Bangle.loadWidgets()` and `Bangle.drawWidgets()` if the app shows widgets.
- Hardware / OS helpers: `Bangle.*` for watch-specific events/hardware, `E.*` for Espruino utilities (e.g., `E.showMessage()`, `E.showMenu()`, `E.showPrompt()`).
- Storage: Use `require("Storage")` (`readJSON`, `writeJSON`, `read`, `write`). Never overwrite `.boot0` or core system files.
- Timers & Power: Always clear `setInterval` / `setTimeout` handles when switching screens or unloading; avoid polling `BTN.read()` in loops—use `setWatch` or `Bangle.setUI`.

## Code Style & Conventions
- Wrap standalone app code in a block `{ ... }` so local variables don't leak into global RAM.
- Upload target during development is **RAM** (or a specific app file in `Storage`, never bare Flash overwrite).
- Use `console.log()` for debugging over Web Bluetooth / REPL.

## Testing & Verification
- Do not attempt to run app code directly with `node` unless testing pure JS helper functions mocked outside Espruino globals.
- Check syntax compatibility with Espruino before declaring a task done.