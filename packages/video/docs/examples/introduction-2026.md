---
preset: lp-intro
output: 1440x1080@30
---

# Selection Command - Introduction 2026

参考動画（https://youtu.be/YiaoifXxwlc ）を EditSpec で書き直した例。
元の録画が手元に無いため、素材のファイル名と時刻は「各章の録画が操作の約 1 秒前から始まる」と仮定した値。
1・2章はフレームから計測した値、3・4章は大まかな値。

## 1. Search

Search the selected text using
Google or other search engines.

- clip: recordings/01-search.mov 0:00.0–0:09.0
- hold: 0.4

| t   | カメラ                 | 動き         | メモ                             |
| --- | ---------------------- | ------------ | -------------------------------- |
| 0.0 | zoom 2.0 @ 0.25, 0.25  | cut          | 選択するテキストを上寄りに捉える |
| 2.0 | zoom 2.2 @ 0.24, 0.20  | 0.3s easeOut | メニュー表示に合わせて少し寄る   |
| 3.6 | zoom 1.25 @ 0.55, 0.40 |              | ポップアップが出る直前に引く     |

- click: 0.9 @ 0.15, 0.19
- click: 3.0 @ 0.165, 0.135

## 2. AI

Send selected text to AI tools like ChatGPT
and display the results in the sidebar.

- clip: recordings/02-ai.mov 0:00.0–0:13.4

| t   | カメラ                     | 動き           | メモ                               |
| --- | -------------------------- | -------------- | ---------------------------------- |
| 0.0 | zoom 2.0 @ 0.25, 0.25      | cut            |                                    |
| 3.1 | zoom 2.2 @ 0.24, 0.20      | 0.3s easeOut   | メニューと "Ask AI" のツールチップ |
| 4.7 | zoom 2.0 @ 0.62, 0.25      | 0.8s easeInOut | サイドバーが出る位置へパン         |
| 6.0 | region 0.45, 0, 0.55, 0.8  | 0.5s easeOut   | サイドバー全体を捉える             |
| 9.5 | region 0.5, 0.2, 0.5, 0.75 | 0.6s easeInOut | 回答の続きを追う                   |

- click: 1.1 @ 0.15, 0.19
- click: 4.4 @ 0.17, 0.135

回答の表示が長ければ `- speed: 7.0–11.0 x2` のように早送りする。

## 3. Link Preview

Instantly preview linked pages.

- clip: recordings/03-link-preview.mov 0:00.0–0:10.2

| t   | カメラ                    | 動き           | メモ                        |
| --- | ------------------------- | -------------- | --------------------------- |
| 0.0 | zoom 1.3 @ 0.40, 0.45     | cut            | 検索結果の一覧              |
| 3.0 | region 0, 0.2, 0.75, 0.8  |                | 1つ目のプレビュー（左寄り） |
| 6.5 | region 0.3, 0.1, 0.7, 0.8 | 0.6s easeInOut | 2つ目のプレビュー（右寄り） |

- click: 2.2 @ 0.30, 0.55
- click: 5.8 @ 0.25, 0.60

## 4. Discover

Find and add new tools
from Selection Command Hub.

- clip: recordings/04-discover.mov 0:00.0–0:12.2

| t   | カメラ                | 動き           | メモ                        |
| --- | --------------------- | -------------- | --------------------------- |
| 0.0 | zoom 1.2 @ 0.50, 0.45 | cut            | コマンド一覧                |
| 2.0 | zoom 1.8 @ 0.55, 0.25 | 0.5s easeInOut | 検索欄に "summarize" を入力 |
| 6.0 | zoom 1.4 @ 0.55, 0.45 |                | 絞り込まれた一覧            |
| 9.0 | zoom 2.0 @ 0.80, 0.55 | 0.5s easeInOut | ダウンロードボタンで追加    |

- click: 2.3 @ 0.55, 0.20
- click: 10.0 @ 0.88, 0.62

## End

Launch any action in a flash!⚡
