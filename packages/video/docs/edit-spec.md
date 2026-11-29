# 編集指示フォーマット（EditSpec）検討

画面録画などの素材に対して、紹介動画「Selection Command - Introduction 2026」
（https://youtu.be/YiaoifXxwlc ）と同じ編集を Remotion で施すための指示フォーマットを検討する。

- 1章: 参考動画から抽出した編集手法
- 2章: フォーマットの方針
- 3章: JSON 形式（実行用の正式な仕様）
- 4章: Markdown 形式（人や AI が書く指示書）
- 5章: Remotion での実装方針

参考動画を新フォーマットで記述した例は `examples/` にある。

- [examples/introduction-2026.md](examples/introduction-2026.md)（Markdown 版）
- [examples/introduction-2026.json](examples/introduction-2026.json)（JSON 版）

---

## 1. 参考動画の編集手法

1440x1080（4:3）、30fps、51.6 秒。音声トラックはあるが無音で、キャプションも無い。
フレームを 0.1〜0.5 秒間隔で書き出して計測した。値はフレームから読み取った推定値。

### 1.1 全体構成

```
[章タイトル 1] → [デモ 1] → [章タイトル 2] → [デモ 2] → … → [エンドカード]
```

| 区間            | 時間       | 内容                                              |
| --------------- | ---------- | ------------------------------------------------- |
| 1. Search       | 0.0–10.4s  | 選択 → メニューの Google → ポップアップで検索結果 |
| 2. AI           | 10.4–25.2s | 選択 → Ask AI → サイドバーに ChatGPT の回答       |
| 3. Link Preview | 25.2–37.0s | リンクを長押し → プレビューウィンドウ             |
| 4. Discover     | 37.0–49.6s | Hub でコマンドを検索 → 追加                       |
| エンドカード    | 49.6–51.6s | ロゴ + "Launch any action in a flash!⚡"          |

1章あたり 10〜15 秒。デモは 1 本の録画を切らずに使っており、デモ内にカットは無い。

### 1.2 章タイトルカード

- 白背景の中央に、太字の大見出し「`N. Title`」とその下の説明文（1〜2行、太字）
- 文字色はほぼ黒の単色。装飾やアニメーションは無く、フェードのみ
- 表示時間: フェードイン約 0.2 秒 → 静止約 1.0〜1.2 秒 → デモへクロスフェード約 0.4 秒

### 1.3 トランジション

| つなぎ目              | 種類                 | 長さ                                             |
| --------------------- | -------------------- | ------------------------------------------------ |
| 章タイトル → デモ     | クロスフェード       | 約 0.4 秒                                        |
| デモ → 次の章タイトル | 白を経由するフェード | 約 0.4 秒で白へ、約 0.2 秒でカードが出る         |
| デモ → エンドカード   | 白を経由するフェード | 白へ約 0.4 秒、ロゴは約 0.8 秒かけてゆっくり出る |

ハードカットは 1 つも無い（シーン変化の検出でも急な切り替わりは無かった）。

### 1.4 カメラ（ズーム・パン）

デモ中の動きは、次の 4 種類の組み合わせになっている。

1. **操作箇所へのズームイン（開始時）**: デモは最初から約 2.0 倍で、操作する箇所（選択するテキスト）を画面の上寄りに捉えた状態で始まる。テキスト選択の間はカメラを動かさない
2. **小さな寄り（プッシュイン）**: メニューが出た直後に約 1.1 倍、0.3 秒ほどで寄る
3. **結果へのズームアウト**: クリックの約 0.5 秒後、結果（ポップアップ）が出る直前に、0.4〜0.5 秒で約 1.25 倍まで引く。動き始めが速く、終わりがゆっくり（ease-out）
4. **結果へのパン**: 倍率は保ったまま、結果（サイドバー）が出る位置へ約 0.8 秒かけて横に移動する（ease-in-out）。結果が出た後は、その領域を約 1.5〜2.0 倍で捉え続ける

カメラは「ある範囲を映して静止 → 素早く次の範囲へ移る → 静止」を繰り返す。常に動き続けることは無い。

### 1.5 クリックの強調

- マウスを押した位置に、半透明グレーのリングを約 0.3 秒表示する
- カーソル自体は録画に映っているものをそのまま使っている

### 1.6 その他

- デモの最後は結果を約 1 秒見せてからフェードアウトする
- AI の回答やスクロールのように時間がかかる部分は、早送りしている可能性がある（フレームからは断定できない）
- 録画はブラウザの一部を 4:3 で切り出している。2 倍に寄っても文字がにじまないので、元の録画は高解像度（Retina 相当）と思われる

