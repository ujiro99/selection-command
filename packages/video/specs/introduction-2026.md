---
preset: lp-intro
output: lp
---

# Selection Command - Introduction 2026

参考動画（https://youtu.be/YiaoifXxwlc ）を EditSpec で書き直したもの。
時刻・位置は public/recordings/ の録画のフレームから読み取った値（5fps で確認しているため ±0.2 秒程度の誤差がある）。
各録画の後半にある2回目の操作（Supercharge の検索など）と録画停止の操作は使っていない。

## 1. Search

Search the selected text using
Google or other search engines.

- clip: recordings/01-search.mov 0:03.6–0:11.6
- speed: 0:09.0–0:11.6 x2
- hold: 0.4
- caption: 0:04.5–0:07.0 テキストを選択し、「Google」を選択
- caption: 0:07.8–0:11.6 Results open in a popup — no tab switching

| t      | カメラ                        | 動き                 | メモ                                                       |
| ------ | ----------------------------- | -------------------- | ---------------------------------------------------------- |
| 0:03.6 | zoom 2.0 @ 0.24, 0.30         | cut                  | "AI extensions" を上寄りに捉える                           |
| 0:06.0 | zoom 2.3 @ 0.25, 0.26         | 0.3s easeOut         | メニュー表示に合わせて少し寄る                             |
| 0:07.1 | region 0.10, 0.08, 0.68, 0.74 | 0.6s easeInOut pause | 選択箇所とポップアップの両方を映す（移動中は録画を止める） |

- click: 0:04.8 @ 0.20, 0.26
- click: 0:07.1 @ 0.245, 0.22

## 2. AI

Send selected text to AI tools like ChatGPT
and display the results in the sidebar.

- clip: recordings/02-ai.mov 0:01.6–0:15.0
- speed: 0:08.5–0:12.5 x2.5
- speed: 0:12.5–0:15.0 x1.2
- hold: 0.5
- caption: 0:02.2–0:05.5 テキストを選択し、「Ask AI」を選択
- caption: 0:06.4–0:09.5 選択テキストとともにプロンプトが送信され、サイドバーに回答を表示
- caption: 0:11.0–0:15.0 送信するプロンプトは自由にカスタマイズできます

| t      | カメラ                       | 動き                 | メモ                               |
| ------ | ---------------------------- | -------------------- | ---------------------------------- |
| 0:01.6 | zoom 2.0 @ 0.24, 0.30        | cut                  | "AI extensions" を上寄りに捉える   |
| 0:03.9 | zoom 2.3 @ 0.26, 0.26        | 0.3s easeOut         | メニューと "Ask AI" のツールチップ |
| 0:05.0 | region 0.55, 0.01, 0.6, 0.9  | 0.8s easeInOut pause | サイドバーが開く位置へパン         |
| 0:07.0 | region 0.55, 0.01, 0.6, 0.9  | 0.6s linear pause    | プロンプトが入力されたら一時停止   |
| 0:09.0 | region 0.55, 0.15, 0.45, 0.8 | 0.8s easeInOut       | 回答の続きを追う                   |

- click: 0:02.5 @ 0.19, 0.25
- click: 0:05.5 @ 0.27, 0.22

## 3. Link Preview

Instantly preview linked pages.

- clip: recordings/03-link-preview.mov 0:00.5–0:16.0
- speed: 0:03.5–0:05.5 x3.0
- speed: 0:06.5–0:09.0 x2.0
- speed: 0:12.5–0:15.5 x2.0
- hold: 0.3
- caption: 0:02.0–0:08.0 リンクを長押しして、リンク先のプレビューをポップアップ表示します
- caption: 0:09.0–0:11.0 すぐに元のページに戻れます

| t      | カメラ                      | 動き           | メモ                                          |
| ------ | --------------------------- | -------------- | --------------------------------------------- |
| 0:00.0 | zoom 1.14 @ 0.35, 0.52      | cut            | 1つ目のリンク（Install and manage ...）       |
| 0:02.0 | region 0.08, 0.12, 0.8, 0.8 | 0.6s easeInOut | リンクとプレビュー（右寄り）の両方を映す      |
| 0:08.8 | zoom 1.6 @ 0.38, 0.55       | 0.6s easeInOut | プレビューを閉じて2つ目のリンクへ             |
| 0:11.5 | region 0.08, 0.12, 0.8, 0.8 | 0.6s easeInOut | 2つ目のプレビュー（Extensions / Get started） |

録画ではリンクをクリックせずにプレビューを開いているため、click は書いていない。
プレビューを閉じるクリック（0:08.6 @ 0.43, 0.55 付近）を強調したい場合は追加する。

## 4. Discover

Find and add new tools
from Selection Command Hub.

- clip: recordings/04-discover.mov 0:01.8–0:17.0
- speed: 0:03.2–0:04.6 x2
- speed: 0:07.0–0:08.2 x2
- speed: 0:11.5–0:12.5 x2
- speed: 0:13.0–0:15.0 x2
- hold: 0.2
- caption: 0:02.3–0:05.5 Selection Command Hubでは、使用したいコマンドを探すことができます
- caption: 0:06.5–0:12.0 気になったコマンドを簡単に追加できます
- caption: 0:13.0–0:16.0 ログイン不要で使用できます

| t      | カメラ                | 動き           | メモ                                     |
| ------ | --------------------- | -------------- | ---------------------------------------- |
| 0:01.8 | zoom 1.3 @ 0.55, 0.30 | cut            | コマンド一覧                             |
| 0:02.3 | zoom 1.7 @ 0.62, 0.16 | 0.5s easeInOut | 検索欄に "summarize" を入力              |
| 0:06.2 | zoom 2.2 @ 0.78, 0.27 | 0.5s easeInOut | ダウンロードボタンで追加                 |
| 0:10.2 | zoom 2.0 @ 0.62, 0.24 | 0.6s easeInOut | テキストを選択し、追加したコマンドを表示 |

- click: 0:02.8 @ 0.64, 0.11
- click: 0:06.8 @ 0.85, 0.28
- click: 0:10.8 @ 0.68, 0.25

## End

Launch any action in a flash!⚡
