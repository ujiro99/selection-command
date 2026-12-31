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
| `option_screen_opened` | 変更 | 設定画面を読み込んだとき。既に開いているタブを前面に出しただけのときは、開いているページが経路の記録の変化を受けて送る | `open_source`, `tab_reused`, `is_first_open`, `minutes_since_install`, `ui_locale`, `default_set`, `ms_since_last_selection`, `ms_since_last_popup` |
| `option_section_view` | 新規 | 各セクションが画面の中央の帯（上下40%を除いた範囲）に1秒以上かかったとき。1回の表示でセクションごとに1回 | `section`, `via`（`scroll` / `toc`）, `ms_since_open` |
| `open_dialog` | 変更 | コマンドの種類選び（`event_label=command_type`）・編集ダイアログを開いたとき | `is_new`, `command_type` |
| `command_add_abandon` | 新規 | 新しいコマンドを保存せずに種類選び・編集ダイアログを閉じたとき | `stage`（`type_select` / `edit`）, `command_type`, `ms_in_dialog`, `filled_count`, `had_error`, `close_by`, `assist_used` |
| `command_save_error` | 新規 | 保存ボタンで入力チェックに引っかかったとき | `command_type`, `field`, `reason` |
| `command_create_*` | 変更 | コマンドを保存したとき | `search_host`, `host_scope`, `ai_service`, `assist_used` |
| `command_remove` | 変更 | コマンドを削除したとき | `source_type`, `command_id`（初期コマンドのときだけ）, `minutes_since_install` |
| `option_setting_change` | 新規 | ユーザーが設定を変えたとき（フォームの change と、表示位置・速度のエディタからの変更）。設定ごとに1回、3秒落ち着いた値 | `setting`, `value`（選択肢と真偽値だけ） |
| `option_screen_leave` | 新規 | 設定画面を閉じたとき（`pagehide`） | `open_source`, `ms_open`, `ms_visible`, `sections_viewed`, `last_section`, `max_scroll_pct`, `commands_added`, `commands_removed`, `settings_changed`, `dialog_open`, `last_action` |

### open_source

`toolbar_icon` / `onboarding_complete` / `menu_item` / `hover_card` / `add_page_rule` / `hub` / `hub_edit` / `direct`（再読み込みや `chrome://extensions` から）。

開く側がセッションストレージ（`SESSION_STORAGE_KEY.OPTION_OPEN_SOURCE`）に `{ source, at }` を書き、設定画面が読み込み時に10秒以内のものを読んで消す（`services/optionOpenSource/`）。
アイコン・メニュー・Hub・オンボーディング完了画面など、どの経路も service worker の `openOptionPageFrom()` で開く。ページは読み込み時に記録を読んで消す。開いたままのページは記録の変化を見ていて、1秒待っても記録が残っていれば（そのタブが読み込み直されていなければ）読んで消し、`tab_reused=true` で送る。開けなかったときは service worker が記録を消す。
URL のパラメータで渡すと、既に開いているタブを再利用するときにページが読み直されるため使わない。

### ms_since_last_selection / ms_since_last_popup

コンテンツスクリプトが「最後に文字を選んだ時刻」と「最後にメニューを出した時刻」をセッションストレージ（`SESSION_STORAGE_KEY.LAST_SELECTED_AT` / `LAST_MENU_SHOWN_AT`、種類ごとに別のキー）に書く（書き込みのたびに service worker が起きるため、種類ごとに10秒に1回まで。`services/selectionActivity.ts`）。
設定画面は、開いた時点からの差だけを送る。10分より前のものは送らない。

### search_host / host_scope

`search_host` は検索URLのホストを、全言語の初期コマンドのホストと、よく使われる公開サービスのリストに照らした結果。リストにないホストは `other` として送り、ホストそのものは送らない。
`host_scope` は初期メニューのホストと完全一致で判定する（google.com の初期コマンドがあっても translate.google.com は含まない）。`own_default`（自分の表示言語の初期メニューにある） / `other_locale_default`（別の言語の初期メニューにだけある） / `not_default` / `none`（検索以外）。

### option_screen_leave の補足

- `last_section` は閉じたときに見ていたセクション（前に見たセクションに戻った場合も含む）
- `max_scroll_pct` はスクロールしたときだけ測る（25%刻み）。スクロールしなければ0

## プライバシー

- 入力した内容（検索URL、タイトル、プロンプト）、選んだ文字、ページのURLは送らない
- 送るのは選択肢・件数・時間だけ。すべて「使用状況データ」の設定（`analyticsEnabled`）に従う
- `command_id` は初期コマンドの固定IDのときだけ送る
- 国や位置は送らない（`ui_locale` は Chrome の表示言語）

## インストール日時

`minutes_since_install` と `is_first_open` のため、インストール時に `LOCAL_STORAGE_KEY.INSTALLED_AT` を保存する。
この版より前にインストールした人には値がないため、`minutes_since_install` は送らず、`is_first_open` は `unknown` になる。
