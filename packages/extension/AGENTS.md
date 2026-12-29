# AGENTS.md

This file provides guidance to AI Agent when working with code in this repository.

このファイルは、このリポジトリのコードを扱う際にAI Agentに対するガイダンスを提供します。

## 基本ルール

- **チャットの言語**: チャットの回答、ソースコード以外のドキュメント内の記述は日本語で行うこと
- **コードのスタイル**: TypeScriptのコーディング規約に従うこと。特に、変数名、関数名はキャメルケースを使用し、クラス名はパスカルケースを使用する。
- **コード内の言語**: コード内のコメントは英語で記述すること。
- **コードの品質**: コードは読みやすく、保守しやすいように書くこと。コメントは必要な箇所へ記載し、複雑なロジックには説明を加える。

## 開発コマンド

- `yarn dev` - Viteを使用した開発モードの開始
- `yarn build` - 拡張機能のビルド（TypeScriptコンパイル + Viteビルドを実行）
- `yarn build:e2e` - E2Eテスト用にビルド（E2Eテスト実行前に必ずこれを実行して最新のビルドを生成すること）。HubのBranch Preview（`https://<branch>-selection-command-hub.siro-cola.workers.dev`）からのコマンド取得の確認にも使う（本番ビルドでは許可されない）
- `yarn lint` - ESLintを実行してコード品質をチェック
- `yarn test` - Vitestを使用したテストの実行
- `yarn test:ui` - VitestのUIモードでテストを実行
- `yarn test:coverage` - テストカバレッジを測定
- `yarn test src/path/to/__tests__/file.test.ts` - 単一テストファイルの実行
- `yarn test:e2e` - playwrightを使用したE2Eテストの実行（外部サイトのテストを除く）
- `yarn test:e2e:external` - 外部サイトに依存するE2Eテスト（`@external`）の実行
- `yarn pretty-quick` - Prettierによるコード整形
- `yarn zip` - ビルドされたdistフォルダから配布可能な拡張機能のzipファイルを作成

## アーキテクチャ概要

これは**Selection Command**と呼ばれるChrome拡張機能（Manifest V3）で、
ユーザーがWebページ上で選択したテキストに対してさまざまなアクションを実行できます。

### 命名ルール: Service Worker とバックグラウンドタブ

「background」が Service Worker と非アクティブタブのどちらを指すのか曖昧にならないよう、以下のルールで命名すること。

- **Service Worker で動作する処理**: `serviceWorker` / `ServiceWorker` を用いる（例: `service_worker.ts`、`services/pageAction/serviceWorker.ts`、`ServiceWorkerData`、`ServiceWorkerCommand`）。`background` や `Bg` という略称は使わない
- **非アクティブタブ（`active: false`）で動作する処理**: `backgroundTab` / `BackgroundTab` と省略せずに記述する（例: `backgroundTabDispatcher.ts`、`BACKGROUND_TAB_POLL`）

### 主要コンポーネント

**Chrome拡張機能の構造:**

- `manifest.json` - 権限、コンテンツスクリプト、Service Workerを定義する拡張機能マニフェスト。`version` は持たず、ビルド時に `package.json` の `version` が入る（`vite.config.ts`）
- `src/service_worker.ts` - 拡張機能のライフサイクルとService Worker側の処理を担うエントリーポイント
- `src/content_script.tsx` - Webページに注入されるメインのコンテンツスクリプト
- `src/options_page.tsx` - 拡張機能のオプション/設定ページ

**コアアーキテクチャ:**

- **Actions** (`src/action/`) - Service Worker からの実行、ポップアップ処理、ページアクション、コマンド実行を含むコア機能モジュール
- **Components** (`src/components/`) - 機能別に整理されたReactコンポーネント:
  - `menu/` - コンテキストメニューとメニューアイテムコンポーネント
  - `option/` - 設定と構成UI
  - `pageAction/` - ページ自動化と記録コンポーネント
  - `result/` - 結果表示とポップアップコンポーネント
  - `ui/` - 再利用可能なUIコンポーネント（Radix UIを使用）
