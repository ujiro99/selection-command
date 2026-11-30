# EditSpec（編集指示フォーマット）

画面録画などの素材に、章タイトル・トランジション・ズームやパン・クリックの強調といった編集を指示するためのフォーマット。
紹介動画「Selection Command - Introduction 2026」（https://youtu.be/YiaoifXxwlc ）と同じ編集を、別の素材に施すことを目的とする。

> **ステータス:** 実装済み。コンポジション `Edit` が JSON を描画し、`yarn spec:build` が Markdown を JSON に変換する。ただし次は描画しない。
>
> - `clip.clicks`（クリックの強調）: スコープ外。macOS の画面収録の「マウスのクリックを表示」を使う。受け付けるが、警告を出して無視する
> - `scene`: 未実装。エラーになる

---

## 1. 概要

### 1.1 2つの形式

| 形式     | 役割                                                                 |
| -------- | -------------------------------------------------------------------- |
| JSON     | 正式な仕様。動画の書き出しに使う                                     |
| Markdown | 人や AI が書く指示書。決まった書き方に沿っていれば JSON に変換できる |

Markdown で書き始めて JSON に変換するのが基本の流れ。JSON を直接書いてもよい。

### 1.2 共通の約束事

- **時間の単位は秒。** 録画（`clip`）の中の時刻は、出力上の時刻ではなく**録画自体の秒数**で書く。トリミングや早送りを変えても、「この操作の瞬間に寄る」という指示がずれない
- **位置は録画に対する 0〜1 の割合**で書く（左上が `0, 0`、右下が `1, 1`）。録画の解像度に左右されない
- **カメラは「ショット」の並び**で書く。各ショットは「この時刻からこの範囲を映す」を表し、前のショットから指定の速さで移る
- **既定値はプリセット**から取る。個々の指示ではプリセットとの違いだけを書けばよい
- 録画と、コードで作ったシーン（例: `google-search-demo`）を同じタイムラインに並べられる

---

## 2. 使い方

### 2.1 流れ

1. 録画を `packages/video/public/recordings/` に置く
2. 指示を Markdown で書く（`packages/video/specs/<name>.md`）
3. `yarn dev --spec=specs/<name>.md` で Studio を開き、Markdown を直しながらプレビューする
4. `yarn render Edit out/<name>.mp4 --spec=specs/<name>.md` で動画を書き出す

`--spec` に Markdown を渡すと、JSON への変換（`yarn spec:build` と同じ）を自動で行う。

### 2.2 コマンド

`packages/video` で実行する。

```bash
# Studio でプレビュー（コンポジション "Edit" を選ぶ）。Markdown を保存するたびに反映される
yarn dev --spec=specs/<name>.md

# 書き出し（静止画は yarn still Edit out/<name>.png --spec=... --frame=120）
yarn render Edit out/<name>.mp4 --spec=specs/<name>.md

# 日本語版・中国語版の書き出し（5.3 の訳文を使う。yarn dev / yarn still でも使える）
yarn render Edit out/<name>-ja.mp4 --spec=specs/<name>.md --locale=ja

# Markdown → JSON だけ行う（specs/<name>.json を書き出す。書式の誤りは行番号付きで表示）
yarn spec:build specs/<name>.md

# 動作確認用の録画を public/recordings/sample.mp4 に作る（GoogleSearch を書き出す）
yarn sample:recording

# zod の定義を変えたら JSON Schema を作り直す（実装済み）
yarn schema:build
```

### 2.3 `--spec`

`yarn dev` / `yarn render` / `yarn still` は `--spec=<file>` を受け取る（`scripts/remotion.ts`）。

- Markdown（`.md`）は、隣に JSON（`specs/a.md` → `specs/a.json`）を書き出してから、`--props` として Remotion に渡す。書式の誤りがあると、行番号付きで表示して終了する
- JSON（`.json`）は、そのまま `--props` として渡す
- `yarn dev` では Markdown を監視し、保存するたびに JSON を作り直す。Studio は JSON の変更を読み込み直し、プレビューに反映する。誤りがある間は、表示して直前の JSON のままにする
- `--props` と同時には使えない
- `--locale=<ja|zh>` を付けると、JSON の `locale` をその言語にして `specs/a.<locale>.json` に書き出す（Markdown のみ）。英語版の `specs/a.json` とは別のファイルになる
- Studio の props はすべてのコンポジションに渡る。`GoogleSearch` などは EditSpec の値を使わないので影響しない

