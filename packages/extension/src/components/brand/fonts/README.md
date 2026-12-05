# ロゴ用フォント

`dm-sans-logo-600.woff2` は、ロゴ（`../Logo.tsx`）の「Selection Command」を描画するためだけのフォントです。

- 元フォント: [DM Sans](https://github.com/google/fonts/tree/main/ofl/dmsans)（SIL Open Font License 1.1、`OFL.txt` を参照）
- 太さ 600、optical size 9pt に固定しています。pages の `next/font` 経由の DM Sans（Google Fonts の配信）と同じ字形です。
- 「Selection Command」に含まれる文字だけに切り詰めています。ロゴの文言を変えたら、作り直す必要があります。
- 4 KB 未満なので、Vite により CSS へ data URI として埋め込まれます。

## 作り直し方

[fonttools](https://github.com/fonttools/fonttools) を使います（`pip install fonttools brotli`）。

```bash
curl -L -o DMSans.ttf "https://github.com/google/fonts/raw/main/ofl/dmsans/DMSans%5Bopsz,wght%5D.ttf"
fonttools varLib.instancer DMSans.ttf wght=600 opsz=9 -o DMSans-600.ttf
pyftsubset DMSans-600.ttf --text='Selection Command' --flavor=woff2 \
  --layout-features='kern' --no-hinting --desubroutinize \
  --output-file=dm-sans-logo-600.woff2
```
