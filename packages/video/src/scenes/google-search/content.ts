import type { SerpResult } from "../../components/mock/GoogleSerp"
import type { Locale } from "../../i18n/locale"

/*
 * Copy and data of the "Google search" video.
 * Edit here to change wording without touching the animation.
 */

/**
 * On-screen copy, translated for every locale. `copy` is a
 * Record<Locale, ...>, so a missing translation is a type error.
 */
export type GoogleSearchCopy = {
  chapter: { index: number; title: string; subtitle: string }
  captions: { select: string; click: string; result: string }
  endCard: { tagline: string }
}

export const copy: Record<Locale, GoogleSearchCopy> = {
  en: {
    chapter: {
      index: 1,
      title: "Search",
      subtitle: "Search selected text instantly.",
    },
    captions: {
      select: "Select any text",
      click: "Pick a search engine from the menu",
      result: "Results open right here — no tab switching",
    },
    endCard: {
      tagline: "Select text. Get instant answers.",
    },
  },
  ja: {
    chapter: {
      index: 1,
      title: "検索",
      subtitle: "選択したテキストを、すぐに検索。",
    },
    captions: {
      select: "テキストを選択して",
      click: "メニューから検索エンジンを選ぶだけ",
      result: "結果はその場で表示。タブの切り替えは不要",
    },
    endCard: {
      tagline: "テキストを選択して、すぐに答えを。",
    },
  },
  zh: {
    chapter: {
      index: 1,
      title: "搜索",
      subtitle: "即时搜索选中的文本。",
    },
    captions: {
      select: "选中任意文本",
      click: "从菜单中选择搜索引擎",
      result: "结果直接在此显示，无需切换标签页",
    },
    endCard: {
      tagline: "选中文本，即刻获得答案。",
    },
  },
}

/** Mocked pages, the same in every locale. */
export const content = {
  page: {
    url: "travel-notes.example/norway/northern-lights",
    tabTitle: "Chasing the Northern Lights",
    site: "Travel Notes",
    category: "Norway · Winter guide",
    title: "Chasing the Northern Lights in Tromsø",
    byline: "By Mia Larsen · 8 min read",
    before:
      "Tromsø sits 350 km north of the Arctic Circle, and every winter the sky above the city lights up with the ",
    selected: "aurora borealis",
    after:
      ", a shimmering display that draws travelers from all over the world. Clear, dark nights between September and March give you the best chance to see it.",
    secondParagraph:
      "Head away from the city lights, dress in warm layers, and be patient — the show can start without warning and fade just as quickly.",
  },
  popupTitle: "aurora borealis - Google Search",
  results: [
    {
      site: "Wikipedia",
      url: "https://en.wikipedia.org › wiki › Aurora",
      title: "Aurora - Wikipedia",
      snippet:
        "An aurora is a natural light display in Earth's sky, predominantly seen in high-latitude regions around the Arctic and Antarctic.",
      color: "#6b7280",
    },
    {
      site: "Space Weather Center",
      url: "https://spaceweather.example › aurora",
      title: "Aurora Forecast: When and Where to See It",
      snippet:
        "Check the 30-minute aurora forecast and learn how solar wind and the geomagnetic index affect the northern lights tonight.",
      color: "#f59e0b",
    },
    {
      site: "Visit Norway",
      url: "https://visitnorway.example › northern-lights",
      title: "The Northern Lights in Norway — A Complete Guide",
      snippet:
        "From Tromsø to the Lofoten Islands: the best places, tours and tips for seeing the aurora borealis during the polar night.",
      color: "#ef4444",
    },
    {
      site: "Science Daily",
      url: "https://science.example › earth › aurora-borealis",
      title: "What Causes the Aurora Borealis?",
      snippet:
        "Charged particles from the Sun collide with gases in the upper atmosphere, producing green, red and violet curtains of light.",
      color: "#10b981",
    },
    {
      site: "Photo School",
      url: "https://photo.example › guides › aurora",
      title: "How to Photograph the Northern Lights",
      snippet:
        "Use a tripod, a wide lens and an exposure of 5–15 seconds. Here are the camera settings we recommend for beginners.",
      color: "#3b82f6",
    },
  ] satisfies SerpResult[],
}
