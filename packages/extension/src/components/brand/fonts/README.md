# ロゴ用フォント

`dm-sans-logo-600.woff2` は、ロゴ（`../Logo.tsx`）の「Selection Command」を描画するためだけのフォントです。

- 元フォント: [DM Sans](https://github.com/google/fonts/tree/main/ofl/dmsans)（SIL Open Font License 1.1、`OFL.txt` を参照）
- フォントはバンドルに埋め込まれて配布されるため、OFL の条件（配布物に著作権表示とライセンスを含める）を満たすよう、同じ内容を `public/licenses/DMSans-OFL.txt` に置いて拡張機能の zip に同梱しています。`OFL.txt` を更新したら、こちらも合わせて更新してください。
- 太さ 600、optical size 14pt に固定しています。pages の `next/font` 経由の DM Sans（Google Fonts の配信）と同じ字形・文字幅です。
- 「Selection Command」に含まれる文字と「0」だけに切り詰めています。ロゴの文言を変えたら、作り直す必要があります。「Hub」の文字は含まないため、拡張機能の Logo では Hub 表示を使えません。
- 「0」は表示には使いませんが、削らないでください。ロゴの間隔やポインター位置は `ch`（「0」の幅）で指定しており、フォントに「0」がないと Chrome は 1ch を 0.5em とみなすため、pages より約 3 割狭くなります。
- `../logoFont.ts` が `?inline` で data URL として読み込み、`FontFace` API で document に登録します。Shadow DOM 内の `@font-face` は Chrome で無視されるため、コンテンツスクリプトでも使えるように CSS ではなくこの方法にしています。

## 作り直し方

[fonttools](https://github.com/fonttools/fonttools) を使います（`pip install fonttools brotli`）。

```bash
curl -L -o DMSans.ttf "https://github.com/google/fonts/raw/main/ofl/dmsans/DMSans%5Bopsz,wght%5D.ttf"
fonttools varLib.instancer DMSans.ttf wght=600 opsz=14 -o DMSans-600.ttf
pyftsubset DMSans-600.ttf --text='Selection Command0' --flavor=woff2 \
  --layout-features='kern' --no-hinting --desubroutinize \
  --output-file=dm-sans-logo-600.woff2
```