### 2.4 Studio での編集

コンポジション `Edit` の props がそのまま EditSpec になっている。

- Props パネル（右上のアイコンか Cmd/Ctrl+J）で、フォームか JSON 表示で編集すると、すぐにプレビューに反映される。不正な値は赤枠で示され、反映されない
- 💾 ボタンで、`src/Root.tsx` の `defaultProps` に書き戻せる。そのため `defaultProps` はインラインのオブジェクトのままにしておく
- Render ボタンから、編集中の props で書き出せる
- 編集した内容を JSON ファイルや Markdown に保存する機能は Studio に無い。指示書を直すときは、Props パネルではなく Markdown を編集する（`--spec` で起動していれば、保存するとすぐに反映される）
- 録画（`public/recordings/`）は大きいので git には入れない。CI のプレビューで書き出すには GitHub Release に置く（`yarn recordings:upload`、[README](../README.md) の「録画の置き場所」）。`specs/*.md` は push のたびに英語と訳文のある言語で書き出され、プレビューの一覧に載る
- 例: `yarn sample:recording` のあと Studio で `Edit` を開くと、[`specs/sample.md`](../specs/sample.md) と同じ内容（カメラ・早送りを含む）がプレビューされる

### 2.5 録画のガイドライン

仕上がりは録画の質で決まるため、次を守る。

- 出力と同じ縦横比で、出力の 2 倍の解像度（`youtube` なら 3840x2160、`lp` なら 2880x2160）で録る。2 倍に寄っても文字がにじまない。縦横比が出力と違うと、`full` など引いたショットで左右（または上下）に背景色の帯が出る
- ブラウザのウィンドウサイズ・ページのズーム率・ブックマークバーの表示を、全章で揃える
- 1 章につき録画 1 本とし、操作の前後に約 1 秒の余白を入れる。`clip` にはトランジションの時間も含まれる（3.7）ため、前後の約 0.5 秒はトランジションに隠れる（`holdEnd` を付けた場合の末尾を除く）
- クリックの強調は、macOS の画面収録の「マウスのクリックを表示」で録画に入れる
- Studio のプレビューはブラウザで再生するため、ブラウザが再生できない形式（Linux の Chrome での HEVC など）はプレビューできない。書き出しは ffmpeg を使うので影響しない
- マウスはゆっくり、まっすぐ動かす（カーソルの動きは後から直せない）

---

## 3. JSON 形式

### 3.1 定義ファイル

JSON の定義は次のファイルにある。各項目の説明もファイル内に書いてある。

| ファイル                                                          | 内容                                                               |
| ----------------------------------------------------------------- | ------------------------------------------------------------------ |
| [`schema/edit-spec.schema.json`](../schema/edit-spec.schema.json) | JSON Schema（draft 2020-12）。エディタでの補完・検証に使う         |
| [`src/edit-spec/schema.ts`](../src/edit-spec/schema.ts)           | zod の定義。TypeScript から使う型（`EditSpec` など）もここから取る |
| [`src/edit-spec/presets.ts`](../src/edit-spec/presets.ts)         | プリセットの値                                                     |

zod の定義が正で、JSON Schema はそこから生成する。両者の検証結果は、次の点を除いて同じ。

- `clip` の `in < out`、`speed` の `from < to` は zod でだけ検証する（JSON Schema では表せないため）

JSON ファイルの先頭に `$schema` を書くと、VS Code などで補完と検証が効く。

```jsonc
{
  "$schema": "../schema/edit-spec.schema.json",
  "version": 1,
  // ...
}
```

### 3.2 構造