- **Services** (`src/services/`) - 設定管理、ストレージ、分析、ページアクション処理を含むビジネスロジックとユーティリティ
- **Hooks** (`src/hooks/`) - 状態管理とChrome拡張機能APIのためのカスタムReactフック
- **Testing** (`src/test/`) - テスト環境のセットアップとモック設定
  - `setup.ts` - Vitestのセットアップファイル（Chrome拡張機能APIのモック、jsdom環境設定）
  - `**/__tests__/*.test.{ts,tsx}` - コンポーネントとサービスのユニットテスト（テスト対象と同階層の `__tests__/` に配置）
  - `e2e/*.spec.ts` - PlaywrightによるE2Eテスト
  - テスト方針の詳細は [docs/design/test/testing.md](../../docs/design/test/testing.md) を参照

**主要機能:**

- **検索コマンド** - 選択テキストを使用した検索URLの生成と新しいポップアップ|ウィンドウ|タブ|サイドパネルでのオープン
- **AIプロンプト** - 選択テキストをあらかじめ定義したAI用のプロンプトテンプレートに展開し、AIサービスに送信
- **ページアクション** - ブラウザ自動化シーケンスの記録と再生
- **コンテキストメニュー** - 選択したテキストに対する右クリックアクション
- **設定管理** - 構成とユーザー設定のインポート/エクスポート

### 技術スタック

- **フロントエンド**: React 18 with TypeScript
- **ビルドシステム**: Vite with `@crxjs/vite-plugin` for Chrome extension development
- **UIコンポーネント**: Shadcn
- **フォームとバリデーション**: react-hook-form and zod
- **スタイリング**: CSS Modules + Tailwind CSS(ver.4、`@tailwindcss/vite`。テーマは `src/components/global.css` の `@theme` で定義)
- **状態管理**: React hooks with Chrome extension storage APIs
- **テスト**: Vitest with jsdom for unit/integration testing
- **e2eテスト**: Playwright for browser automation testing
- **コード品質**: ESLint for code quality

### プロジェクト構造の注意事項

- メインの拡張機能コードは`src/`内にある
- 拡張機能は`public/_locales/`のロケールファイルによる国際化をサポート
- コンテンツスクリプトのスタイリング分離にShadow DOMを使用
- ページ操作の記録で使うCSSセレクターは`@cypress/unique-selector`で生成（`src/lib/generateSelector.ts`）

### コーディング時の注意事項

- export は必要最低限にすること。
  - どうしてもテストのために export する場合は、`__tests__/` 内のテストコードからのみアクセスされることを明示するために、以下のようなexportをすること。ただしこの場合も、実装詳細のテストにならないよう注意すること。
    ```ts
    /** Test-only exports. Do not use in production code. */
    export const __test = {
      foo,
      bar,
    }
    ```

### CSSビルドの重要な仕様

**`@crxjs/vite-plugin` の CSS 自動注入問題**

`@crxjs/vite-plugin` は、content_script の JS ファイル内の CSS import を検出すると、
ビルド後の `manifest.json` の `content_scripts[].css` フィールドに自動的に追加する。

Chrome はこの `css` フィールドに列挙されたスタイルシートを **Shadow DOM ではなくページの `<document>` に直接注入**する（Chromeの仕様）。
これにより Tailwind CSS のグローバルリセットなどがページ全体に適用され、ページのスタイルを破壊する。

**対策**: `src/lib/vite-plugin-manifest.ts` の `removeCssFromContentScript` プラグインが、
ビルド後に全 content_script エントリーの `css` フィールドを削除する。
CSS は `content_script.tsx` の Shadow DOM 初期化時に `insertCss()` で手動注入している。

> content_script に CSS import を追加する際は、manifest 経由での自動注入が抑制されていることを確認すること。
> 新たな content_script エントリーを追加した場合も同様に Shadow DOM への手動注入が必要。

**content script のスタイルはユーザーページと相互に干渉させない**

content script はユーザーが閲覧中の任意のページ上で動作するため、ユーザーページへ影響を与えず、
ユーザーページから影響も受けないようにする。

