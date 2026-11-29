---
preset: lp-intro
output: 1440x1080@30
---

# Sample

`yarn sample:recording` で作る録画（public/recordings/sample.mp4）を編集する例。
Edit コンポジションの defaultProps（src/Root.tsx）と同じ内容。

## 1. Search

Search the selected text using
Google or other search engines.

- clip: recordings/sample.mp4 0:00.0–0:08.6
- speed: 0:05.5–0:07.5 x2
- hold: 1.5

| t   | カメラ                    | 動き           | メモ                       |
| --- | ------------------------- | -------------- | -------------------------- |
| 0.0 | zoom 1.6 @ 0.40, 0.45     | cut            | 本文を捉える               |
| 3.6 | zoom 1.9 @ 0.30, 0.45     | 0.3s easeOut   | メニュー表示に合わせて寄る |
| 4.6 | full                      |                | ポップアップが出る前に引く |
| 6.0 | region 0.4, 0.1, 0.6, 0.9 | 0.6s easeInOut | 検索結果を捉える           |

## End

Launch any action in a flash!