```
EditSpec
├─ version: 1
├─ preset?: "lp-intro"
├─ locale?: "en" | "ja" | "zh"（表示する言語。省略時は "en"）
├─ output: { width, height, fps, background? }
├─ defaults?: プリセットの値の上書き（プリセットと同じ形で、すべて省略可）
└─ timeline: 次の項目の配列（1つ以上）
   ├─ titleCard { index?, title, subtitle?, translations?, duration?, enter? }
   ├─ clip      { src, in, out, speed?, camera?, clicks?, captions?, holdEnd?, enter? }
   │              captions[]: { from, to, text, translations? }
   ├─ scene     { id, props?, duration?, enter? }
   └─ endCard   { tagline?, translations?, duration?, enter? }
```

`translations` は英語以外の言語の文言（3.8）。

### 3.3 項目の種類

| `type`      | 表示内容                                                                                |
| ----------- | --------------------------------------------------------------------------------------- |
| `titleCard` | 白背景の中央に太字の「`N. Title`」と説明文。動きはフェードのみ                          |
| `clip`      | 録画の `in`〜`out` を再生する。カメラ・早送り・キャプション・クリックの強調を付けられる |
| `scene`     | パッケージに用意されたシーンを再生する                                                  |
| `endCard`   | ロゴとタグライン                                                                        |

### 3.4 トランジション

各項目の `enter` は「直前の項目からどうつながるか」を表す。省略するとプリセットの値になる。先頭の項目は白からフェードインする。

| `type`        | 動き                                                             |
| ------------- | ---------------------------------------------------------------- |
| `cut`         | すぐに切り替わる                                                 |
| `crossfade`   | 前後の項目が `duration` 秒かけて重なりながら入れ替わる           |
| `fadeThrough` | 前の項目が `out` 秒で `color` へ消え、次の項目が `in` 秒で現れる |

### 3.5 カメラ

ショット（`clip.camera[]` の各項目）は、時刻 `t`・映す範囲・前のショットからの移り方（`move`）からなる。映す範囲は `region` / `zoom` + `center` / `full` のいずれか 1 つで指定する。

**ショットの項目**

| 項目     | 型 / 値                            | 説明                                                     |
| -------- | ---------------------------------- | -------------------------------------------------------- |
| `t`      | 秒（0 以上）                       | 移動を始める時刻。録画の秒数                             |
| `region` | `[x, y, w, h]`（各 0〜1）          | 映したい矩形（下の表）                                   |
| `zoom`   | 1 以上の数                         | 倍率（下の表）。`center` と組で使う                      |
| `center` | `[x, y]`（各 0〜1）                | 画面の中央に来る録画上の位置。`zoom` と組で使う          |
| `full`   | `true`                             | 録画全体を映す（`zoom` 1、`center` `[0.5, 0.5]` と同じ） |
| `move`   | `"cut"` または下の表のオブジェクト | 前のショットからの移り方。省略するとプリセットの値       |

**`region` の引数**

| 引数 | 範囲 | 説明                                                     |
| ---- | ---- | -------------------------------------------------------- |
| `x`  | 0〜1 | 矩形の左端。録画の幅に対する割合（0 = 左端、1 = 右端）   |
| `y`  | 0〜1 | 矩形の上端。録画の高さに対する割合（0 = 上端、1 = 下端） |
| `w`  | 0〜1 | 矩形の幅。録画の幅に対する割合                           |
| `h`  | 0〜1 | 矩形の高さ。録画の高さに対する割合                       |

- 矩形の中心が画面の中央に来る。倍率は、矩形全体が画面に収まる最大の倍率になる（小さい矩形ほど寄る）
- 矩形の縦横比が出力と違うときは、はみ出さない方向に自動で広がる。たとえば横長の矩形を 4:3 で映すと、上下が広く映る

**`zoom` + `center` の引数**

| 引数            | 範囲   | 説明                                                                                  |
| --------------- | ------ | ------------------------------------------------------------------------------------- |
| `zoom`          | 1 以上 | 倍率。1 = 録画全体が画面に収まる大きさ、2 = その 2 倍（録画の縦横それぞれ半分が映る） |
| `center` の `x` | 0〜1   | 画面の中央に来る位置の横方向。録画の幅に対する割合                                    |
| `center` の `y` | 0〜1   | 画面の中央に来る位置の縦方向。録画の高さに対する割合                                  |

**`move` の引数**

