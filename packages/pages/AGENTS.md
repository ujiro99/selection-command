# CLAUDE.md

This file provides guidance to AI Agent when working with code in this repository.

このファイルは、このリポジトリのコードを扱う際にAI Agentに対するガイダンスを提供します。

## 基本ルール

- **チャットの言語**: チャットの回答、ソースコード以外のドキュメント内の記述は日本語で行うこと
- **コードのスタイル**: TypeScriptのコーディング規約に従うこと。特に、変数名、関数名はキャメルケースを使用し、クラス名はパスカルケースを使用する。
- **コード内の言語**: コード内のコメントは英語で記述すること。
- **コードの品質**: コードは読みやすく、保守しやすいように書くこと。コメントは必要な箇所へ記載し、複雑なロジックには説明を加える。
- **テキストのエンコーディング**: UTF-8を使用すること。

## このパッケージの役割

`packages/pages` は、かつて Selection Command のコマンド共有・発見プラットフォーム
（Next.js 15 フル機能アプリ）でしたが、そのアプリケーションは新しいリポジトリ
（https://github.com/ujiro99/selection-command-hub、selection-command.com へデプロイ）に移行しました。

このパッケージは、以下の5つの責務を担います。
（このほか、デプロイ時に `packages/video` の動画プレビューが `/videos/` に追加される。後述）

1. **ai-services.json の静的ホスティング**
   - `public/data/ai-services.json` を GitHub Pages で静的配信する
   - Extension の AiPrompt コマンドが以下の2通りで参照する
     - ビルド時: `packages/extension/vite.config.ts` 等が
       `fs.readFileSync("../pages/public/data/ai-services.json")` で直接読み込む
     - 実行時: `packages/extension/src/services/aiPrompt.ts` が
       `${HUB_URL}/data/ai-services.json` に fetch する
   - このファイルを変更・削除する際は、必ず Extension 側のこれら2箇所への
     影響を確認すること

2. **experiments.json の静的ホスティング（ABテスト配信制御）**
   - `public/data/experiments.json` を GitHub Pages で静的配信する
   - Extension が実行時に `${HUB_URL}/data/experiments.json` へ fetch し、
     ABテストの variant 配分比率を決定する
     （`packages/extension/src/services/experiments/experimentConfig.ts`）
   - このファイルを編集して pages をデプロイするだけで、Chrome Web Store への
     再申請なしに配分比率の変更・実験の停止（`enabled: false`）ができる
   - 形式:
     ```json
     {
       "<experiment_id>": { "enabled": true, "allocation": 0.5 }
     }
     ```
     `allocation` は treatment 側の variant（現在の `onboarding_v5` では variant E。対照群は variant C）に
     割り当てるユーザーの比率（0..1）
   - Extension 側には pages 障害時用のフォールバック値が
     `packages/extension/src/services/experiments/experimentConfig.ts` の
     `DEFAULT_CONFIGS` に定義されている。配分比率を恒久的に変更する場合は、
     こちらも合わせて更新しないと pages 障害時だけ古い比率で割り当てられる

