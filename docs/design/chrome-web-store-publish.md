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
- 実装: `packages/extension/scripts/publish-store.ts`（CLI）、`packages/extension/src/services/chromeWebStore/`（API 呼び出し・認証・手順）
- 掲載情報（説明文・スクリーンショットなど）は API では変更できない。従来どおりダッシュボードで編集する

## 2. 処理の流れ

```mermaid
sequenceDiagram
  participant C as yarn release:store
  participant G as Google OAuth
  participant S as Chrome Web Store API
  C->>C: 認証情報・manifest.json と package.json の版を確認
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
- `manifest.json` と `package.json` の `version` が違う
- ストアで公開中（または承認済みで保留中）の版以下のバージョン
- 前の版が審査中（`PENDING_REVIEW`）。審査を待つか、ダッシュボードで提出を取り消す
- アイテムがポリシー違反で削除されている
- `--build` 時、リリースビルドに必要な環境変数（`EXTENSION_KEY` `VITE_MEASUREMENT_ID` `VITE_API_SECRET` `VITE_SENTRY_DSN`）が無い。無いままビルドすると、計測・Sentry・拡張機能 ID の固定が抜けたパッケージが公開されるため。意図して省く場合は `--allow-missing-build-env`

アップロードする zip の中の `manifest.json` の版も、ローカルの版と一致するかを確かめる（`--zip` で別の版の zip を渡したときに止まる）。`manifest.json` に `key`（ビルド時の `EXTENSION_KEY`）があれば、そこから計算した拡張機能 ID が `CWS_EXTENSION_ID` と一致するかも確かめる。ストアは更新するアイテムと合わない key の zip を拒むため。`--build` のときは、ビルドの前に `EXTENSION_KEY` でも同じことを確かめる。アップロード後、ストアが読み取った版が返ってきてローカルの版と違う場合も提出しない。

アクセストークンはビルドと確認プロンプトの後に取り直す（取得から1時間で失効するため）。`CWS_ACCESS_TOKEN` で渡した場合は取り直せないので、ビルドを挟むときは期限に注意する。

## 3. オプション

| オプション                  | 内容                                                                                           |
| --------------------------- | ---------------------------------------------------------------------------------------------- |
| `--check`                   | 確認だけ行う。`--build` と併用するとビルド用の環境変数も確認する                               |
| `--build`                   | アップロード前に `yarn build` と `yarn zip` を実行（`release:store`）                          |
| `--zip=<path>`              | `build/*_<版>.zip` の代わりに指定した zip をアップロード（相対パスは yarn を実行した場所から） |
| `--upload-only`             | アップロードだけ行い、審査には提出しない（ダッシュボードで提出する）                           |
| `--staged`                  | 承認後すぐに公開せず保留する（`STAGED_PUBLISH`）                                               |
| `--deploy-percentage=<n>`   | 段階公開の初期割合（0〜100）。7 日間のアクティブユーザーが 1 万人を超えるアイテムのみ          |
| `--skip-review`             | 審査の省略を試みる。審査が必要な変更ならエラーになる                                           |
| `--allow-missing-build-env` | ビルド用の環境変数が無くてもビルドする                                                         |
| `--yes`                     | 確認プロンプトを出さない（端末以外から実行する場合は必須）                                     |

ルートで `yarn release:store --staged` のように付けると、そのまま渡る。

### GitHub Release の zip を公開する場合

タグの push で作られた zip（`release.yml` がシークレット入りでビルドしたもの）をそのまま公開できる。
ローカルにビルド用のシークレットを置かなくてよく、GitHub Release とストアの中身が一致する。

```bash
gh release download v1.6.0 -p '*.zip' -D packages/extension/build
yarn publish:store
```

## 4. 認証情報の設定

環境変数、または `packages/extension/.env.production.local`（git 管理外）に書く。
スクリプトは本番ビルドと同じ `.env` 系のファイル（`.env` `.env.local` `.env.production` `.env.production.local`）と環境変数を読み、認証には `CWS_` で始まる値を使う（`--build` 時はビルド用の値の有無も確かめる）。

```bash
# packages/extension/.env.production.local
CWS_PUBLISHER_ID=...
CWS_EXTENSION_ID=...

# 認証は次のいずれか 1 つ（上から優先）
CWS_ACCESS_TOKEN=...                   # (c) 取得済みのアクセストークン
CWS_SERVICE_ACCOUNT_KEY_FILE=...       # (b) サービスアカウントの JSON 鍵のパス
CWS_CLIENT_ID=...                      # (a) OAuth クライアント + リフレッシュトークン
CWS_CLIENT_SECRET=...
CWS_REFRESH_TOKEN=...
```

`.env.production` は `.gitignore` に入っていないため、認証情報を書くとコミットされてしまう。`.env.production.local` に書くこと。

### ID の確認場所

- `CWS_PUBLISHER_ID`: デベロッパー ダッシュボードの「Publisher」→「Settings」
- `CWS_EXTENSION_ID`: アイテムの「パッケージ」タブ、または `chrome://extensions`（デベロッパーモード）に出る 32 文字の ID

### (a) OAuth クライアント + リフレッシュトークン

1. Google Cloud Console でプロジェクトを選び、「Chrome Web Store API」を有効にする
2. 「OAuth 同意画面」で「外部」を選び、テストユーザーにアイテムを所有する Google アカウントを追加する
3. 「認証情報」で OAuth クライアント ID（種類: ウェブ アプリケーション）を作り、承認済みのリダイレクト URI に `https://developers.google.com/oauthplayground` を追加する
4. [OAuth 2.0 Playground](https://developers.google.com/oauthplayground) の設定で「Use your own OAuth credentials」にクライアント ID とシークレットを入れる
5. スコープに `https://www.googleapis.com/auth/chromewebstore` を入力して「Authorize APIs」→ アイテムを所有するアカウントでログイン
6. 「Exchange authorization code for tokens」でリフレッシュトークンを得る

同意画面が「テスト」のままだと、リフレッシュトークンは 7 日で失効する。継続して使う場合は同意画面を「本番」に公開するか、(b) を使う。

### (b) サービスアカウント

1. 同じ Google Cloud プロジェクトでサービスアカウントを作る（ロールの付与は不要）
2. デベロッパー ダッシュボードの「Account」にサービスアカウントのメールアドレスを追加する（1 パブリッシャーにつき 1 つまで）
3. JSON 鍵を作成し、リポジトリの外（または `cws-service-account*.json` の名前。git 管理外）に置いて、そのパスを `CWS_SERVICE_ACCOUNT_KEY_FILE` に設定する。相対パスは `packages/extension/` からの位置

鍵ファイルを作りたくない場合は、gcloud でサービスアカウントになりすまして取得したトークンを (c) で渡せる。

```bash
CWS_ACCESS_TOKEN=$(gcloud auth print-access-token \
  --impersonate-service-account=SERVICE_ACCOUNT_EMAIL \
  --scopes=https://www.googleapis.com/auth/chromewebstore) yarn release:store
```

## 5. 注意

- 公開時の公開範囲（公開・限定公開など）はダッシュボードの設定に従う。ダッシュボードで公開範囲を変えた後は、一度ダッシュボードから手動で公開しないと API からの公開が通らない
- Sentry へのソースマップ送信は、`release.yml` と同じく `UPLOAD_SOURCEMAP_TO_SENTRY=true` と `SENTRY_AUTH_TOKEN` をシェルの環境変数で渡したときだけ行われる
- 審査の結果はダッシュボードとメールで確認する。`yarn publish:store --check` でも現在の状態を表示できる

## 6. 参考

- [Use the Chrome Web Store API](https://developer.chrome.com/docs/webstore/using-api)
- [Use a service account with the Chrome Web Store API](https://developer.chrome.com/docs/webstore/service-accounts)
- [publishers.items.publish（v2）](https://developer.chrome.com/docs/webstore/api/reference/rest/v2/publishers.items/publish)
