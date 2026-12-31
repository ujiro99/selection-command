# Chrome Web Store への公開コマンド

> 本書は AI（Claude Code）による記載。

## 1. 概要

ビルドから Chrome Web Store へのアップロード、審査への提出までを 1 つのコマンドで行う。
審査に通ると自動で公開される（`--staged` を付けた場合は承認後に保留し、ダッシュボードから公開する）。

```bash
yarn release:store            # ビルド → zip → アップロード → 審査に提出
yarn publish:store            # 作成済みの zip をアップロード → 審査に提出
yarn publish:store --check    # 認証・ストアの状態・バージョンの確認だけ（何もアップロードしない）
```

- 使う API: Chrome Web Store API v2（`fetchStatus` / `media.upload` / `publish`）
- 実装: `packages/extension/scripts/publish-store.ts`（CLI）、`packages/extension/scripts/chromeWebStore/`（API 呼び出し・認証・手順）
- 掲載情報（説明文・スクリーンショットなど）は API では変更できない。従来どおりダッシュボードで編集する

## 2. 処理の流れ

```mermaid
sequenceDiagram
  participant C as yarn release:store
  participant G as Google OAuth
  participant S as Chrome Web Store API
  C->>C: 認証情報・package.json の版を確認
  C->>G: アクセストークン取得
  C->>S: fetchStatus（公開中・審査中の版を確認）
  C->>C: 確認プロンプト（--yes で省略）
  C->>C: yarn build → yarn zip（--build 時のみ）
  C->>S: upload（build/*_<版>.zip）
  C->>S: fetchStatus（処理中ならポーリング）
  C->>S: publish（審査に提出）
```

ビルドの前に次を確認し、該当すれば何もせず終了する（ビルドに時間をかけてから失敗しないように）。

- 認証情報・`CWS_PUBLISHER_ID`・`CWS_EXTENSION_ID` が無い
- `packages/extension/package.json` に `version` が無い
- ストアで公開中（または承認済みで保留中）の版以下のバージョン
- 前の版が審査中（`PENDING_REVIEW`）。審査を待つか、ダッシュボードで提出を取り消す
- アイテムがポリシー違反で削除されている
- `--build` 時、リリースビルドに必要な環境変数（`EXTENSION_KEY` `VITE_MEASUREMENT_ID` `VITE_API_SECRET` `VITE_SENTRY_DSN` `SENTRY_AUTH_TOKEN`）が無い。無いままビルドすると、計測・Sentry（とそのソースマップ）・拡張機能 ID の固定が抜けたパッケージが公開されるため。意図して省く場合は `--allow-missing-build-env`

リリースビルドに必要な環境変数の一覧は `packages/extension/scripts/buildEnv.ts` の `BUILD_ENV_KEYS` にある。タグの push で動く `release.yml` も、ビルドの前に `yarn workspace @selection-command/extension check:build-env` で同じ一覧を確かめ、1 つでも空なら足りない変数名をログに出して失敗する（値は出さない）。シークレットが消えたり名前が変わったりしたまま、GitHub Release に zip が載らないようにするため。ビルドに渡すシークレットを増やすときは `BUILD_ENV_KEYS` も直す。

拡張機能の版は `packages/extension/package.json` の `version` だけに書く。`manifest.json` には書かず、ビルド時に `vite.config.ts` が `dist/manifest.json` に入れる。ルートの `package.json`（モノレポ全体）には版を持たない。

アップロードする zip の中の `manifest.json` の版も、ローカルの版（`package.json`）と一致するかを確かめる（`--zip` で別の版の zip を渡したときに止まる）。`manifest.json` の `key`（ビルド時の `EXTENSION_KEY`）から計算した拡張機能 ID が `CWS_EXTENSION_ID` と一致するかも確かめる。`key` が無い zip は、リリース用の環境変数なしでビルドされた（計測や Sentry も抜けている）可能性が高いので止める。意図したものなら `--allow-missing-build-env` を付ける。ストアは更新するアイテムと合わない key の zip を拒むため。`--build` のときは、ビルドの前に `EXTENSION_KEY` でも同じことを確かめる。アップロード後、ストアが読み取った版が返ってきてローカルの版と違う場合も提出しない。

アップロードが非同期になった場合は、`fetchStatus` の `lastAsyncUploadState` が終わるまで待つ（最大 5 分）。この値は過去 24 時間の結果を時刻なしで返すため、アップロード前と同じ結果は、別の状態を挟むか 30 秒続くまで、前回の結果とみなして待つ。

ビルドは `NODE_ENV=production` で行う。スクリプトは vite-node の `--mode production` で動かす（既定の development のままだと、`.env.development` の値や React の開発版がパッケージに入るため）。