| 引数       | 値                                            | 説明                                                                          |
| ---------- | --------------------------------------------- | ----------------------------------------------------------------------------- |
| `"cut"`    | -                                             | 移動せず、`t` で即座に切り替える                                              |
| `duration` | 秒（0 以上）                                  | 移動にかける時間。出力上の秒数（早送り中でも移動の速さは変わらない）          |
| `easing`   | `linear` / `easeIn` / `easeOut` / `easeInOut` | 速さの変化。CSS の同名の値と同じ曲線。省略するとプリセットの値                |
| `pause`    | `true` / `false`                              | `true` にすると、移動している間は録画を止める（下の説明）。省略すると `false` |

Markdown では、カメラ列に `region <x>, <y>, <w>, <h>` / `zoom <zoom> @ <x>, <y>` / `full`、動き列に `cut` / `<duration>s [easing] [pause]` と書く（5.2）。

**振る舞い**

- 録画の外側は映らない。範囲が外にはみ出る場合は内側にずらす（端の近くでは、パンが指定より小さくなることがある）
- ショットは `t` から動き始め、`move.duration` 秒かけてその範囲に移る。`move: "cut"` は即座に切り替える。`move` を省略するとプリセットの値になる
- `t` は録画の秒数、`move.duration` は出力上の秒数（早送り中でも移動の速さは変わらない）
- `move.pause: true` にすると、移動している間は録画を `t` の時点のフレームで止める。移動が終わると録画の続きを再生する。`clip` の出力上の長さは `move.duration` 秒だけ伸びる。ポップアップが一瞬で消えるなど、移動中に映したいものが終わってしまう場面で使う
- 前のショットの移動中に次のショットが始まると、その時点の位置から次の範囲へ移る
- 倍率と中心は同じ進み具合で変わる。倍率と中心の両方が違うショットへ移ると、パンとズームが同時に起きる
- 倍率は一定の比率で変わる（2 倍 → 4 倍の中間は約 2.83 倍）
- 最初のショットより前は録画全体（`full`）を映す

### 3.6 キャプション

- `clip.captions` の各項目は、`from`〜`to` の間、画面下部の中央に `text` を表示する。前後 10 フレームでフェードする
- カメラで寄ったりパンしたりしても、キャプションは動かず、大きさも変わらない
- `to` を `out` 以降にすると、`holdEnd` を含む `clip` の最後まで表示する
- 見た目は `GoogleSearch` のキャプションと同じ（[`src/components/Caption.tsx`](../src/components/Caption.tsx)）

### 3.7 時間

- `camera` / `clicks` / `captions` / `speed` の時刻は、すべて録画の秒数で書く（早送りしている区間の中でも同じ）
- `clip` の出力上の長さ = `out - in` − 早送りで縮んだ分 ＋ `move.pause` の移動時間 ＋ `holdEnd`（＋ 次の項目へのトランジション、`holdEnd` がある場合）
- 前後のトランジションは `clip` の録画部分に重なる。ただし `holdEnd` はカードの `duration` と同じく、トランジションを含まない静止時間とする。`holdEnd` がある場合は、最後のフレームを次の項目へのトランジションの分だけ長く止め、トランジションはその延長部分に重ねる。`holdEnd` の間は最後のフレームがそのまま見えている
- `titleCard` / `endCard` の `duration` はトランジションを含まない静止時間

### 3.8 多言語

章タイトル・キャプション・タグラインは英語で書き、日本語（`ja`）・中国語簡体字（`zh`）の訳を `translations` に書く。
`locale` で表示する言語を選ぶ。録画・タイミング・カメラは全言語で共通。

```jsonc
{ "type": "titleCard", "index": 1, "title": "Search", "subtitle": "Search selected text.",
  "translations": { "ja": { "title": "検索", "subtitle": "選択したテキストを検索。" } } }
{ "from": 1.0, "to": 3.0, "text": "Select any text", "translations": { "ja": "テキストを選択", "zh": "选中任意文本" } }
{ "type": "endCard", "tagline": "Launch any action in a flash!", "translations": { "ja": { "tagline": "…" } } }
```

