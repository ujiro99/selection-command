# @selection-command/video

[Remotion](https://www.remotion.dev/) で Selection Command のプロモーション動画をコードから作るパッケージ。
Chrome Web Store の紹介動画、Product Hunt への投稿、LP 冒頭の動画などに使う素材を作る。

拡張機能の画面録画に、Markdown で書いた編集指示（EditSpec）で章タイトル・トランジション・ズームやパン・キャプションを付けて書き出す。
文言・タイミング・カメラの修正や多言語化、縦横比違いの書き出しを、指示書の変更だけで行える（[docs/edit-spec.md](docs/edit-spec.md)）。

## コマンド

```bash
yarn export specs/<name>.md       # 指示書から作るものを out/export/ に一括で書き出し（キャプション付き動画・YouTube 版・字幕・タイトル・説明文）
yarn export specs/<name>.md --texts-only   # 字幕・タイトル・説明文だけ書き出し（速い）
yarn export                       # specs/*.md すべてを書き出し（CI のプレビュー。--out で出力先を変える）
yarn dev                          # Remotion Studio を起動（http://localhost:3000）
yarn render Edit <out> --spec=specs/<name>.md      # 指示書の動画を 1 本だけ書き出し
yarn still Edit <out.png> --spec=specs/<name>.md --frame=120   # 1フレームを PNG で書き出し（サムネイル等）
yarn build                        # 型チェックのみ（CI の yarn build から呼ばれるため動画は書き出さない）
yarn test                         # ユニットテスト
yarn recordings:upload <file>...  # 録画を GitHub Release（video-recordings）に置く（CI のプレビュー用）
yarn recordings:download          # specs/*.md が使う録画を Release から public/recordings/ に取得
yarn preview:gallery <dir>        # プレビュー一覧ページ（index.html）を生成
```

ルートからは `yarn dev:video` で Studio を起動できる。
録画を指示書（EditSpec）で編集するときのコマンド（`--spec` / `--locale`、`spec:build` など）は [docs/edit-spec.md](docs/edit-spec.md) の 2.2 を参照。
初回の書き出し時は Remotion が Chrome Headless Shell を自動でダウンロードする。

## プレビュー（GitHub Pages）

`packages/video` を変更したブランチを push すると、CI が `specs/*.md` の動画（言語ごと）を書き出し、
GitHub Pages の一覧ページに載せる。Claude Code にリモートで指示を出し、結果をブラウザで確認する用途を想定している。

- **URL:** https://ujiro99.github.io/selection-command/videos/
- **反映までの時間:** push から数分（書き出し → Pages のデプロイ）。Actions の
  「Video preview」の Summary にも URL が出る
- **一覧の内容:** ブランチごとに、最新の書き出しと過去 2 回分（計 3 回分）の動画・サムネイル・
  コミット・CI の実行へのリンク。新しく書き出したブランチが上に来る
- **保持:** 一覧に載るのは最大 3 ブランチまで。4 つ目のブランチを書き出すと、最後に書き出してから最も時間が経ったブランチを消す
  （GitHub Pages の公開サイズの上限 1GB を超えないため）。ブランチを削除した場合も、次に書き出しが走ったときに一覧から消える
- **手動実行:** Actions の「Video preview」から、ブランチを選んで実行できる
- **前提:** 公開には main の `pages.yml` に「Add video previews」の手順が入っている必要がある。それより前に書き出しても `/videos/` は表示されない
- **指示書（EditSpec）の動画:** `yarn export` で `specs/*.md` を英語と訳文のある言語（`-ja` / `-zh`）で書き出す。
  `## YouTube` のある指示書は YouTube 版（`-youtube`）も書き出し、その字幕とタイトル・説明文を一覧ページで確認できる。
  録画は git に入れないため、GitHub Release `video-recordings` に置いたものを CI が取得する（下記）。録画が Release に無い指示書は飛ばす
- **同時実行:** 別ブランチの書き出しは並行して動く。同じブランチに続けて push すると、古い書き出しは中断され新しいコミットだけが残る

### 録画の置き場所

指示書の録画（`public/recordings/*.mov` など）は、GitHub Release `video-recordings` に置く。

```bash
yarn recordings:upload public/recordings/01-search.mov public/recordings/02-ai.mov
```

- 指示書では `recordings/<ファイル名>` で参照する（Release にはディレクトリが無いため、`recordings/` 直下のファイルのみ）
- 同じ名前のファイルは上書きされる。録画だけを差し替えた場合は push では書き出しが走らないので、Actions の「Video preview」を手動で実行する
- Release はプレリリース扱いで「Latest」にならない。タグが `v*` ではないため、拡張機能のリリース（`release.yml`）は動かない
- **リポジトリが公開なので、録画も公開される。** 個人情報やログイン中のアカウント名などが映っていないか確認してから置く
- 手元で `yarn recordings:download` を実行すると、指示書が使う録画のうち手元に無い（またはサイズが違う）ものを取得する

### 仕組み

```
push（packages/video/** を変更）
  └─ video-preview.yml
       ├─ 指示書の録画を Release から取得（yarn recordings:download）
       ├─ 指示書の動画を書き出し（yarn export）
       ├─ video-previews ブランチの <ブランチ名>/<コミット>/ に保存し、一覧ページを再生成
       └─ pages.yml を main で実行
            └─ Next.js のビルド結果に video-previews ブランチの中身を /videos/ として加えてデプロイ
```

- `video-previews` ブランチは書き出しの保存専用。毎回 1 コミットに作り直して force push するため、
  動画ファイルの履歴は溜まらない。手で編集しない
- Pages は `ai-services.json` や e2e テストページも配信している本番環境のため、作業ブランチから直接デプロイせず、
  常に main の内容に動画を加えてデプロイする
- 一覧ページは公開される（noindex は指定済み）。公開してよい内容だけをコミットする

## 出力サイズ

指示書の `output` で 16:9（`youtube`、1920x1080）と 4:3（`lp`、1440x1080）を選べる（[docs/edit-spec.md](docs/edit-spec.md) 5.2）。

## 多言語版

章タイトル・キャプション・エンドカードの文言は英語（`en`）・日本語（`ja`）・中国語簡体字（`zh`）で用意できる。
指示書に訳文を書き、`--locale=ja` などで書き出す（[docs/edit-spec.md](docs/edit-spec.md) の 3.8 / 5.3）。録画の中の文字は録画のまま。

- **フォント:** ラテン文字はブランドの書体 DM Sans、日本語は Noto Sans JP、中国語は Noto Sans SC で描画する
- **ブランド:** エンドカードのロゴ（`src/components/Logo.tsx`）と配色（`src/theme.ts`）は、`packages/shared/src/branding/` の
  マーク・ブランドカラーから作る。pages の branding ページ（`/branding`）で調整した値がそのまま反映される
- **文字サイズ:** 章タイトル・エンドカードの文言が画面の幅に収まらない場合は、収まるまで文字を小さくする
- **字間:** 英語の見出しは字間を詰める。日本語・中国語は文字が詰まりすぎるため詰めない

## YouTube 版

YouTube には英語の動画を 1 本だけ載せ、ほかの言語はタイトル・説明文・字幕で届ける（[docs/edit-spec.md](docs/edit-spec.md) の 3.9 / 5.4）。
指示書に `## YouTube` を書くと、`yarn export` がキャプション付きの動画と一緒に次を書き出す。

- **動画（`<name>-youtube.mp4`）:** 英語・キャプションなし。サイズは先頭の `youtubeOutput`（`specs/introduction-2026.md` は 16:9）
- **字幕（`<name>-youtube.<言語>.srt`）:** キャプションを言語ごとの字幕にする。英語以外の字幕には、章タイトルとタグラインの訳も入る
- **タイトル・説明文（`<name>-youtube.<言語>.title.txt` / `.description.txt`）:** `## YouTube` に言語ごとに書く。説明文の `{{chapters}}` はチャプター一覧に置き換わる

## ディレクトリ構成

```
src/
  lib/                # 時間の計算・トランジション・文字サイズの調整など、シーンをまたいで使う処理
  components/         # 動画をまたいで使う部品（章タイトル、エンドカード、キャプション）
  i18n/               # 多言語化（言語の一覧、フォントの読み込み）
  edit-spec/          # EditSpec（録画の編集指示）の定義と処理
  preview/            # プレビュー一覧ページの生成
  youtube/            # YouTube に登録するタイトル・説明文・字幕の生成
  scenes/             # コンポジション。1 つの動画につき 1 ディレクトリ
    edit/             # EditSpec で録画を編集するコンポジション "Edit"
public/
  recordings/         # Edit で使う録画（git には入れない。録画の置き場所を参照）
schema/               # EditSpec の JSON Schema（生成物）
specs/                # EditSpec の指示書（Markdown）
scripts/              # CLI のラッパー、変換、プレビューの書き出しなどのスクリプト
docs/                 # EditSpec の仕様
```

## ライセンス

Remotion は独自ライセンス。個人や従業員 3 名以下の営利団体は無料で利用できるが、
それを超える組織では Company License が必要。詳細は https://www.remotion.dev/license を参照。
