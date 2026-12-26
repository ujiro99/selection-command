# onboarding_v8：Welcome画面のコピーを「最初の検索」に集中させる

| 項目       | 内容                                                         |
| ---------- | ------------------------------------------------------------ |
| 実験ID     | `onboarding_v8`                                              |
| バリアント | 対照：`C`（現行）／ 処置：`H`（Welcome画面の文言だけを変更） |
| 状態       | 準備中（リリース待ち）                                       |
| 期間       | リリース日 〜（予定：約5週間）                               |
| 対象PR     | #689                                                         |
| 担当       | ujiro99                                                      |

## 1. 仮説（ジャベリンボード）

- **顧客の仮説：** Chrome Web Storeから入れた直後の新規ユーザー。オンボーディングのタブが開いた時点では、まだ何ができる拡張なのかをはっきりつかんでいない。
- **課題の仮説：** Welcome画面は「インストールありがとうございます」「さっそく、3つの人気機能を使ってみましょう！」と言うだけで、最初に何をすればよいか・それで何ができるかを伝えていない。そのため続くStep 1を「今やる価値があること」と受け取らず、見本カードに触れないまま離れている。
- **解決策：** Welcome画面の文言を、Step 1で行う最初の操作（テキストを選ぶ）と、その場で得られること（ワンクリックで検索）だけに絞る。

  |           | 見出し                               | 2行目                                       |
  | --------- | ------------------------------------ | ------------------------------------------- |
  | C（現行） | インストールありがとうございます     | さっそく、3つの人気機能を使ってみましょう！ |
  | H         | テキストを選んで、ワンクリックで検索 | このページですぐに試せます                  |

  タイミング（2.2秒で自動で進む）、レイアウト、Step 1以降はCと同じ。

  文言を決めるときの方針：

  - 2.2秒で読み切れる短さにする。
  - AIなど、Step 1で試さない機能には触れない。
  - 「1分ほど」のような所要時間は、実測で確かめていないので書かない。

- **最もリスクの高い前提：** Welcome画面の文言が、そのあとのStep 1での行動に影響する。Welcome画面はほぼ全員が自動で通過していて（クリックで閉じる人は約7%）、読まれていない可能性がある。
- **予想：** Hの方が、Step 1ですぐ離れる人（10秒以内）が減り、Step 1の選択率が上がる。

## 2. 検証方法

- **方法：** A/Bテスト（50:50）。配分は `experiments.json` の `onboarding_v8`。
- **主要な指標：** Welcome通過後のStep 1のテキスト選択率（`welcome_done` に到達した人のうち `search_selection` に到達した割合）
- **補助の指標：**
  - Step 1を何もせず（カードに触れず、選択もせず）10秒以内に離れた割合
  - Step 1の実行率、完了率
  - インストールから24時間以内に普段のページでコマンドを実行した割合
- **成功基準：** 主要な指標でHがCより15ポイント以上高い。
- **必要な人数と期間：** 各群約170人。今の流入（オンボーディング開始が週60〜70人ほど）で約5週間。15ポイントより小さい差は、この人数では見分けられない。
- **やめる条件：** Hの24時間以内のアンインストール率が、Cより明らかに高い（10ポイント以上）。

## 3. 実験前の基準値

自動操作の疑いがあるインストールは除く。集計日：2026-12-26。

| 指標                                                                                 | 値               | 出典・期間                      |
| ------------------------------------------------------------------------------------ | ---------------- | ------------------------------- |
| Welcome画面の通過率                                                                  | 99%（v6では86%） | v7、2026-12-18〜12-25           |
| Welcome通過後のStep 1の選択率                                                        | 41%              | v6+v7、2026-11-25〜12-25        |
| 開始した人のうち、Step 1を何もせずに離れた割合                                       | 51%              | v7                              |
| └ そのうち10秒以内に離れた割合                                                       | 33%              | v7                              |
| └ そのうち2分以上開いたままにした割合                                                | 38%              | v7                              |
| Step 1を実行した人の完了率                                                           | 56%              | v6+v7                           |
| Step 1の選択率（言語別：日本語／英語／その他）                                       | 30%／32%／54%    | v6+v7（その他は人数が少ない）   |
| インストール後、普段のページで初めてコマンドを実行した割合（1時間／24時間／7日以内） | 15%／19%／27%    | 2026-11-25〜12-18のインストール |

v2からv7まで背景や演出を変えてきたが、Step 1の選択率はどの版でも3割前後で大きく動いていない（[board.md](./board.md)）。

## 4. 結果

| 指標                           | 対照（C） | 処置（H） | 差  |
| ------------------------------ | --------- | --------- | --- |
| 開始した人数（目安）           |           |           |     |
| Welcome通過後のStep 1の選択率  |           |           |     |
| 10秒以内に何もせず離れた割合   |           |           |     |
| Step 1の実行率                 |           |           |     |
| 完了率                         |           |           |     |
| 24時間以内の初回コマンド実行率 |           |           |     |

## 5. 学びと判断

- **判断：**
- **学び：**
- **次の一手：** 差が出なければ、Welcome画面は行動を左右していないと見て、Step 1そのもの（見本カード、操作の見せ方）か、Welcome画面をなくしてStep 1にまとめる案を検討する。

## 6. 再現用の情報

- バリアントの定義：`packages/extension/src/components/onboarding/onboardingVariantUi.ts`（`copy: "thanks" | "value"`）
- 文言：`onboarding_welcomeValueMessage`、`onboarding_welcomeValueIntroduction`（`packages/extension/public/_locales/*/messages.json`）
- 集計：Hub の BigQuery ビュー `hub_analytics.v_onboarding_funnel_by_client`（定義は selection-command-hub の `docs/bigquery-views/`）

```sql
-- Primary and secondary metrics per variant
SELECT
  variant,
  COUNT(*) AS started,
  COUNTIF(welcome_done_ts IS NOT NULL) AS welcome_done,
  SAFE_DIVIDE(
    COUNTIF(welcome_done_ts IS NOT NULL AND search_selection_ts IS NOT NULL),
    COUNTIF(welcome_done_ts IS NOT NULL)) AS step1_selection_rate_after_welcome,
  SAFE_DIVIDE(
    COUNTIF(leave_step = 'search' AND leave_phase = 'explain'
      AND leave_target_interacted IS FALSE AND leave_text_selected IS FALSE
      AND leave_step_seconds < 10),
    COUNT(*)) AS left_step1_idle_within_10s_rate,
  SAFE_DIVIDE(COUNTIF(search_execute_ts IS NOT NULL), COUNT(*)) AS step1_execute_rate,
  SAFE_DIVIDE(COUNTIF(complete_ts IS NOT NULL), COUNT(*)) AS complete_rate
FROM `hub_analytics.v_onboarding_funnel_by_client`
WHERE experiment_id = 'onboarding_v8'
  AND NOT is_suspected_automation
GROUP BY variant
```

24時間以内の初回コマンド実行率とアンインストール率は `hub_analytics.v_retention_by_version_variant` の `first_command_24h_rate`、`uninstall_rate_24h` を使う。