- `locale` の訳が無い項目は英語のまま表示し、警告を出す（`yarn render` のログと Studio のコンソール）
- 日本語・中国語は Noto Sans JP / Noto Sans SC で描画する。使っている文字を含む部分だけを読み込む
- 録画の中の文字（拡張機能や Web ページの UI）は録画のまま。言語ごとに録画し直す場合は、`clip` の `src` を変えた別の指示書にする

---

## 4. プリセット `lp-intro`

参考動画の編集を再現するプリセット。値は参考動画のフレームから読み取ったもの。

### 4.1 振る舞い

- **章タイトル:** 約 0.2 秒で現れ、約 1.1 秒静止する
- **章タイトル → 録画:** 約 0.4 秒のクロスフェード
- **録画 → 次の章タイトル:** 約 0.4 秒で白に消え、約 0.2 秒でカードが現れる
- **録画 → エンドカード:** 白に消えたあと、ロゴが約 0.8 秒かけてゆっくり現れる
- **カメラの移動:** 0.45 秒、ease-out（動き始めが速く、終わりがゆっくり）
- **クリックの強調:** 押した位置に半透明グレーのリングを 0.3 秒表示する（`Edit` では描画しない。録画側で入れる）

### 4.2 カメラの使い方の目安

参考動画のカメラは「静止 → 素早く移る → 静止」を繰り返す。ショットは次の 4 種類を組み合わせて書くと同じ見え方になる。

| 場面                   | ショットの書き方                                                    |
| ---------------------- | ------------------------------------------------------------------- |
| 録画の開始             | 操作する箇所を画面の上寄りに約 2 倍で映す（`move: "cut"`）          |
| メニューが出たとき     | 約 1.1 倍だけ寄る（`move` 0.3 秒、`easeOut`）                       |
| 結果が出る直前         | 結果とその元が収まる範囲まで引く（約 1.25 倍、プリセットの移動）    |
| 結果が離れた位置に出る | 倍率を保ったまま結果の方へパンする（`move` 約 0.8 秒、`easeInOut`） |

### 4.3 値

正確な値は [`src/edit-spec/presets.ts`](../src/edit-spec/presets.ts) を参照。`click.radius` は出力上のピクセル数。

---

## 5. Markdown 形式

見出し・箇条書き・表を決まった書き方で並べる。決まった書き方以外の文章はメモとして扱い、JSON には含めない（AI に意図を伝えるために使える）。

### 5.1 例

```markdown
---
preset: lp-intro
output: youtube
---

# 動画のタイトル

## 1. Search

Search the selected text using
Google or other search engines.

- clip: recordings/search.mov 0:02.0–0:10.5
- speed: 0:06.0–0:08.0 x2
- hold: 1.0

| t      | カメラ                | 動き         | メモ             |
| ------ | --------------------- | ------------ | ---------------- |
| 0:02.0 | zoom 2.0 @ 0.25, 0.18 | cut          | テキストを選択   |
| 0:04.6 | zoom 2.2 @ 0.28, 0.14 | 0.3s easeOut | メニュー表示     |
| 0:05.6 | region 0, 0, 1, 0.75  |              | ポップアップ表示 |

- click: 0:02.5 @ 0.30, 0.20
- click: 0:05.0 @ 0.27, 0.13

## scene: google-search-demo

## End

Launch any action in a flash!⚡
```

### 5.2 書き方

| 要素                   | 書式                                                     | JSON での対応           |
| ---------------------- | -------------------------------------------------------- | ----------------------- |
| 出力設定               | 先頭の `---` で囲んだ部分の `preset` / `output`          | `preset`, `output`      |
| 章タイトル             | `## N. Title` ＋ 直後の段落（説明文）                    | `titleCard`             |
| 録画                   | `- clip: <path> <in>–<out>`                              | `clip.src`, `in`, `out` |
| 早送り                 | `- speed: <from>–<to> x<rate>`                           | `clip.speed[]`          |
| 最後のフレームで静止   | `- hold: <秒>`                                           | `clip.holdEnd`          |
| カメラ                 | 表の `t` / `カメラ` / `動き` 列（`メモ` 列は無視）       | `clip.camera[]`         |
| クリックの強調         | `- click: <t> @ <x>, <y>`                                | `clip.clicks[]`         |
| キャプション           | `- caption: <from>–<to> <text>`                          | `clip.captions[]`       |
| コードで作ったシーン   | `## scene: <id>`                                         | `scene`                 |
| エンドカード           | `## End` ＋ 直後の段落（タグライン）                     | `endCard`               |
| トランジションの上書き | `- enter: crossfade 0.6` / `fadeThrough 0.4 0.2` / `cut` | `enter`                 |
| 訳文                   | `- ja: ...` / `- zh: ...`（5.3）                         | `translations`          |

