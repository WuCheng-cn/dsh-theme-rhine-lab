# Rhine Lab · Analysis OS

A non-official fan theme for the DeepSeek Harness desktop GUI. An animated 3D ribbon, frosted conversation surfaces, and two palettes: DAY (warm paper) and NIGHT (graphite and orange).

莱茵生命风格的非官方 DSH 桌面主题：动态 3D ∞ 纸带、磨砂对话气泡，以及纸白 DAY／石墨橙 NIGHT 两套配色。

## Installation / 安装

See the [npm package page](https://www.npmjs.com/package/dsh-theme-rhine-lab) for available versions. Community market listing is managed separately. / 已发布版本以 npm 为准，社区市场收录另行审核。

In DSH desktop, open **Plugins → Add plugin**, enter `dsh-theme-rhine-lab`, and restart DSH after installation. If you already have another UI theme plugin, disable it first. Switch palettes with **DAY / NIGHT** in the title bar or **Ctrl+Shift+D**. Disable or remove the plugin and restart to restore the original appearance.

在 DSH 桌面版打开 **插件 → 添加插件**，输入 `dsh-theme-rhine-lab`。安装后完全退出并重启应用。若已启用其他界面主题，建议先停用。右上角 **DAY / NIGHT** 或 **Ctrl+Shift+D** 切换配色。停用或卸载后重启即可恢复默认外观。

This is an injected desktop theme bundle, not a built-in Appearance preset. Developed on Windows with the DSH 0.2.2-rc.5 runtime; other versions and platforms are not yet verified. WebGL is used for the animated background.

## Build and test / 构建与测试

```sh
npm run build
npm test
npm pack --dry-run
```

[assets/stage.html](assets/stage.html) is the editable, single-file scene source. The build combines [assets/scene.js](assets/scene.js) and [assets/theme.core.js](assets/theme.core.js) into [assets/theme.js](assets/theme.js). No build dependencies are required.

## License and attribution / 许可与致谢

The theme is distributed under **AGPL-3.0-or-later** (see [LICENSE](LICENSE)). The scene and design were adapted from [rhine-lock](https://github.com/tmc5csxr9m-cpu/rhine-lock) into a single-file personnel archive and then into a DSH theme. Changes include desktop integration, DAY/NIGHT palette controls, seam continuity during activity animation, removal of the separate card trail, and replacement of the traced emblem with an original geometric mark. For source, use the GitHub tag matching the package version.

Third-party licenses and the generated HDR provenance are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). No Arknights soundtrack is bundled. Arknights and Rhine Lab are used here as references to the original work; this fan project is not affiliated with or endorsed by Hypergryph or DeepSeek.
