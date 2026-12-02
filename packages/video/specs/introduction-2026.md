---
preset: lp-intro
output: lp
youtubeOutput: youtube
poster: 1:00.0
---

# Selection Command - Introduction 2026

参考動画（https://youtu.be/YiaoifXxwlc ）を EditSpec で書き直したもの。
時刻・位置は public/recordings/ の録画のフレームから読み取った値（5fps で確認しているため ±0.2 秒程度の誤差がある）。
各録画の後半にある2回目の操作（Supercharge の検索など）と録画停止の操作は使っていない。

章タイトル・キャプション・タグラインは `- ja:` の日本語を原文とし、英語は本文に、中国語（簡体字）は `- zh:` に記載している。
`yarn export specs/introduction-2026.md` で、キャプション付きの動画（英語・日本語・中国語）、YouTube 版の動画（英語・キャプションなし・16:9）と、
言語ごとの字幕・タイトル・説明文（末尾の ## YouTube）を out/export/ に書き出す。

## 1. Text Search

Look up words you come across while browsing.

- ja: テキスト検索
  ページの閲覧中に、気になった言葉を調べる。
- zh: 文本搜索
  浏览网页时，随手查查感兴趣的词。

- clip: recordings/01-search.mov 0:03.6–0:11.6
- speed: 0:09.0–0:11.6 x2
- hold: 0.4
- caption: 0:04.5–0:07.0 Highlight text and click “Google” in the menu
  - ja: テキストを選び、メニューの「Google」をクリック
  - zh: 选中文本，点击菜单中的“Google”
- caption: 0:07.8–0:11.6 See search results without touching your tabs
  - ja: タブ操作を全くせずに、検索結果を確認できます
  - zh: 无需操作标签页，即可查看搜索结果

| t      | カメラ                        | 動き                 | メモ                                                       |
| ------ | ----------------------------- | -------------------- | ---------------------------------------------------------- |
| 0:03.6 | zoom 2.0 @ 0.24, 0.30         | cut                  | "AI extensions" を上寄りに捉える                           |
| 0:06.0 | zoom 2.3 @ 0.25, 0.26         | 0.3s easeOut         | メニュー表示に合わせて少し寄る                             |
| 0:07.1 | region 0.10, 0.08, 0.68, 0.78 | 0.6s easeInOut pause | 選択箇所とポップアップの両方を映す（移動中は録画を止める） |

- click: 0:04.8 @ 0.20, 0.26
- click: 0:07.1 @ 0.245, 0.22

## 2. Ask AI

Pair selected text with a preset prompt and ask AI to explain it.

- ja: AIに質問
  選択テキスト＋定型プロンプトで、AIに解説してもらう。
- zh: 问 AI
  用选中的文本和预设提示词，请 AI 帮你解读。

- clip: recordings/02-ai.mov 0:01.6–0:15.0
- speed: 0:08.5–0:12.5 x2.5
- speed: 0:12.5–0:15.0 x1.2
- hold: 0.5
- caption: 0:02.2–0:05.5 Highlight text and click “Ask AI” in the menu
  - ja: テキストを選び、メニューの「Ask AI」をクリック
  - zh: 选中文本，点击菜单中的“Ask AI”
- caption: 0:06.4–0:09.5 Send the selected text and preset prompt to ChatGPT
  - ja: 選んだテキストと定型プロンプトをChatGPTに送信
  - zh: 将选中的文本和预设提示词一起发送给 ChatGPT
- caption: 0:11.0–0:15.0 You can freely customize the prompt you send
  - ja: 送信するプロンプトは自由にカスタマイズできます
  - zh: 您可以自由自定义发送的提示词

| t      | カメラ                       | 動き                 | メモ                               |
| ------ | ---------------------------- | -------------------- | ---------------------------------- |
| 0:01.6 | zoom 2.0 @ 0.24, 0.30        | cut                  | "AI extensions" を上寄りに捉える   |
| 0:03.9 | zoom 2.3 @ 0.26, 0.26        | 0.3s easeOut         | メニューと "Ask AI" のツールチップ |
| 0:05.0 | region 0.55, 0.03, 0.6, 0.9  | 0.8s easeInOut pause | サイドバーが開く位置へパン         |
| 0:07.0 | region 0.55, 0.03, 0.6, 0.9  | 0.6s linear pause    | プロンプトが入力されたら一時停止   |
| 0:09.0 | region 0.55, 0.15, 0.45, 0.8 | 0.8s easeInOut       | 回答の続きを追う                   |

- click: 0:02.5 @ 0.19, 0.25
- click: 0:05.5 @ 0.27, 0.22

## 3. Link Preview

See what’s behind a link without opening a new tab.

- ja: リンク先のプレビュー
  新しいタブを開かずに、リンク先を確認。
- zh: 链接预览
  无需打开新标签页，即可查看链接指向的页面。

