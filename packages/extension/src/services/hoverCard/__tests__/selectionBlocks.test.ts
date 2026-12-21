import { describe, it, expect, afterEach } from "vitest"
import { getSelectionBlocks } from "../selectionBlocks"
import { TRANSLATE_MAX_LENGTH } from "../providers/translateTypes"
import { getSelectionText } from "@/services/dom"

function selectRange(range: Range) {
  const s = window.getSelection()!
  s.removeAllRanges()
  s.addRange(range)
}

/** Selects from the start of `from` to the end of `to` (the body by default). */
function select(from?: Node, to?: Node) {
  const range = document.createRange()
  if (from == null) {
    range.selectNodeContents(document.body)
  } else {
    range.setStart(from, 0)
    const end = to ?? from
    range.setEnd(end, end.childNodes.length || (end.textContent ?? "").length)
  }
  selectRange(range)
}

/** Blocks of the current selection, as the content script reads them. */
const blocks = () => getSelectionBlocks(getSelectionText())

describe("getSelectionBlocks", () => {
  afterEach(() => {
    window.getSelection()?.removeAllRanges()
    document.body.innerHTML = ""
  })

  it("SB-01: 正常系: 見出し・段落・箇条書きを、ページの記号つきで取り出す", () => {
    document.body.innerHTML = `
      <h2>Fruits</h2>
      <p>Some   <b>fresh</b> fruits.</p>
      <ul><li>Apple</li><li>Banana</li></ul>`
    select()

    expect(blocks()).toEqual([
      { kind: "heading", text: "Fruits", level: 2 },
      {
        kind: "paragraph",
        text: "Some fresh fruits.",
        spans: [
          { text: "Some " },
          { text: "fresh", bold: true },
          { text: " fruits." },
        ],
      },
      { kind: "listItem", text: "Apple", depth: 1, marker: "•" },
      { kind: "listItem", text: "Banana", depth: 1, marker: "•" },
    ])
  })

  it("SB-02: 正常系: 番号付きリストは start と位置から番号を求める", () => {
    document.body.innerHTML = `<ol start="3"><li>One</li><li>Two</li><li>Three</li></ol>`
    const items = document.querySelectorAll("li")
    // From the second item: its number is not 1.
    select(items[1], items[2])

    expect(blocks()).toEqual([
      { kind: "listItem", text: "Two", depth: 1, marker: "4." },
      { kind: "listItem", text: "Three", depth: 1, marker: "5." },
    ])
  })

  it("SB-03: 正常系: 入れ子のリストは深さを持ち、続きの文は記号なしで項目に続く", () => {
    document.body.innerHTML = `
      <ul><li>Parent<ul><li>Child</li></ul>tail</li></ul>`
    select()

    expect(blocks()).toEqual([
      { kind: "listItem", text: "Parent", depth: 1, marker: "•" },
      { kind: "listItem", text: "Child", depth: 2, marker: "•" },
      { kind: "paragraph", text: "tail", depth: 1 },
    ])
  })

  it("SB-04: 正常系: 選択範囲の途中から始まる文字は、選んだ部分だけを取り出す", () => {
    document.body.innerHTML = `<ul><li>Apple pie</li><li>Banana</li></ul>`
    const first = document.querySelector("li")!.firstChild as Text
    const range = document.createRange()
    range.setStart(first, "Apple ".length)
    range.setEnd(document.querySelectorAll("li")[1], 1)
    selectRange(range)

    expect(blocks()).toEqual([
      { kind: "listItem", text: "pie", depth: 1, marker: "•" },
      { kind: "listItem", text: "Banana", depth: 1, marker: "•" },
    ])
  })

  it("SB-05: 正常系: <br> と表の行で区切り、セルは区切り記号でつなぐ", () => {
    document.body.innerHTML = `
      <p>Line one<br>Line two</p>
      <table><tr><td>Name</td><td>Age</td></tr></table>`
    select()

    expect(blocks()).toEqual([
      { kind: "paragraph", text: "Line one" },
      { kind: "paragraph", text: "Line two" },
      { kind: "paragraph", text: "Name | Age" },
    ])
  })

  it("SB-06: 正常系: 整形済みテキストは行ごとのブロックにする", () => {
    document.body.innerHTML = `<pre>first\n  second</pre>`
    select()

    expect(blocks()).toEqual([
      { kind: "paragraph", text: "first" },
      { kind: "paragraph", text: "second" },
    ])
  })

  it("SB-07: 正常系: script や style の中身は含めない", () => {
    document.body.innerHTML = `<h1>Title</h1><style>p{}</style><p>Body</p><script>x()</script>`
    select()

    expect(blocks()).toEqual([
      { kind: "heading", text: "Title", level: 1 },
      { kind: "paragraph", text: "Body" },
    ])
  })

  it("SB-07-a: 正常系: 記号を表示しないリストは記号なしの項目にする", () => {
    // On the items: jsdom does not inherit the style from the list.
    document.body.innerHTML = `
      <ul>
        <li style="list-style-type: none">Home</li>
        <li style="list-style-type: none">About</li>
      </ul>`
    select()

    expect(blocks()).toEqual([
      { kind: "listItem", text: "Home", depth: 1 },
      { kind: "listItem", text: "About", depth: 1 },
    ])
  })

  it("SB-08: 境界値: スタイルのない1つの段落だけなら構造はなく undefined を返す", () => {
    document.body.innerHTML = `<p>Just <a>one</a> paragraph.</p>`
    select()

    expect(blocks()).toBeUndefined()
  })

  it("SB-09: 異常系: 渡したテキストが今の選択と違えば undefined を返す", () => {
    document.body.innerHTML = `<h2>Title</h2><p>Body</p>`
    select()

    expect(getSelectionBlocks("another text")).toBeUndefined()
  })

  it("SB-10: 境界値: 上限より長い選択は undefined を返す", () => {
    const body = "a".repeat(TRANSLATE_MAX_LENGTH)
    document.body.innerHTML = `<h2>Title</h2><p>${body}</p>`
    select()

    expect(blocks()).toBeUndefined()
  })

  it("SB-11: 異常系: テキスト欄の中の選択は undefined を返す", () => {
    document.body.innerHTML = `<h2>Title</h2><textarea>a\nb</textarea>`
    const textarea = document.querySelector("textarea")!
    textarea.focus()
    textarea.setSelectionRange(0, 3)

    expect(getSelectionBlocks("a\nb")).toBeUndefined()
  })

  it("SB-12: 正常系: 1つの段落でも太字・斜体・打ち消し線・コードがあれば取り出す", () => {
    document.body.innerHTML = `<p><b>Run <code>npm i</code></b> <i>now</i>, <del>later</del></p>`
    select()

    expect(blocks()).toEqual([
      {
        kind: "paragraph",
        text: "Run npm i now, later",
        spans: [
          { text: "Run ", bold: true },
          { text: "npm i", bold: true, code: true },
          { text: " " },
          { text: "now", italic: true },
          { text: ", " },
          { text: "later", strike: true },
        ],
      },
    ])
  })

  it("SB-13: 境界値: 見出し自体の太字や、コードブロックの中のスタイルは含めない", () => {
    document.body.innerHTML = `<h2><b>Title</b></h2><pre><code><b>if</b> x</code></pre>`
    select()

    expect(blocks()).toEqual([
      { kind: "heading", text: "Title", level: 2 },
      { kind: "paragraph", text: "if x" },
    ])
  })

  it("SB-15: 正常系: リンクだった部分を取り出し、リンク先は含めない", () => {
    document.body.innerHTML = `
      <a href="/card"><h3>Card</h3></a>
      <p>See <a href="/docs">the <b>docs</b></a> and <a>anchor</a>.</p>`
    select()

    expect(blocks()).toEqual([
      {
        kind: "heading",
        text: "Card",
        level: 3,
        spans: [{ text: "Card", link: true }],
      },
      {
        kind: "paragraph",
        text: "See the docs and anchor.",
        spans: [
          { text: "See " },
          { text: "the ", link: true },
          { text: "docs", link: true, bold: true },
          { text: " and anchor." },
        ],
      },
    ])
  })

  it("SB-16: 正常系: 選択できない文字は除き、前後の文を分けない", () => {
    // As Google marks a highlight in its AI overview.
    const hidden = (text: string) =>
      `<span style="display: block; user-select: none">${text}</span>`
    document.body.innerHTML = `
      <p>It is <mark>${hidden("[Highlight start]")}a <b>person</b>${hidden("[Highlight end]")}</mark>.</p>`
    select()

    expect(blocks()).toEqual([
      {
        kind: "paragraph",
        text: "It is a person.",
        spans: [
          { text: "It is a " },
          { text: "person", bold: true },
          { text: "." },
        ],
      },
    ])
  })

  it("SB-17: 正常系: スクリーンリーダー専用の文字を除く。1つの段落でもブロックを返す", () => {
    document.body.innerHTML = `
      <p>See the docs<span style="position: absolute; width: 1px; height: 1px; overflow: hidden"> (opens in a new tab)</span>.</p>`
    select()

    expect(blocks()).toEqual([{ kind: "paragraph", text: "See the docs." }])
  })

  it("SB-14: 境界値: コードだけを選んだときは、通常のテキストとして扱う", () => {
    document.body.innerHTML = `<p><code>hello world</code></p>`
    select()

    expect(blocks()).toBeUndefined()
  })
})
