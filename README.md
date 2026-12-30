<p align="center">
  <img src="docs/img/icon-192.png" width="96" height="96" alt="Hyprtile icon">
</p>

<h1 align="center">Hyprtile</h1>

<p align="center">A tiling Linux desktop as your Android home screen. Inspired by Hyprland, Omarchy and kitty.</p>

<p align="center">
  <a href="https://play.google.com/store/apps/details?id=com.zanoshky.hyprtile"><b>Google Play</b></a> ·
  <a href="https://zanoshky.github.io/hyprtile-launcher/privacy.html"><b>Privacy</b></a> ·
  <a href="https://zanoshky.github.io/hyprtile-launcher/"><b>User guide</b></a> ·
  <a href="https://github.com/Zanoshky/hyprtile-launcher/issues/new/choose"><b>Report a bug</b></a>
</p>

<p align="center">
  <img src="docs/img/look-pastel-haze.webp" width="320" alt="The Hyprtile home screen">
</p>

This repo is the public home for Hyprtile users. It has the user guide, bug reports and feature requests. The app is a free Android launcher, with an optional Pro. Its source is not here.

## Quick start

1. Install Hyprtile from Google Play. It runs on Android 10 or newer.
2. Open it and take the tour. The tour acts out each gesture on your own windows.
3. Tap set up your phone. It covers default home, lock screen, notification access and more.
4. Swipe sideways for workspaces. Swipe up for rofi. Double tap a window for full screen.
5. Hold an empty spot for edit mode, then pick a preset under look.

## The guide

| Page | What is in it |
| --- | --- |
| [Guide](https://zanoshky.github.io/hyprtile-launcher/guide.html) | Everything from A to Z, in order |
| [Use cases](https://zanoshky.github.io/hyprtile-launcher/use-cases.html) | Ways to set it up |
| [Cookbook](https://zanoshky.github.io/hyprtile-launcher/cookbook.html) | Short recipes, a few taps each |
| [FAQ](https://zanoshky.github.io/hyprtile-launcher/faq.html) | Answers and fixes for common problems |
| [Report a bug](https://zanoshky.github.io/hyprtile-launcher/report.html) | What to include in a good report |

The guide source is plain HTML in [docs](docs).

## Report a bug or ask for a feature

1. Search the [open issues](https://github.com/Zanoshky/hyprtile-launcher/issues) first. If yours is there, add a thumbs up or a comment.
2. Otherwise open a [bug report](https://github.com/Zanoshky/hyprtile-launcher/issues/new?template=bug_report.yml) or a [feature request](https://github.com/Zanoshky/hyprtile-launcher/issues/new?template=feature_request.yml).
3. Add your app version, phone model and Android version. Add a screenshot if you can. Crop out all private data first, because issues are public.

## License

We share the guide text and images in this repo under [CC BY 4.0](LICENSE). The Hyprtile app itself is proprietary and is not covered by this license.

## Config pages

`docs/config.html` is the online editor and reference for `hyprtile.conf`. `docs/hyprtile.conf.txt`, `docs/hyprtile-conf.json` and `docs/llms.txt` come from the same data. A script writes all four from the spec. The app makes the spec from its own source. Do not edit them by hand.

After each release, make the spec in the app repo, then make the pages here:

```
cd ~/coding/hyprtile && ./gradlew :app:testDebugUnitTest --tests '*ConfSpecExportTest*'
cd ~/coding/hyprtile-launcher && node scripts/conf-pages.mjs ~/coding/hyprtile/app/build/conf-spec/hyprtile-conf.json
```

Then commit and push. The script needs only Node. The text in `scripts/conf-intro.html` and the mockup in `scripts/conf-lab.html` go into the page without change.