- clip: recordings/03-link-preview.mov 0:00.0–0:11.0
- speed: 0:07.0–0:07.9 x3
- hold: 0.3
- caption: 0:01.5–0:04.5 Press and hold a link to open a preview popup
  - ja: リンクを長押しすると、プレビューポップアップが開きます
  - zh: 长按链接，即可打开预览弹窗
- caption: 0:05.2–0:09.0 Return to the page to close the preview and keep your train of thought
  - ja: 元のページに戻ると、プレビューは閉じます。思考の流れを止めずに読めます
  - zh: 回到原页面，预览就会关闭，阅读思路也不会中断

| t      | カメラ                       | 動き                 | メモ                                          |
| ------ | ---------------------------- | -------------------- | --------------------------------------------- |
| 0:00.0 | zoom 1.6 @ 0.41, 0.40        | cut                  |                                               |
| 0:00.0 | zoom 1.6 @ 0.41, 0.40        | 0.8s linear pause    | フェード終了を待ち                            |
| 0:02.0 | region 0.24, 0.17, 0.67, 0.6 | 0.6s easeInOut pause | リンクとプレビュー（右寄り）の両方を映す      |
| 0:05.8 | zoom 2.0 @ 0.44, 0.40        | 0.4s easeInOut       | プレビューを閉じて2つ目のリンクへ             |
| 0:08.2 | region 0.24, 0.17, 0.67, 0.6 | 0.4s easeInOut       | 2つ目のプレビュー（Extensions / Get started） |

録画ではリンクをクリックせずにプレビューを開いているため、click は書いていない。

## 4. Discover Commands

Find and add new tools.

- ja: コマンドを見つける
  新しいツールを見つけて追加。
- zh: 发现命令
  发现并添加新工具。

- clip: recordings/04-discover.mov 0:01.8–0:17.0
- speed: 0:03.2–0:04.6 x2
- speed: 0:07.0–0:08.2 x2
- speed: 0:11.5–0:12.5 x2
- speed: 0:13.0–0:15.0 x2
- hold: 0.2
- caption: 0:02.3–0:05.5 Find the commands you need on Selection Command Hub
  - ja: Selection Command Hubでは、使用したいコマンドを探すことができます
  - zh: 在 Selection Command Hub 查找你想用的命令
- caption: 0:06.5–0:12.0 Click the download icon to add a command
  - ja: ダウンロードアイコンをクリックして追加します
  - zh: 点击下载图标，添加命令
- caption: 0:13.0–0:16.5 No sign-in required
  - ja: ログイン不要で使用できます
  - zh: 无需登录即可使用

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

Select text to instantly search, translate, or ask AI ⚡

- ja: 選択テキストから検索・翻訳・AIを瞬時に実行⚡
- zh: 选中文本，即刻搜索、翻译或问 AI ⚡

## YouTube

YouTube 版（英語・キャプションなし・16:9）の動画と、言語ごとの字幕・タイトル・説明文の元になる（`yarn export`）。
説明文の {{chapters}} は、章タイトルから作るチャプター一覧に置き換わる。

### en

- title: Selection Command – Search, Ask AI & Preview Links from Selected Text

Selection Command is a Chrome extension that runs actions on the text you select: search it, ask AI about it, preview links, and more, without leaving the page.

Chapters
{{chapters}}

▼ Install from the Chrome Web Store
https://chromewebstore.google.com/detail/selection-command/nlnhbibaommoelemmdfnkjkgoppkohje?utm_source=youtube&utm_medium=video&utm_campaign=introduction-2026

▼ Find more commands on Selection Command Hub
https://selection-command.com

#ChromeExtension #Productivity #AI

### ja

- title: Selection Command – 選択したテキストから検索・AIへの質問・リンクのプレビュー

Selection Command は、Webページで選択したテキストに対して、検索・AIへの質問・リンク先のプレビューなどをすばやく実行できるChrome拡張機能です。ページを離れずに使えます。

チャプター
{{chapters}}

▼ Chrome ウェブストアからインストール
https://chromewebstore.google.com/detail/selection-command/nlnhbibaommoelemmdfnkjkgoppkohje?utm_source=youtube&utm_medium=video&utm_campaign=introduction-2026

▼ Selection Command Hub でコマンドを探す
https://selection-command.com

#Chrome拡張機能 #効率化 #AI

### zh

- title: Selection Command – 选中文本即可搜索、问 AI、预览链接

Selection Command 是一款 Chrome 扩展。对网页上选中的文本，即可快速搜索、问 AI、预览链接等，无需离开当前页面。

章节
{{chapters}}

▼ 从 Chrome 网上应用店安装
https://chromewebstore.google.com/detail/selection-command/nlnhbibaommoelemmdfnkjkgoppkohje?utm_source=youtube&utm_medium=video&utm_campaign=introduction-2026

▼ 在 Selection Command Hub 查找更多命令
https://selection-command.com

#Chrome扩展 #效率工具 #AI
