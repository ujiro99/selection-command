# EditSpec（編集指示フォーマット）

画面録画などの素材に、章タイトル・トランジション・ズームやパン・クリックの強調といった編集を指示するためのフォーマット。
紹介動画「Selection Command - Introduction 2026」（https://youtu.be/YiaoifXxwlc ）と同じ編集を、別の素材に施すことを目的とする。

> **ステータス:** 仕様の提案段階で、まだ実装していない。「2. 使い方」のコマンドは実装後の想定。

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
3. JSON に変換する
4. Studio でプレビューして調整する
5. 動画を書き出す

### 2.2 コマンド

`packages/video` で実行する。

```bash
# Markdown → JSON（specs/<name>.json を書き出す。書式の誤りは行番号付きで表示）
yarn spec:build specs/<name>.md

# Studio でプレビュー（コンポジション "Edit" を選び、Props に JSON を読み込む）
yarn dev

# 書き出し
yarn render Edit out/<name>.mp4 --props=specs/<name>.json
```

### 2.3 録画のガイドライン

仕上がりは録画の質で決まるため、次を守る。

- 4:3 で、出力の 2 倍の解像度（出力 1440x1080 なら 2880x2160）で録る。2 倍に寄っても文字がにじまない
- ブラウザのウィンドウサイズ・ページのズーム率・ブックマークバーの表示を、全章で揃える
- 1 章につき録画 1 本とし、操作の前後に約 1 秒の余白を入れる
- マウスはゆっくり、まっすぐ動かす（カーソルの動きは後から直せない）

---

## 3. JSON 形式

### 3.1 構造

```ts
type EditSpec = {
  version: 1
  /** Default values for durations, transitions and camera moves. */
  preset?: "lp-intro"
  output: {
    width: number // e.g. 1440
    height: number // e.g. 1080
    fps: number // e.g. 30
    background?: string // default "#ffffff"
  }
  /** Overrides of the preset values (same shape as Preset). */
  defaults?: Partial<Preset>
  timeline: TimelineItem[]
}

type TimelineItem = TitleCard | Clip | Scene | EndCard

type TitleCard = {
  type: "titleCard"
  index?: number // 1 -> "1. Search"
  title: string
  subtitle?: string // "\n" for a line break
  duration?: number // seconds, without transitions
  enter?: Transition
}

type Clip = {
  type: "clip"
  src: string // relative to packages/video/public, e.g. "recordings/search.mov"
  in: number // start, seconds in the recording
  out: number // end, seconds in the recording
  speed?: SpeedSegment[]
  camera?: Shot[]
  clicks?: Click[]
  holdEnd?: number // freeze the last frame for N seconds
  enter?: Transition
}

type Scene = {
  type: "scene"
  id: string // a scene provided by the package, e.g. "google-search-demo"
  props?: Record<string, unknown>
  duration?: number // defaults to the scene's own length
  enter?: Transition
}

type EndCard = {
  type: "endCard"
  tagline?: string
  duration?: number
  enter?: Transition
}

type Transition =
  | { type: "cut" }
  | { type: "crossfade"; duration: number }
  | { type: "fadeThrough"; color?: string; out: number; in: number }

/** Play [from, to) of the recording at `rate` (2 = twice as fast). */
type SpeedSegment = { from: number; to: number; rate: number }

/** Framing that starts at `t`. Give `region`, `zoom` + `center`, or `full`. */
type Shot = {
  t: number
  region?: [x: number, y: number, w: number, h: number]
  zoom?: number // 1 = the whole recording fits the output
  center?: [x: number, y: number]
  full?: true
  move?: { duration: number; easing?: Easing } | "cut"
}

type Easing = "linear" | "easeIn" | "easeOut" | "easeInOut"

/** Click highlight ring at `at`, shown from `t`. */
type Click = { t: number; at: [x: number, y: number] }

type Preset = {
  titleCard: { duration: number; enter: Transition }
  clip: { enter: Transition; holdEnd: number }
  endCard: { duration: number; enter: Transition }
  camera: { move: { duration: number; easing: Easing } }
  click: { color: string; radius: number; duration: number }
}
```

### 3.2 項目の種類

| `type`      | 表示内容                                                                  |
| ----------- | ------------------------------------------------------------------------- |
| `titleCard` | 白背景の中央に太字の「`N. Title`」と説明文。動きはフェードのみ            |
| `clip`      | 録画の `in`〜`out` を再生する。カメラ・早送り・クリックの強調を付けられる |
| `scene`     | パッケージに用意されたシーンを再生する                                    |
| `endCard`   | ロゴとタグライン                                                          |

### 3.3 トランジション

各項目の `enter` は「直前の項目からどうつながるか」を表す。省略するとプリセットの値になる。先頭の項目は白からフェードインする。

| `type`        | 動き                                                             |
| ------------- | ---------------------------------------------------------------- |
| `cut`         | すぐに切り替わる                                                 |
| `crossfade`   | 前後の項目が `duration` 秒かけて重なりながら入れ替わる           |
| `fadeThrough` | 前の項目が `out` 秒で `color` へ消え、次の項目が `in` 秒で現れる |

