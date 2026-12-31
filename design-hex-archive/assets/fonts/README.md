# Noto Sans SC（界面主字体）

- **用途**：`tokens.css` 的 `--font-sans` / `--font-num`，中文、拉丁字母和数字统一使用这一字族。
- **文件**：`NotoSansSC-VF.ttf`，可变字重 100–900，取自本机已安装的 Noto Sans SC 字体。
- **许可**：SIL Open Font License 1.1，允许随软件嵌入、再分发和商用；字体本身不得单独出售。许可证全文见同目录 `OFL.txt`。
- **参考来源**：Google Fonts 的 [Noto Sans SC](https://github.com/google/fonts/tree/main/ofl/notosanssc)，上游项目为 [notofonts/noto-cjk](https://github.com/notofonts/noto-cjk)。
- **文件校验**：SHA-256 `763146584CF0710223441356B4395E279021B0806C196614377A7A0174AE074A`。

换机时无需安装系统字体：`tokens.css` 通过 `@font-face` 直接加载本目录文件，并使用 `font-display: swap` 与系统中文无衬线字体兜底。