---

## 2. フォーマットの方針

| 方針                                                               | 理由                                                                                                                         |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| **JSON を正式な仕様とし、Markdown はそれを書くための指示書とする** | JSON は型チェックでき、`remotion render --props` でそのまま Remotion に渡せる。Markdown は人や AI が素材を見ながら書きやすい |
| **編集の既定値は「プリセット」にまとめる**                         | 1章の値（カードの長さ、トランジション、ズームの速さ）を `lp-intro` プリセットとして持つ。個別の指示では差分だけを書く        |
| **時間はクリップ内では素材の秒数で書く**                           | 「この操作をした瞬間に寄る」という指示が、トリミングや早送りの変更でずれない。出力上の時間への変換は実装側で行う             |
| **座標は素材に対する 0〜1 の割合で書く**                           | 録画の解像度に依存しない                                                                                                     |
| **カメラは「ショット（映す範囲）」の並びで書く**                   | 参考動画のカメラは「静止 → 移動 → 静止」の繰り返しなので、キーフレームより「次はここを映す」の方が書きやすい                 |
| **素材は録画とコード製シーンの両方を扱う**                         | 録画（`clip`）と、`GoogleSearchDemo` のような Remotion 製シーン（`scene`）を同じ流れに並べられるようにする                   |

---

## 3. JSON 形式

### 3.1 型定義

実装時は zod でスキーマを定義し、Remotion Studio の Props 編集画面とも連携させる想定。

```ts
type EditSpec = {
  version: 1
  /** Default values for durations, transitions and camera moves. */
  preset?: "lp-intro"
  output: {
    width: number // 1440
    height: number // 1080
    fps: number // 30
    background?: string // "#ffffff"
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
  duration?: number // seconds, visible time without transitions
  enter?: Transition // how this item comes in (defaults from the preset)
}

type Clip = {
  type: "clip"
  src: string // path relative to packages/video/public, e.g. "recordings/search.mov"
  in: number // trim start, seconds in the source
  out: number // trim end, seconds in the source
  speed?: SpeedSegment[]
  camera?: Shot[]
  clicks?: Click[]
  holdEnd?: number // freeze the last frame for N seconds
  enter?: Transition
}

type Scene = {
  type: "scene"
  id: string // a scene registered in code, e.g. "google-search-demo"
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

/** Play [from, to) of the source at `rate` (2 = twice as fast). */
type SpeedSegment = { from: number; to: number; rate: number }

/**
 * Camera framing that starts at `t` (source seconds).
 * Specify one of `region`, `zoom` + `center`, or "full".
 */
type Shot = {
  t: number
  region?: [x: number, y: number, w: number, h: number] // 0..1 of the source
  zoom?: number // 1 = whole source fits the output
  center?: [x: number, y: number] // 0..1 of the source
  full?: true
  /** Move from the previous shot. Omit for the preset's default move. */
  move?: { duration: number; easing?: Easing } | "cut"
}

type Easing = "linear" | "easeIn" | "easeOut" | "easeInOut"

/** Click highlight ring. `at` is 0..1 of the source. */
type Click = { t: number; at: [x: number, y: number] }

type Preset = {
  titleCard: { duration: number; enter: Transition }
  clip: { enter: Transition; holdEnd: number }
  endCard: { duration: number; enter: Transition }
  camera: { move: { duration: number; easing: Easing } }
  click: { color: string; radius: number; duration: number }
}
```

### 3.2 プリセット `lp-intro`（1章の計測値）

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

### 3.3 解釈のルール

- **トランジション**: `enter` は「直前の項目からどうつながるか」を表す。先頭の項目の `enter` は白からのフェードインとして扱う
- **カメラ**
  - `region` は出力のアスペクト比に合わせて自動で広げる（はみ出さない側に合わせる）
  - 最初のショットが無い場合は `full`（素材全体）から始まる
  - ショットの移動は `t` から始まり、`move.duration` かけて次の範囲に移る
  - 素材の外を映さないよう、範囲は素材の内側に収める
- **時間**
  - `speed` で早送りした区間の中でも、ショットやクリックの `t` は素材の秒数で書く
  - 出力上の長さは `(out - in)` から早送り分を引き、`holdEnd` を足したものになる

---

## 4. Markdown 形式

構造を決めた見出し・箇条書き・表で書く。決まった書き方に沿っていれば機械的に JSON へ変換できる。
決まった書き方以外の文章はメモとして扱い、変換では無視する（AI に意図を伝えるために使える）。

### 4.1 書き方