3. **banners.json の静的ホスティング（設定画面のバナー配信）**
   - `public/data/banners.json` を GitHub Pages で静的配信する（#656）
   - Extension の設定画面が開かれるたびに `${HUB_URL}/data/banners.json` を fetch し、
     条件に合うバナーを表示する（`packages/extension/src/services/banner.ts`）。
     取得に失敗したときは前回取得した内容を使う
   - Product Hunt への投稿などの告知を、Chrome Web Store への再申請なしに出せる
   - 形式（検証ロジックは `packages/shared/src/utils/banner.ts`）:
     ```jsonc
     {
       "banners": [
         {
           "id": "producthunt-2026-12", // 一意。計測（banner_*イベントのevent_label）と「閉じた」記録に使う
           "enabled": true,
           "startAt": "2026-12-20T08:01:00Z", // 任意。この時刻から表示
           "endAt": "2026-12-21T08:00:00Z", // 任意。この時刻で非表示
           "anchor": "#commands", // 表示位置の基準要素の CSS セレクタ
           "placement": "top-end", // 任意。floating-ui の placement か "cover"（既定 bottom）
           "offset": { "x": 0, "y": -8 }, // 任意。placement 後のずらし量（px）
           "width": 300, // 任意。バナーの幅（px、既定 300）
           "dismissible": true, // 任意。閉じるボタン（既定 true）。閉じた id は二度と表示しない
           "minVersion": "1.6.0", // 任意。対象とする Extension のバージョン範囲（x.y.z）
           "maxVersion": "1.6.9",
           "content": {
             "en": {
               "image": "/banners/ph-en.png",
               "imageDark": "/banners/ph-en-dark.png",
               "url": "https://...",
               "alt": "...",
             },
             "ja": {
               "image": "/banners/ph-ja.png",
               "url": "https://...",
               "alt": "...",
             },
           },
         },
       ],
     }
     ```
   - `content` は言語ごと。`en` は必須で、UI 言語に合うものがなければ `en` を表示する
     （`ja-JP` → `ja`、`pt-PT` → `pt-BR` のように言語部分だけでも一致を探す）
   - `image` / `imageDark` は **`public/banners/` に置いた画像のパスのみ**（`/banners/xxx.png` の形）。
     外部 URL・`..`・クエリなどを含むものは Extension 側で拒否され、その言語（`en` なら
     バナー全体）が表示されない。`url` は https のみ。クリック時に UTM（`utm_campaign` = `id`）が付く
   - `src/data/__tests__/banners.test.ts` が、全バナーが検証を通り画像ファイルが存在することをチェックする
   - `anchor` は Extension の設定画面の DOM に依存する。右カラムの Hub バナー（`#hubBanner`）や、
     `section#startupMethod`, `#commands`, `#linkCommand`, `#windowSettings`, `#pageRules` などの id が使える。
     アンカーに重ねて表示したいときは `placement: "cover"` にする（アンカーの左上に合わせて重なり、
     画像の高さに依存しないので読み込み前後で位置がずれない）。DOM が変わる版を
     またぐ場合は `minVersion` / `maxVersion` で対象を絞ること

4. **e2e テスト用ページの配信**
   - `src/app/[lang]/test/page.tsx`（`/en/test` など）は、Extension の
     Playwright e2e テストが実際にデプロイされたページにアクセスして
     動作確認するためのテストページ
   - `packages/extension/e2e/pages/TestPage.ts` がこのページの URL を
     ハードコードしており、複数の spec ファイルから利用されている
   - このページ配下のコンポーネント（Header/Footer/LocaleSelector など）は、App Router のレイアウト要件を満たすために
     最小限残っているだけで、機能的な意味は薄い

