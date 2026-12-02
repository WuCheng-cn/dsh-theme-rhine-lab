# Rhine Lab · Analysis OS

[简体中文](README.zh-CN.md)

An unofficial fan theme for the DeepSeek Harness desktop app, with an animated 3D infinity ribbon, frosted conversation surfaces, and two palettes: warm-paper DAY and graphite-orange NIGHT.

## Previews

### DAY

![Rhine Lab DAY palette](docs/screenshots/day.jpg)

### NIGHT

![Rhine Lab NIGHT palette](docs/screenshots/night.png)

## Installation

- **Plugin Market:** Once the theme is listed, search for **Rhine Lab** and click **Install**.
- **By package name:** Once the package is published on [npm](https://www.npmjs.com/package/dsh-theme-rhine-lab), open **Plugins → Add plugin** and enter `dsh-theme-rhine-lab`.

The theme applies automatically when DSH next loads the plugin. If the installer offers to restart DSH, use that action; otherwise, fully quit and reopen DSH. There is no separate Appearance preset to select. Disable conflicting UI themes first. Switch palettes using **DAY / NIGHT** in the title bar or **Ctrl+Shift+D**. To restore the default appearance, disable or remove the plugin and restart DSH.

Developed on Windows with DSH 0.2.2-rc.5. Other platforms and versions are not yet verified. The animated background uses WebGL.

## Build and test

```sh
npm run build
npm test
npm pack --dry-run
```

[stage.html](assets/stage.html) is the editable, single-file scene source. The build combines [scene.js](assets/scene.js) and [theme.core.js](assets/theme.core.js) into [theme.js](assets/theme.js). No build dependencies are required.

## License and attribution

This theme is distributed under [AGPL-3.0-or-later](LICENSE). It was adapted from [rhine-lock](https://github.com/tmc5csxr9m-cpu/rhine-lock) through a single-file personnel archive. Changes include desktop integration, palette controls, a seamless activity animation, removal of the separate card trail, and an original geometric mark. See [third-party notices](THIRD_PARTY_NOTICES.md) for licenses and HDR provenance. No Arknights soundtrack is bundled. This fan project is not affiliated with or endorsed by Hypergryph or DeepSeek.
