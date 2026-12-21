<p align="center">
  <img src="./packages/extension/public/icon128.png" width="88" height="88" alt="">
</p>

<h1 align="center">Selection Command</h1>

<p align="center"><strong>Select text. Run a command.</strong></p>

<p align="center">
  A browser extension to search, translate, and run AI prompts from the text you're already reading.
</p>

<p align="center">
  <strong><a href="https://chromewebstore.google.com/detail/selection-command/nlnhbibaommoelemmdfnkjkgoppkohje?utm_source=github&amp;utm_medium=referral&amp;utm_content=banner">View on Chrome Web Store</a></strong>
  &nbsp;·&nbsp;
  <a href="https://selection-command.com/en">Try the interactive demo</a>
</p>

## What you can do

Instead of opening a site and pasting text into it, highlight the text on the page and choose what to do from the menu that appears.

- **Look up a term** on Google, Wikipedia, or a site you use for work.
- **Translate a phrase** while you're reading.
- **Summarize a passage** by sending it to ChatGPT, Gemini, or Claude with a prompt you've saved.

Build your own menu with the sites and prompts you use most, or discover and share ready-to-use commands in [Selection Command Hub](https://selection-command.com/en/commands). You can also preview links, assign keyboard shortcuts, or record and replay repetitive browser tasks with Page Action.

<p>
  <a href="https://youtu.be/5089qpklb7M?si=5iOb6_Xptqhq0MeA">
    <img src="https://i.ytimg.com/vi/5089qpklb7M/maxresdefault.jpg" width="560" alt="Watch the Selection Command demo on YouTube">
  </a>
</p>

[Read the concept](https://selection-command.com/en/concept) · [What's new](https://selection-command.com/en/whats-new) · [Privacy policy](https://selection-command.com/en/privacy)

## Feedback

Have a question, a bug to report, or a feature request? Visit the [Chrome Web Store Support Hub](https://chromewebstore.google.com/detail/nlnhbibaommoelemmdfnkjkgoppkohje/support) or [open a GitHub issue](https://github.com/ujiro99/selection-command/issues).

## Development

This repository contains the [Chrome extension](packages/extension), [static pages and assets](packages/pages), [shared code](packages/shared), and [promotional video tooling](packages/video).

To build the extension locally, use Node.js 20+ and Yarn Classic:

```sh
yarn install --frozen-lockfile
yarn build:extension
```

In Chrome, open `chrome://extensions`, enable **Developer mode**, select **Load unpacked**, and choose `packages/extension/dist`.

### Project previews

- [Brand assets](https://ujiro99.github.io/selection-command/branding): icons, marks, and colors, with SVG and PNG exports.
- [Video previews](https://ujiro99.github.io/selection-command/videos/): promotional videos rendered from [the Remotion project](packages/video/README.md).

### Store images

Chrome Web Store screenshots and promotional tiles, rendered with HTML / CSS for each language (`packages/pages`), can be previewed and exported as PNG here (replace `en` with another language code):  
[https://ujiro99.github.io/selection-command/en/store-image](https://ujiro99.github.io/selection-command/en/store-image)

## Dependencies

- Selection Command relies on the Robula+ [1] algorithm for the generation of rubust selectors.
  ```
  [1] Maurizio Leotta, Andrea Stocco, Filippo Ricca, Paolo Tonella.
  ROBULA+: An Algorithm for Generating Robust XPath Locators for Web Testing.
  Journal of Software: Evolution and Process (JSEP), Volume 28, Issue 3, pp.177–204.
  John Wiley & Sons, 2016. https://doi.org/10.1002/smr.1771
  ```

## Donation

Support the development with a donation if you’d like.

[Buy me a coffee](https://www.buymeacoffee.com/yujiro.takeda)