5. **Chrome Web Store 用プロモーション画像の作成**
   - `src/app/[lang]/store-image/[slide]/page.tsx` は、Chrome Web Store に登録する画像を
     HTML/CSS で描画するためのページ。`[lang]` は `src/features/locale` の14言語
     - スクリーンショット（1280x800）: `/ja/store-image/1` 〜 `/ja/store-image/5`
     - 小プロモーションタイル（440x280）: `/ja/store-image/promo`
     - マーキープロモーションタイル（1400x560）: `/ja/store-image/marquee`
   - `/{lang}/store-image` は全スライドを書き出しサイズの 50%（スクリーンショットはストアのプレビューと
     同じ 640x400）で並べる一覧ページ。各スライドの「Export」ボタン、または「Export all」で
     PNG を書き出せる（html-to-image を使用。開発インジケーターは写り込まない）。
     右下の LocaleSelector で言語を切り替えられる
   - 書き出しファイル名は、スクリーンショットは `ja_01_hero.png` のように言語コードが先頭に付く。
     プロモーションタイルは全言語共通（`shared: true`）のため `promo.png` / `marquee.png` と
     言語コードが付かず、どの言語ページから書き出しても同じファイルになる
   - スライドの中身は `src/app/[lang]/store-image/_slides/`、共通部品は `_components/parts.tsx`。
     スライドの追加・並べ替え・書き出しファイル名・書き出しサイズ（`size`、省略時は 1280x800）は
     `_slides/index.ts` の `SLIDES` で管理する。プロモーションタイルの描画サイズは
     `promo.module.css` の `.small` / `.marquee` でも指定しているため、変えるときは両方を揃える
   - コピーは各言語の辞書ファイル（`src/features/locale/*.ts`）の `storeImage` に書く。
     スライドは `t`（その言語の `storeImage`）を props で受け取る。
     例外として、プロモーションタイル（`_slides/PromoTile.tsx`）は全言語共通の英語アートワークのため、
     コピーを TSX に直接書く
   - コピー（バッジ・見出し・サブコピー）は `CopyBlock` に入れて flex で縦に積み、
     絶対座標で 1 行ずつ置かない。訳文の行数が変わっても余白が保たれる。
     コピーの下に UI を置くスライドは `CopyBlock` をフローに置き（`position: "relative"`）、
     UI は `Scene` の中にコピー下端からの座標で置く
   - `Headline` は `maxWidth` を超えると `Fit` が `zoom` で縮小する（レイアウト上の高さも縮む）。
     `Sub` は縮小せず `maxWidth` で折り返す（日本語は文節単位、`text-wrap: balance`）ので、
     文字サイズは全言語で揃う
   - 言語ごとのフォントは `store.module.css` の `.canvas:lang(...)` で指定する
     （ヒラギノは中国語・韓国語・ヒンディー語の字形が合わず、ロシア語は全角幅になるため）
   - 設定画面のスクリーンショットは、日本語は日本語 UI、それ以外の言語は英語 UI を使う
   - 製品 UI は作り直さず、実際のスクリーンショット（`public/store-image/screenshots/`）を
     切り抜き・拡大して使う。UI が変わったらスクリーンショットを差し替える
   - デザイン方針は `.claude/skills/chrome-store-screenshots` の Design rules に従う
     （隣り合うスライドでレイアウト・背景色を変える、1枚1メッセージ、機能一覧を載せない 等）
   - dev サーバー起動中に `yarn build` すると `.next` が上書きされて dev サーバーが 500 を返すため、
     dev サーバーを止めてからビルドすること
   - 日本語フォントはシステムフォント（ヒラギノ角ゴ等）に依存するため、macOS での書き出しを前提とする
   - `noindex` を指定している。Header/Footer は `src/app/[lang]/(site)/layout.tsx`（route group）にあり、
     store-image には適用されない
   - ストアの掲載文のうち、タイトルと概要は拡張機能の `_locales/<言語>/messages.json`（`extName`・`extDescription`）、
     説明は `store-listing/<言語コード>/description.txt` に置く。変更の手順と文字数の上限は `store-listing/README.md` を参照

6. **ブランドアセット（アイコン・ロゴ）の作成**
   - `src/app/branding/page.tsx`（`/branding`）は、拡張機能のアイコンやマークを調整・書き出す開発者用ページ。
     全言語共通のため `[lang]` の外に置き、LocaleSelector も出さない。`noindex` を指定している
   - アセットの形状・ブランドカラー（`COLORS`）・調整値の初期値（`DEFAULT_TUNING`）は
     `packages/shared/src/branding/assets.ts` で定義し、`@shared/branding` から読み込む（`packages/video` の動画とも共有）。
     SVG は要素ツリーとして持ち、プレビュー（インライン SVG）と書き出し（SVG / PNG）で同じツリーを使う
   - 暗い背景のグラデーション（夜空→明け方）の色は `packages/shared/src/branding/color.ts` の `SKY`。
     プロモーションタイルと動画の章タイトル・エンドカードで使う
   - 「Adjustments」で線の太さ・余白・シェブロンの間隔などを調整でき、プレビューと書き出しの両方に反映される。
     確定した値は `DEFAULT_TUNING` に書き戻す
   - ブランドの書体は DM Sans（`src/features/branding/fonts.ts`）。Logo と store-image のコピーで使う
   - store-image の配色は `src/app/[lang]/store-image/_components/palette.ts` で `COLORS` から派生させる。
     色を直書きせず、パレットまたはその CSS 変数を使う
   - 書き出しは Chrome での利用を前提とする（Safari での PNG 書き出しや、Export all でブラウザに
     ブロックされたダウンロードの検出には対応しない）

### 補足: 動画プレビュー（`/videos/`）

- `pages.yml` は、Next.js のビルド結果に `video-previews` ブランチの中身を `out/videos/` として加えてからデプロイする
- `video-previews` ブランチは `packages/video` の CI（`video-preview.yml`）が更新する。Next.js のアプリには `/videos` のルートを作らないこと（静的ファイルと衝突する）
- 詳細は `packages/video/README.md` の「プレビュー（GitHub Pages）」を参照

