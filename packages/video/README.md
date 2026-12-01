# @selection-command/video

[Remotion](https://www.remotion.dev/) で Selection Command のプロモーション動画をコードから作るパッケージ。
Chrome Web Store の紹介動画、Product Hunt への投稿、LP 冒頭の動画などに使う素材を作る。

画面録画ではなく、ブラウザ・拡張機能のメニュー・検索結果などの UI をすべて React で再現して描画する。
そのため、文言・サイズ・タイミングの修正や多言語化、解像度違いの書き出しをコードの変更だけで行える。

## コマンド

```bash
yarn dev                          # Remotion Studio を起動（http://localhost:3000）
yarn render:google-search         # 16:9 (1920x1080) を out/google-search.mp4 に書き出し
yarn render <CompositionId> <out> # 任意のコンポジションを書き出し（例: yarn render GoogleSearch-ja out/google-search-ja.mp4）
yarn still <CompositionId> <out.png> --frame=120   # 1フレームを PNG で書き出し（サムネイル等）
yarn build                        # 型チェックのみ（CI の yarn build から呼ばれるため動画は書き出さない）
yarn test                         # ユニットテスト
yarn preview:render               # specs/*.md（言語ごと）と全コンポジションを out/preview/ に書き出し（動画・サムネイル・manifest.json）
yarn recordings:upload <file>...  # 録画を GitHub Release（video-recordings）に置く（CI のプレビュー用）
yarn recordings:download          # specs/*.md が使う録画を Release から public/recordings/ に取得
yarn preview:gallery <dir>        # プレビュー一覧ページ（index.html）を生成
```

ルートからは `yarn dev:video` で Studio を起動できる。
録画を指示書（EditSpec）で編集するときのコマンド（`--spec` / `--locale`、`spec:build` など）は [docs/edit-spec.md](docs/edit-spec.md) の 2.2 を参照。
初回の書き出し時は Remotion が Chrome Headless Shell を自動でダウンロードする。

## プレビュー（GitHub Pages）

`packages/video` を変更したブランチを push すると、CI が `specs/*.md` の動画（言語ごと）と全コンポジションを書き出し、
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
- **指示書（EditSpec）の動画:** `specs/*.md` を英語と訳文のある言語（`-ja` / `-zh`）で書き出し、一覧の先頭に並べる。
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
       ├─ 指示書の動画と全コンポジションを書き出し（yarn preview:render）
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

`src/config.ts` で定義。YouTube の標準に合わせて 16:9 の 1080p で書き出す。シーンはコンポジションのサイズに合わせてレイアウトする。

| 名前        | サイズ    | 用途                                      |
| ----------- | --------- | ----------------------------------------- |
| `landscape` | 1920x1080 | Chrome Web Store（YouTube）、Product Hunt |

録画を編集する `Edit` は、指示書の `output` で 16:9（`youtube`）と 4:3（`lp`）を選べる（[docs/edit-spec.md](docs/edit-spec.md) 5.2）。

## 多言語版

章タイトル・キャプション・エンドカードの文言は英語（`en`）・日本語（`ja`）・中国語簡体字（`zh`）で用意し、
言語ごとにコンポジションを登録している。モックの Web ページ（記事・検索結果）はどの言語でも英語のまま。

| コンポジション ID | 言語             |
| ----------------- | ---------------- |
| `GoogleSearch`    | 英語             |
| `GoogleSearch-ja` | 日本語           |
| `GoogleSearch-zh` | 中国語（簡体字） |

- **EditSpec:** 録画を編集する `Edit` も、指示書に訳文を書き `--locale=ja` などで書き出せる（[docs/edit-spec.md](docs/edit-spec.md) の 3.8 / 5.3）
- **フォント:** ラテン文字は Inter、日本語は Noto Sans JP、中国語は Noto Sans SC で描画する
- **文字サイズ:** 章タイトル・エンドカードの文言が画面の幅に収まらない場合は、収まるまで文字を小さくする
- **字間:** 英語の見出しは字間を詰める。日本語・中国語は文字が詰まりすぎるため詰めない

## ディレクトリ構成

```
src/
  lib/                # タイムライン・座標計算・トランジションなど、シーンをまたいで使う処理
  components/         # 動画をまたいで使う部品（カメラ、カーソル、ブラウザの枠、拡張機能のメニュー、架空の Web ページなど）
  i18n/               # 多言語化（言語の一覧、フォントの読み込み）
  edit-spec/          # EditSpec（録画の編集指示）の定義と処理
  preview/            # プレビュー一覧ページの生成
  scenes/             # コンポジション。1 つの動画につき 1 ディレクトリ
    edit/             # EditSpec で録画を編集するコンポジション "Edit"
    google-search/    # サンプル: 選択テキストを Google 検索する
public/
  recordings/         # Edit で使う録画（git には入れない。録画の置き場所を参照）
schema/               # EditSpec の JSON Schema（生成物）
specs/                # EditSpec の指示書（Markdown）
scripts/              # CLI のラッパー、変換、プレビューの書き出しなどのスクリプト
docs/                 # EditSpec の仕様と記述例
```

## 拡張機能の UI を再現するときの注意

- メニューのサイズ・色は `packages/extension/src/components/menu/Menu.module.css` と
  `packages/extension/src/components/Popup.module.css` の既定値に合わせている。拡張機能側の見た目を変えたらこちらも合わせる
- extension のコンポーネントを直接 import しないのは、Chrome API やコンテキストへの依存が多く、
  動画用に任意の状態（ホバー中、ツールチップ表示中など）をフレーム単位で作れないため
- 実在サービスの画面（Google 検索など）は雰囲気を伝える程度の簡略版にとどめ、検索結果の内容は架空のものにする

## ライセンス

Remotion は独自ライセンス。個人や従業員 3 名以下の営利団体は無料で利用できるが、
それを超える組織では Company License が必要。詳細は https://www.remotion.dev/license を参照。