### 3.4 カメラ

- ショットの範囲は次のいずれかで指定する
  - `region`: 映したい矩形（`x, y, w, h`）。出力の縦横比に合わせて、はみ出さない方向に自動で広がる
  - `zoom` + `center`: 倍率と中心
  - `full`: 録画全体
- 録画の外側は映らない。範囲が外にはみ出る場合は内側にずらす
- ショットは `t` から動き始め、`move.duration` 秒かけてその範囲に移る。`move: "cut"` は即座に切り替える。`move` を省略するとプリセットの値になる
- 最初のショットより前は録画全体（`full`）を映す

### 3.5 時間

- `camera` / `clicks` / `speed` の時刻は、すべて録画の秒数で書く（早送りしている区間の中でも同じ）
- `clip` の出力上の長さ = `out - in` − 早送りで縮んだ分 ＋ `holdEnd`
- `titleCard` / `endCard` の `duration` はトランジションを含まない静止時間

---

## 4. プリセット `lp-intro`

参考動画の編集を再現するプリセット。値は参考動画のフレームから読み取ったもの。

### 4.1 振る舞い

- **章タイトル:** 約 0.2 秒で現れ、約 1.1 秒静止する
- **章タイトル → 録画:** 約 0.4 秒のクロスフェード
- **録画 → 次の章タイトル:** 約 0.4 秒で白に消え、約 0.2 秒でカードが現れる
- **録画 → エンドカード:** 白に消えたあと、ロゴが約 0.8 秒かけてゆっくり現れる
- **カメラの移動:** 0.45 秒、ease-out（動き始めが速く、終わりがゆっくり）
- **クリックの強調:** 押した位置に半透明グレーのリングを 0.3 秒表示する

### 4.2 カメラの使い方の目安

参考動画のカメラは「静止 → 素早く移る → 静止」を繰り返す。ショットは次の 4 種類を組み合わせて書くと同じ見え方になる。

| 場面                   | ショットの書き方                                                    |
| ---------------------- | ------------------------------------------------------------------- |
| 録画の開始             | 操作する箇所を画面の上寄りに約 2 倍で映す（`move: "cut"`）          |
| メニューが出たとき     | 約 1.1 倍だけ寄る（`move` 0.3 秒、`easeOut`）                       |
| 結果が出る直前         | 結果とその元が収まる範囲まで引く（約 1.25 倍、プリセットの移動）    |
| 結果が離れた位置に出る | 倍率を保ったまま結果の方へパンする（`move` 約 0.8 秒、`easeInOut`） |

### 4.3 値

```json
{
  "titleCard": {
    "duration": 1.1,
    "enter": {
      "type": "fadeThrough",
      "color": "#ffffff",
      "out": 0.4,
      "in": 0.2
    }
  },
  "clip": {
    "enter": { "type": "crossfade", "duration": 0.4 },
    "holdEnd": 0
  },
  "endCard": {
    "duration": 1.6,
    "enter": {
      "type": "fadeThrough",
      "color": "#ffffff",
      "out": 0.4,
      "in": 0.8
    }
  },
  "camera": { "move": { "duration": 0.45, "easing": "easeOut" } },
  "click": { "color": "rgba(60, 60, 60, 0.35)", "radius": 22, "duration": 0.3 }
}
```

`radius` は出力上のピクセル数。

---

## 5. Markdown 形式

見出し・箇条書き・表を決まった書き方で並べる。決まった書き方以外の文章はメモとして扱い、JSON には含めない（AI に意図を伝えるために使える）。

### 5.1 例

```markdown
---
preset: lp-intro
output: 1440x1080@30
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
| コードで作ったシーン   | `## scene: <id>`                                         | `scene`                 |
| エンドカード           | `## End` ＋ 直後の段落（タグライン）                     | `endCard`               |
| トランジションの上書き | `- enter: crossfade 0.6` / `fadeThrough 0.4 0.2` / `cut` | `enter`                 |

- `# ` の見出しと、上の表にない文章はメモとして扱う
- `- clip:` / `- speed:` / `- hold:` / `- click:` / `- enter:` とカメラの表は、直前の `##` 見出しの項目に属する
- 時刻は `m:ss.s` または秒数（`12.5`）。`clip` の中の時刻はすべて録画の時刻
- カメラ列は `zoom <倍率> @ <x>, <y>`、`region <x>, <y>, <w>, <h>`、`full` のいずれか
- 動き列は `cut`、`<秒>s <easing>`、または空欄（プリセットの値）

---

## 6. 例

参考動画をこのフォーマットで書き直した例。録画が手元に無いため、素材のファイル名と時刻は仮の値。

- [examples/introduction-2026.md](examples/introduction-2026.md)（Markdown）
- [examples/introduction-2026.json](examples/introduction-2026.json)（JSON）
