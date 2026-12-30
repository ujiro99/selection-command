# 設定画面の利用状況の計測

設定画面を開いたあとに使われなくなる人が、なぜ離れているのかを確かめるための GA4 イベント。
実装は `packages/extension/src/services/optionScreenAnalytics.ts`。

## 確かめたい仮説

1. ツールバーのアイコンを押して使い方を知ろうとしたら、大きな設定画面が出てやめた
2. 検索サイトや翻訳を足そうとして、足し方が分からなかった
3. 文字を選んでもメニューが出ず、直しに来て直せなかった
4. 表示言語ごとの初期メニューに、普段使うサービスがなかった

## イベント

| イベント | 種別 | 送るとき | 主なパラメータ |
| --- | --- | --- | --- |
| `option_screen_opened` | 変更 | 設定画面を読み込んだとき。既に開いているタブを前面に出しただけのときは service worker から送る | `open_source`, `tab_reused`, `is_first_open`, `minutes_since_install`, `ui_locale`, `default_set`, `ms_since_last_selection`, `ms_since_last_popup` |
| `option_section_view` | 新規 | 各セクションが半分以上（またはビューポートの半分以上）、1秒以上見えたとき。1回の表示でセクションごとに1回 | `section`, `via`（`scroll` / `toc`）, `ms_since_open` |
| `open_dialog` | 変更 | コマンドの種類選び（`event_label=command_type`）・編集ダイアログを開いたとき | `is_new`, `command_type` |
| `command_add_abandon` | 新規 | 新しいコマンドを保存せずに種類選び・編集ダイアログを閉じたとき | `stage`（`type_select` / `edit`）, `command_type`, `ms_in_dialog`, `filled_count`, `had_error`, `close_by`, `assist_used` |
| `command_save_error` | 新規 | 保存ボタンで入力チェックに引っかかったとき | `command_type`, `field`, `reason` |
| `command_create_*` | 変更 | コマンドを保存したとき | `search_host`, `host_scope`, `ai_service`, `assist_used` |
| `command_remove` | 変更 | コマンドを削除したとき | `source_type`, `command_id`（初期コマンドのときだけ）, `minutes_since_install` |
| `option_setting_change` | 新規 | 設定を変えたとき。設定ごとに1回、3秒落ち着いた値 | `setting`, `value`（選択肢と真偽値だけ） |
| `option_screen_leave` | 新規 | 設定画面を閉じたとき（`pagehide`） | `open_source`, `ms_open`, `ms_visible`, `sections_viewed`, `last_section`, `max_scroll_pct`, `commands_added`, `commands_removed`, `settings_changed`, `dialog_open`, `last_action` |

### open_source

`toolbar_icon` / `onboarding_complete` / `menu_item` / `hover_card` / `add_page_rule` / `hub` / `hub_edit` / `direct`（再読み込みや `chrome://extensions` から）。

開く側がセッションストレージ（`SESSION_STORAGE_KEY.OPTION_OPEN_SOURCE`）に `{ source, at }` を書き、設定画面が読み込み時に10秒以内のものを読んで消す（`services/optionOpenSource.ts`）。
URL のパラメータで渡すと、既に開いているタブを再利用するときにページが読み直されるため使わない。

### ms_since_last_selection / ms_since_last_popup

コンテンツスクリプトが「最後に文字を選んだ時刻」と「最後にメニューを出した時刻」をセッションストレージ（`SESSION_STORAGE_KEY.SELECTION_ACTIVITY`）に書く（1秒に1回まで、`services/selectionActivity.ts`）。
設定画面は、開いた時点からの差だけを送る。10分より前のものは送らない。

### search_host / host_scope

`search_host` は検索URLのホストを、全言語の初期コマンドのホストと、よく使われる公開サービスのリストに照らした結果。リストにないホストは `other` として送り、ホストそのものは送らない。
`host_scope` は `own_default`（自分の表示言語の初期メニューにある） / `other_locale_default`（別の言語の初期メニューにだけある） / `not_default` / `none`（検索以外）。

## プライバシー

- 入力した内容（検索URL、タイトル、プロンプト）、選んだ文字、ページのURLは送らない
- 送るのは選択肢・件数・時間だけ。すべて「使用状況データ」の設定（`analyticsEnabled`）に従う
- `command_id` は初期コマンドの固定IDのときだけ送る
- 国や位置は送らない（`ui_locale` は Chrome の表示言語）

## インストール日時

`minutes_since_install` と `is_first_open` のため、インストール時に `LOCAL_STORAGE_KEY.INSTALLED_AT` を保存する。
この版より前にインストールした人には値がないため、`minutes_since_install` は送らず、`is_first_open` は `unknown` になる。
