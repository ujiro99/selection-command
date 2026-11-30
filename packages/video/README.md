# @selection-command/video

[Remotion](https://www.remotion.dev/) で Selection Command のプロモーション動画をコードから作るパッケージ。
Chrome Web Store の紹介動画、Product Hunt への投稿、LP 冒頭の動画などに使う素材を作る。

画面録画ではなく、ブラウザ・拡張機能のメニュー・検索結果などの UI をすべて React で再現して描画する。
そのため、文言・サイズ・タイミングの修正や多言語化、解像度違いの書き出しをコードの変更だけで行える。

## コマンド

```bash
yarn dev                          # Remotion Studio を起動（http://localhost:3000）
yarn dev --spec=<file.md>         # EditSpec を props にして起動（Markdown を保存するたびに反映）
yarn render:google-search         # 16:9 (1920x1080) を out/google-search.mp4 に書き出し
yarn render <CompositionId> <out> # 任意のコンポジションを書き出し（例: yarn render GoogleSearch-ja out/google-search-ja.mp4）
yarn render Edit <out> --spec=<file.md>          # EditSpec の Markdown を JSON に変換して書き出し
yarn still <CompositionId> <out.png> --frame=120   # 1フレームを PNG で書き出し（サムネイル等）
yarn build                        # 型チェックのみ（CI の yarn build から呼ばれるため動画は書き出さない）
yarn test                         # ユニットテスト
yarn schema:build                 # EditSpec の JSON Schema を zod の定義から生成
yarn sample:recording             # Edit の動作確認用の録画を public/recordings/sample.mp4 に作る
yarn spec:build <file.md>         # EditSpec の Markdown を JSON に変換（specs/a.md -> specs/a.json）
yarn preview:render               # specs/*.md（言語ごと）と全コンポジションを out/preview/ に書き出し（動画・サムネイル・manifest.json）
yarn recordings:upload <file>...  # 録画を GitHub Release（video-recordings）に置く（CI のプレビュー用）
yarn recordings:download          # specs/*.md が使う録画を Release から public/recordings/ に取得
yarn preview:gallery <dir>        # プレビュー一覧ページ（index.html）を生成
```

ルートからは `yarn dev:video` で Studio を起動できる。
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

- **文言の修正:** 各シーンの `content.ts` の `copy`（`Record<Locale, ...>` なので、訳が欠けると型エラーになる）
- **EditSpec:** 録画を編集する `Edit` も、指示書に訳文を書き `--locale=ja` などで書き出せる（[docs/edit-spec.md](docs/edit-spec.md) の 3.8 / 5.3）
- **言語の追加:** `src/i18n/locales.ts` の `LOCALES` に追加し、CJK の場合は `CJK_FONT` と `src/i18n/fonts.ts` の `LOADERS` にフォントを追加する。
  コンポジションは `Root.tsx` で全言語分が自動で登録される
- **フォント:** ラテン文字は Inter、CJK は Noto Sans JP / Noto Sans SC で描画する。CJK フォントは Google Fonts 上で
  100 個以上のチャンクに分かれているため、`loadLocaleFonts()` で文言に含まれる文字のチャンクだけを読み込む
- **文字サイズ:** 章タイトル・エンドカードは `useFitFontSize()` で幅に収まるよう縮めるが、CJK の文言は言語のフォントで計測する
- **字間:** 英語の見出しは字間を詰めているが、CJK では文字が詰まりすぎるため詰めない（`useLocaleStyle().tracking`）

## ディレクトリ構成

```
src/
  index.ts            # エントリ（registerRoot）
  Root.tsx            # コンポジションの登録
  config.ts           # FPS・出力サイズ
  theme.ts            # フォント・色・影などのデザイントークン
  lib/
    timeline.ts       # sec() / progress() / track() / trackPoint() / timeline()
    geometry.ts       # Rect とカメラ用の計算（unionRect, zoomToFit など）
    measure.tsx       # <MeasureRoot> と useAnchor()（要素の位置を計測）
    transitions.tsx   # fadeThrough()（白を経由するフェード）
  components/         # 動画をまたいで使う部品
    Camera.tsx        # ズーム・パン
    Cursor.tsx        # マウスカーソル（矢印/I ビーム、クリック表現）
    BrowserWindow.tsx # Chrome のウィンドウ枠
    PopupWindow.tsx   # 拡張機能が開くポップアップウィンドウ
    SelectionMenu.tsx # 拡張機能のメニュー（実装のサイズ・色を再現）
    Selectable.tsx    # 選択範囲が伸びていくテキスト
    Tooltip.tsx / Caption.tsx / ChapterTitle.tsx / EndCard.tsx / Desktop.tsx
    icons.tsx         # Google などのアイコン（ネットワークに依存しないようインライン SVG）
    mock/             # 架空の Web ページ（記事ページ、Google 検索結果）
  i18n/
    locale.tsx        # 言語の一覧、LocaleProvider / useLocaleStyle()（言語ごとのフォント・字間）
    fonts.ts          # CJK フォントの読み込み（使う文字のチャンクだけ）
    unicodeRange.ts   # unicode-range の解析とチャンクの選択
  edit-spec/          # EditSpec の zod 定義・プリセット・Markdown 変換・フレーム／カメラ／早送りの計算
  preview/            # プレビュー一覧ページ（manifest の型、HTML の生成）
  scenes/
    edit/             # EditSpec を props に取り、録画を編集するコンポジション "Edit"
    google-search/    # サンプル: 選択テキストを Google 検索する
      content.ts      # 文言（言語別）・検索結果データ（ここだけ直せば文言変更できる）
      GoogleSearchDemo.tsx   # 操作シーン本体
      GoogleSearchVideo.tsx  # 章タイトル → 操作 → エンドカードの構成
schema/
  edit-spec.schema.json   # EditSpec の JSON Schema（yarn schema:build で生成）
specs/
  sample.md               # EditSpec の指示書の例（sample:recording の録画を編集する）
scripts/
  build-schema.ts         # JSON Schema の生成スクリプト
  build-spec.ts           # EditSpec の Markdown を JSON に変換（yarn spec:build）
  spec-file.ts            # Markdown → JSON の変換処理（build-spec.ts と remotion.ts で共用）
  remotion.ts             # Remotion CLI のラッパー。--spec を受け取る（yarn dev / render / still）
  render-previews.ts      # プレビュー用に全コンポジションを書き出す
  build-gallery.ts        # プレビュー一覧ページの生成と古い書き出しの削除
docs/
  edit-spec.md            # EditSpec の仕様と使い方
  examples/               # EditSpec の記述例
```

## 動画の作り方

### 1. タイムラインを決める

`timeline()` に「名前とフレーム数」を順に並べると、各区間の `start` / `end` が得られる。
名前が `_` で始まる区間は「間」として扱われ、結果には含まれない。

```ts
const t = timeline([
  ["moveToText", sec(0.8, FPS)],
  ["_press", sec(0.15, FPS)],
  ["drag", sec(0.9, FPS)],
])
const selectProgress = progress(frame, t.drag.start, t.drag.duration)
```

区間の長さを変えると後続の区間がすべてずれるので、タイミング調整は 1 箇所の修正で済む。

### 2. 座標はハードコードせず計測する

カーソルの移動先やカメラの注視点は、DOM の位置を `useAnchor()` で計測して決める。
文言やフォント、出力サイズが変わっても動きが追従する。

```tsx
;<MeasureRoot>
  <Scene />
</MeasureRoot>

// Scene 内
const [ref, rect] = useAnchor<HTMLSpanElement>()
const target = pointIn(rect, 0, 0.5) // 左端・縦中央
```

- 計測はレイアウト座標（`offsetLeft` 系）で行うため、`Camera` のズームや出現アニメーションの `transform` の影響を受けない
- 出現前の要素もアンマウントせず `opacity: 0` で置いておく（位置を先に知るため）

### 3. カメラとカーソルをキーフレームで動かす

```ts
const zoom = track(frame, [
  { frame: 0, value: 2.1 },
  { frame: t.load.end, value: 1.4 },
])
const cursor = trackPoint(frame, [
  { frame: t.moveToText.start, value: start },
  { frame: t.moveToText.end, value: target },
])
```

### 4. コンポジションを登録する

`src/scenes/<name>/` にシーンを作り、`Root.tsx` に `landscape` のサイズで登録する。

## 拡張機能の UI を再現するときの注意

- メニューのサイズ・色は `packages/extension/src/components/menu/Menu.module.css` と
  `packages/extension/src/components/Popup.module.css` の既定値に合わせている。拡張機能側の見た目を変えたらこちらも合わせる
- extension のコンポーネントを直接 import しないのは、Chrome API やコンテキストへの依存が多く、
  動画用に任意の状態（ホバー中、ツールチップ表示中など）をフレーム単位で作れないため
- 実在サービスの画面（Google 検索など）は雰囲気を伝える程度の簡略版にとどめ、検索結果の内容は架空のものにする

## ライセンス

Remotion は独自ライセンス。個人や従業員 3 名以下の営利団体は無料で利用できるが、
それを超える組織では Company License が必要。詳細は https://www.remotion.dev/license を参照。