- `# ` の見出しと、上の表にない文章はメモとして扱う
- `- speed:` / `- hold:` / `- click:` / `- caption:` とカメラの表は、同じ `##` の中で直前の `- clip:` に属する。`- clip:` より前に書くとエラー
- `- enter:` は、`- clip:` より前なら見出しの項目（章タイトルなど）、後ならその `clip` に属する
- 1 つの `##` に `- clip:` を複数書くと、その順に並ぶ
- `## N. Title` の番号は省略できる（`## Title`）
- `- enter: fadeThrough <out> <in> <color>` で色も指定できる
- `- caption:` のテキストは `"` で囲んでもよい（囲みは JSON に含めない）
- `output` は出力形式の名前か `<幅>x<高さ>@<fps>` で書く。名前は次の 2 つ（値は [`src/edit-spec/presets.ts`](../src/edit-spec/presets.ts) の `OUTPUT_FORMATS`）

  | 名前      | 出力         | 用途                   |
  | --------- | ------------ | ---------------------- |
  | `youtube` | 1920x1080@30 | YouTube の標準（16:9） |
  | `lp`      | 1440x1080@30 | LP に載せる動画（4:3） |

  同じ指示書のまま `output` だけ変えれば、もう一方の形式でも書き出せる。`region` のショットは出力の縦横比に合わせて広がるが、`zoom` + `center` のショットは映る範囲が変わるので、プレビューで確認する

- 先頭の `---` で囲んだ部分には `background: <色>` も書ける
- 見出しが `t` / `カメラ`（または `camera`）の列を持たない表はメモとして扱う
- 時刻は `m:ss.s` または秒数（`12.5`）。`clip` の中の時刻はすべて録画の時刻
- カメラ列は `zoom <倍率> @ <x>, <y>`、`region <x>, <y>, <w>, <h>`、`full` のいずれか
- 動き列は `cut`、`<秒>s <easing>`、または空欄（プリセットの値）。末尾に `pause` を付けると移動中は録画を止める（`0.6s easeInOut pause`）

### 5.3 訳文

見出しの段落とキャプションは英語で書き、`- ja:` / `- zh:` で訳を付ける。

```markdown
## 1. Search

Search the selected text using
Google or other search engines.

- ja: 検索
  選択したテキストを、
  Google などの検索エンジンで検索。
- zh: 搜索
  使用 Google 等搜索引擎
  搜索选中的文本。
- clip: recordings/search.mov 0:02.0–0:10.5
- caption: 0:02.5–0:05.0 Select text and choose "Google"
  - ja: テキストを選択し、「Google」を選択
  - zh: 选中文本，然后选择“Google”

## End

Launch any action in a flash!⚡

- ja: あらゆるアクションを、一瞬で起動！⚡
```

- 行頭の `- ja:` は見出しの項目の訳。章タイトルでは 1 行目がタイトル、その下に字下げして続く行が説明文（1 行ずつ改行）。エンドカードでは全体がタグライン
- `- caption:` のすぐ下に字下げして書いた `- ja:` は、そのキャプションの訳
- 言語は `ja` と `zh`。英語は言語を付けない文章なので `- en:` はエラー
- どの言語で書き出すかは `--locale`（2.3）で選ぶ

---

## 6. 例

参考動画をこのフォーマットで書き直した例。録画が手元に無いため、素材のファイル名と時刻は仮の値。

- [examples/introduction-2026.md](examples/introduction-2026.md)（Markdown）
- [examples/introduction-2026.json](examples/introduction-2026.json)（JSON）