```markdown
---
preset: lp-intro
output: 1440x1080@30
---

# 動画タイトル（メモ扱い）

## 1. Search ← "## N. Title" は章タイトルカード

Search the selected text using ← 見出し直後の段落はカードの説明文
Google or other search engines.

- clip: recordings/search.mov 0:02.0–0:10.5 ← 素材と使う範囲
- speed: 0:06.0–0:08.0 x2 ← 早送り（任意）
- hold: 1.0 ← 最後のフレームで静止（任意）

| t      | カメラ                | 動き         | メモ             |
| ------ | --------------------- | ------------ | ---------------- |
| 0:02.0 | zoom 2.0 @ 0.25, 0.18 | cut          | テキストを選択   |
| 0:04.6 | zoom 2.2 @ 0.28, 0.14 | 0.3s easeOut | メニュー表示     |
| 0:05.6 | region 0, 0, 1, 0.75  |              | ポップアップ表示 |

- click: 0:02.5 @ 0.30, 0.20 ← クリックの強調
- click: 0:05.0 @ 0.27, 0.13

## scene: google-search-demo ← コード製シーン

## End ← エンドカード

Launch any action in a flash!⚡ ← 見出し直後の段落はタグライン
```

### 4.2 書き方のルール

| 要素                   | 書式                                                     | JSON での対応           |
| ---------------------- | -------------------------------------------------------- | ----------------------- |
| 章タイトル             | `## N. Title` ＋ 直後の段落                              | `titleCard`             |
| 録画                   | `- clip: <path> <in>–<out>`                              | `clip.src`, `in`, `out` |
| 早送り                 | `- speed: <from>–<to> x<rate>`                           | `clip.speed[]`          |
| 静止                   | `- hold: <秒>`                                           | `clip.holdEnd`          |
| カメラ                 | 表の `t` / `カメラ` / `動き` 列（`メモ` 列は無視）       | `clip.camera[]`         |
| クリック               | `- click: <t> @ <x>, <y>`                                | `clip.clicks[]`         |
| コード製シーン         | `## scene: <id>`                                         | `scene`                 |
| エンドカード           | `## End` ＋ 直後の段落                                   | `endCard`               |
| トランジションの上書き | `- enter: crossfade 0.6` / `fadeThrough 0.4 0.2` / `cut` | `enter`                 |

- 時刻は `m:ss.s` または秒数（`12.5`）。clip の中の時刻はすべて素材の時刻で書く
- カメラ列は `zoom <倍率> @ <x>, <y>`、`region <x>, <y>, <w>, <h>`、`full` のいずれか
- 動き列は `cut`、`<秒>s <easing>`、または空欄（プリセットの値を使う）

---

## 5. Remotion での実装方針

1. **スキーマ**: `src/edit-spec/schema.ts` に zod でスキーマを定義し、型は `z.infer` で得る
2. **汎用コンポジション `Edit`**: スキーマを `<Composition schema={...}>` に渡し、`calculateMetadata` で出力サイズと全体の長さを決める
   ```bash
   yarn remotion render src/index.ts Edit out/intro.mp4 --props=specs/introduction-2026.json
   ```
3. **描画**
   - 項目の並び → `TransitionSeries`（`crossfade` は `fade()`、`fadeThrough` は作成済みの `fadeThrough()`）
   - `clip` → `<OffthreadVideo>` の `trimBefore` / `trimAfter`。早送りは区間ごとに `<Sequence>` を分けて `playbackRate` を指定する
   - カメラ → ショットの並びを、既存の `track()` / `trackPoint()` で倍率と注視点のキーフレームに変換し、既存の `Camera` で表示する
   - クリック → 既存の `Cursor` のリング部分を切り出して使う
4. **Markdown → JSON 変換**: `yarn spec:build <file.md>` で JSON を書き出す。変換後に zod で検証し、エラーは Markdown の行番号付きで出す
5. **テスト**: 時間変換（早送り・静止を含む素材時刻 → 出力時刻）、ショット → キーフレーム変換、Markdown の解析をユニットテストする

### 録画のガイドライン

最終的な見た目は録画の質で決まるので、素材にも決まりを設ける。

- 4:3 で、出力の 2 倍の解像度（2880x2160）で録る（2 倍ズームでも文字がにじまない）
- ブラウザのウィンドウサイズ・ズーム率・ブックマークバーの表示を全章で揃える
- 操作は 1 章につき 1 本で、操作の前後に約 1 秒の余白を入れる
- マウスはゆっくり、まっすぐ動かす（カーソルは後から補正できない）