## 開発コマンド

- `yarn dev` - Next.js開発サーバーの開始（Turbopack使用）
- `yarn build` - プロダクションビルド（GitHub Pages 用の静的エクスポート）
- `yarn start` - プロダクションサーバーの開始
- `yarn lint` - ESLintによるコード品質チェック
- `yarn test` / `test:run` / `test:coverage` - Vitest

## プロジェクト構造

- `public/data/ai-services.json` - Extension が参照するデータファイル
- `public/data/experiments.json` - Extension のABテスト配分設定
- `public/data/banners.json` / `public/banners/` - Extension の設定画面に配信するバナーの設定と画像
- `src/app/[lang]/(site)/test/` - e2e テストページ本体（`page.tsx`, `QuillWrapper.tsx`）。URL は `/{lang}/test` のまま
- `src/app/[lang]/(site)/layout.tsx` - テストページ用の Header/Footer
- `src/app/[lang]/store-image/` - Chrome Web Store 用画像ページ（`/{lang}/store-image/1`〜`5`、`promo`、`marquee` と一覧）
- `src/app/branding/` - ブランドアセットのページ（`/branding`）
- `src/features/branding/fonts.ts` - ブランドの書体（DM Sans）の読み込み。アセットの定義は `packages/shared/src/branding/`
- `src/components/Logo.tsx` - ロゴ（ブランドマーク + ワードマーク。store-image と branding で使用）
- `src/components/BrandMark.tsx` - ブランドアセットをインライン SVG で描画する部品
- `src/app/[lang]/layout.tsx`, `src/app/layout.tsx` - App Router の必須レイアウト（言語の静的パラメータ、LanguageProvider を保持）
- `src/features/locale/` - 14言語分の辞書ファイル（layout.tsx が
  無条件にバレルインポートするため削除できない）
- `src/components/MovedNotice.tsx` - ルートページと 404 ページで共有する移転案内
- `src/lib/utils.ts` - 共通ユーティリティ（`@shared` からの re-export 等）
- `src/app/globals.css` + 各 `*.module.css` - スタイル（素の CSS のみ。下記参照）

## 削除済みの機能

コマンド共有・検索・タグ・多言語ページ（privacy/terms/cookie）・
Google Analytics 連携・お問い合わせフォーム等は、全て新リポジトリ
（selection-command-hub）に移行済みで、このパッケージには存在しない。
関連する `commands.json`, `tags.json`, `searchUrls.json`, `pageActionIds.json`
等のデータファイルおよび生成スクリプト（旧 `scripts/update-tags.mjs` 等）も
削除済み。Footer 内の法的ページへのリンクも、対応するページの
削除に合わせて除去している。

## 開発時の注意事項

- コマンド共有プラットフォームとしての機能拡張は新リポジトリ（selection-command-hub）側で行うこと
- `public/data/ai-services.json` を編集する場合は、Extension 側
  （vite.config.ts の `__AI_SERVICES_JSON__` define、aiPrompt.ts の fetch）が
  壊れないことを確認すること
- `src/app/[lang]/test/page.tsx` を変更する場合は、`packages/extension/e2e/` の
  対応する spec が壊れないことを確認すること（本番反映後の e2e 実行で最終確認）
  - デプロイ前の確認は、`yarn build` した `out/` をローカルで配信し、
    `E2E_HUB_BASE_URL` を指定して extension の e2e を実行する
    （例: `python3 -m http.server 3100 -d packages/pages/out` →
    `E2E_HUB_BASE_URL=http://localhost:3100 yarn test:e2e`）。
    `ujiro99.github.io` へのリクエストがローカルへ転送される
    （`packages/extension/e2e/utils/hubRoute.ts`）。ただし拡張機能が自ら開く
    ウィンドウ（PageAction の録画画面など）は転送できず、デプロイ済みのページが表示される
- スタイリングは素の CSS（`globals.css` と CSS Modules）のみで行う。
  Tailwind CSS や shadcn/ui などの CSS フレームワーク・UI ライブラリは導入しない
  （テストページと設定値のホスティングのみが目的で、導入するメリットがないため）
- テストページの DOM 構造（見出し、`data-testid`、`placeholder`、文言など）は
  e2e が参照しているため、スタイル変更時も維持すること