アクセストークンはビルドと確認プロンプトの後に取り直す（取得から1時間で失効するため）。

## 3. オプション

| オプション                  | 内容                                                                                              |
| --------------------------- | ------------------------------------------------------------------------------------------------- |
| `--check`                   | 確認だけ行う。`--build` と併用するとビルド用の環境変数も確認する。zip が無ければ zip の確認は省く |
| `--build`                   | アップロード前に `yarn build` と `yarn zip` を実行（`release:store`）                             |
| `--zip=<path>`              | `build/*_<版>.zip` の代わりに指定した zip をアップロード（相対パスは yarn を実行した場所から）    |
| `--upload-only`             | アップロードだけ行い、審査には提出しない（ダッシュボードで提出する）                              |
| `--staged`                  | 承認後すぐに公開せず保留する（`STAGED_PUBLISH`）                                                  |
| `--deploy-percentage=<n>`   | 段階公開の初期割合（0〜100）。7 日間のアクティブユーザーが 1 万人を超えるアイテムのみ             |
| `--skip-review`             | 審査の省略を試みる。審査が必要な変更ならエラーになる                                              |
| `--allow-missing-build-env` | ビルド用の環境変数が無くてもビルドする。`key` の無い zip も受け付ける                             |
| `--yes`                     | 確認プロンプトを出さない（端末以外から実行する場合は必須）                                        |

ルートで `yarn release:store --staged` のように付けると、そのまま渡る。

### GitHub Release の zip を公開する場合

タグの push で作られた zip（`release.yml` がシークレット入りでビルドしたもの）をそのまま公開できる。
ローカルにビルド用のシークレットを置かなくてよく、GitHub Release とストアの中身が一致する。

```bash
gh release download v1.6.0 -p '*.zip' -D packages/extension/build
yarn publish:store
```

## 4. 認証情報の設定

認証にはサービスアカウントを使う。

環境変数、または `packages/extension/.env`（git 管理外）に書く。
スクリプトは本番ビルドと同じ `.env` 系のファイル（`.env` `.env.local` `.env.production` `.env.production.local`）と環境変数を読み（同じ変数は後のファイルほど優先、環境変数が最優先）、認証には `CWS_` で始まる値を使う（`--build` 時はビルド用の値の有無も確かめる）。

```bash
# packages/extension/.env
CWS_PUBLISHER_ID=...
CWS_EXTENSION_ID=...
CWS_SERVICE_ACCOUNT_KEY_FILE=...       # サービスアカウントの JSON 鍵のパス
```

### ID の確認場所

- `CWS_PUBLISHER_ID`: デベロッパー ダッシュボードの「Publisher」→「Settings」
- `CWS_EXTENSION_ID`: アイテムの「パッケージ」タブ、または `chrome://extensions`（デベロッパーモード）に出る 32 文字の ID

### サービスアカウントの作成

1. Google Cloud Console でプロジェクトを選び、「Chrome Web Store API」を有効にする
2. 同じプロジェクトでサービスアカウントを作る（ロールの付与は不要）
3. デベロッパー ダッシュボードの「Account」にサービスアカウントのメールアドレスを追加する（1 パブリッシャーにつき 1 つまで）
4. JSON 鍵を作成し、リポジトリの外（または `cws-service-account*.json` の名前。git 管理外）に置いて、そのパスを `CWS_SERVICE_ACCOUNT_KEY_FILE` に設定する。相対パスは `packages/extension/` からの位置

## 5. 注意

- 公開時の公開範囲（公開・限定公開など）はダッシュボードの設定に従う。ダッシュボードで公開範囲を変えた後は、一度ダッシュボードから手動で公開しないと API からの公開が通らない
- Sentry へのソースマップ送信は、`release.yml` と同じく `UPLOAD_SOURCEMAP_TO_SENTRY=true` と `SENTRY_AUTH_TOKEN` を環境変数（または上記の `.env` 系のファイル）で渡したときだけ行われる。`SENTRY_AUTH_TOKEN` は `--build` 時に必須（無ければ止まる）、`UPLOAD_SOURCEMAP_TO_SENTRY` が無いときは警告だけ出す
- 審査の結果はダッシュボードとメールで確認する。`yarn publish:store --check` でも現在の状態を表示できる

## 6. 参考

- [Use the Chrome Web Store API](https://developer.chrome.com/docs/webstore/using-api)
- [Use a service account with the Chrome Web Store API](https://developer.chrome.com/docs/webstore/service-accounts)
- [publishers.items.publish（v2）](https://developer.chrome.com/docs/webstore/api/reference/rest/v2/publishers.items/publish)