- **`rem` を使わない**: `rem` は Shadow DOM 内でもユーザーページの root font-size に従う。
  Tailwind のテーマは `--spacing: 4px` をはじめ、rem で定義されるトークンをすべて px で再定義している。
  任意値（`w-[2rem]` 等）や CSS Modules でも `rem` は使わず `px` を使うこと。
  content script の CSS に `rem` が含まれるとビルドが失敗する（`src/lib/findRemUsages.ts`）。
  素の `rounded` は v4 の組み込みで `0.25rem` 固定のため、代わりに `rounded-sm`（4px）を使う。
  ブレークポイント（`--breakpoint-*`）も v3 と同じ px で再定義している。
- **`@property` は Shadow DOM 内で無視される**: Tailwind v4 が `@property` で登録する `--tw-*` の初期値は、
  `src/lib/postcss-shadow-dom-properties.ts`（PostCSS プラグイン）が Shadow root に注入される CSS 内で宣言している。
  `@property` をドキュメント（`document.head`）へ注入するなど、Shadow root の外へスタイルを出す方法は取らないこと。
- **CSS Modules のルールはレイヤー外のため Tailwind のユーティリティ（`@layer utilities`）より常に優先される**:
  同じ要素に付けるユーティリティ（`hover:bg-accent` 等）と同じプロパティを CSS Modules 側で宣言しないこと（`background: none` 等のリセットも含む）。
- **CSS Modules で `@apply` を使う場合**は、ファイル先頭に `@reference "<相対パス>/global.css";` を書くこと。

**パスエイリアス**:

- `@/` - `src/`ディレクトリへのエイリアス
- `@import-if` - テスト用のモックファイル（`src/test/__mocks__/import-if`）

### テスト環境

- **テストフレームワーク**: Vitest with jsdom環境
- **テスト設定**: `vitest.config.ts`で設定、`src/test/setup.ts`でモック設定
- **Chrome拡張機能モック**: `chrome.storage`、`chrome.runtime`、`chrome.tabs`等のAPIをモック
- **テストファイル**: `src/**/*.{test,spec}.{ts,tsx}`パターンで配置
- **カバレッジ**: `yarn test:coverage`でテストカバレッジを測定可能

**Chrome Storage Mock**:

- `StorageMockFactory`クラスでChrome拡張機能のストレージAPIをモック
- `setupStorageMocks(mode)`でモードを指定可能 ("basic" | "realistic" | "custom")
- `src/test/setup.ts`でグローバルなモックを設定
- テスト内で`setupStorageMocks("realistic")`を使用すると、実際のストレージ動作をシミュレート

### テスト設計のガイドライン

- **テスト設計書**: 各機能のテストケースを明確に定義
  - 機能ごとにテストケースを分類し、優先順位を付ける
  - 正常系、異常系、境界値テストを含める
- **テストケースの名前**: 機能名と期待される動作を明示的に記述する
  - テストケース名の接頭辞は、機能名の略称と通し番号を使用（例: `SU-` for Storage Usage）
    - 後から追加した場合は、さらに記号を付けて区別（例: SU-01-a）
  - 例: ✅ SU-01: 正常系: 基本的な使用量計算が正しく行われる
- **ユニットテスト**: 各関数やコンポーネントの個別テスト
  - テスト間の副作用を最小限に抑えるため、モックの使用は最低限にする
  - Arrange-Act-Assertパターンを使用
  - 共通的なモックは `src/test/setup.ts` に配置
- **e2eテスト**: Playwrightを使用した、シナリオベースのブラウザ自動化テスト
  - Arrange-Act-Assertパターンを使用
  - Page Object Model パターンを使用して、頻出する操作を抽象化する
    - `packages/extension/e2e/pages/` にページオブジェクトを配置
  - 詳細な設計書は `docs/design/test/e2e-test-spec.md` を参照、更新すること
  - テストの実行前には、必ず `yarn build:e2e` を実行して最新のe2e向けビルドを生成すること
