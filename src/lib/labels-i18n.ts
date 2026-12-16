import type { Lang } from "./lang";

/**
 * Every English / Bangla pair for the site's key labels (Task 7C): nav labels
 * in both shells, the language toggle, section headers and the off-season
 * empty state. Client strings only; nothing is fetched.
 *
 * Keyed by the English text, so a component writes `<Tr en="Fixtures" />` and
 * the dictionary stays the single place the Bangla lives. `{name}` style
 * placeholders are filled by `tr()`. The auction keeps its own, richer
 * dictionary (`features/auction-live/lib/i18n.ts`).
 *
 * Bangla is written to be read by League members: football terms people say in
 * English stay in English letters or in their usual Bangla form (ম্যাচ, ক্লাব).
 * A native speaker reviews this list before it is called final.
 */
export const PAIRS = [
  // Bottom tab bar, the More screen and the website menus
  ["Home", "হোম"],
  ["Matches", "ম্যাচ"],
  ["Tables", "টেবিল"],
  ["Clubs", "ক্লাব"],
  ["Auction", "অকশন"],
  ["More", "আরও"],
  ["Matchday", "ম্যাচডে"],
  ["Fixtures", "ফিকচার"],
  ["Results", "ফলাফল"],
  ["Schedule", "সূচি"],
  ["Standings", "পয়েন্ট তালিকা"],
  ["Stats", "পরিসংখ্যান"],
  ["Statistics", "পরিসংখ্যান"],
  ["Records", "রেকর্ড"],
  ["Honours", "সম্মাননা"],
  ["Competitions", "প্রতিযোগিতা"],
  ["All clubs", "সব ক্লাব"],
  ["Players", "প্লেয়ার"],
  ["Managers", "ম্যানেজার"],
  ["News", "খবর"],
  ["Rules", "নিয়ম"],
  ["Rules & regulations", "নিয়ম ও বিধি"],
  ["Seasons archive", "সিজন আর্কাইভ"],
  ["Season archive", "সিজন আর্কাইভ"],
  ["Archive", "আর্কাইভ"],
  ["Photo credits", "ছবির ক্রেডিট"],
  ["Live auction", "লাইভ অকশন"],
  ["Auction rules", "অকশনের নিয়ম"],
  ["Login", "লগইন"],
  ["Manager login", "ম্যানেজার লগইন"],
  ["My club", "আমার ক্লাব"],
  ["Admin", "অ্যাডমিন"],
  ["Sign out", "সাইন আউট"],
  // App-bar titles (generic ones; club and player names are never translated)
  ["Seasons", "সিজন"],
  ["Search", "খুঁজুন"],
  ["Search the site", "সাইটে খুঁজুন"],
  ["Club", "ক্লাব"],
  ["Player", "প্লেয়ার"],
  ["Manager", "ম্যানেজার"],
  ["Match", "ম্যাচ"],
  ["Competition", "প্রতিযোগিতা"],
  ["Season", "সিজন"],
  ["Overview", "সারসংক্ষেপ"],
  ["Branding", "ব্র্যান্ডিং"],
  ["Squad", "স্কোয়াড"],
  ["Profile", "প্রোফাইল"],
  // Group and section headings
  ["Matches & tables", "ম্যাচ ও টেবিল"],
  ["The league", "লিগ"],
  ["Account", "অ্যাকাউন্ট"],
  ["About", "পরিচিতি"],
  ["Competition tables", "প্রতিযোগিতার টেবিল"],
  ["Latest news", "সর্বশেষ খবর"],
  ["Golden Boot race", "গোল্ডেন বুটের লড়াই"],
  ["MVP race", "MVP-র লড়াই"],
  ["In form", "ফর্মে আছেন যারা"],
  [
    "A competitive eFootball organisation — leagues, cups and tournaments, run properly.",
    "একটি প্রতিযোগিতামূলক eFootball সংগঠন — লিগ, কাপ ও টুর্নামেন্ট, গুছিয়ে পরিচালিত।",
  ],
  // Site search (/search, the header box)
  ["Clubs, players, managers, news", "ক্লাব, প্লেয়ার, ম্যানেজার, খবর"],
  ["Clubs, players, managers and news — all at once.", "ক্লাব, প্লেয়ার, ম্যানেজার আর খবর — একসাথে।"],
  ["Clear search", "খোঁজ মুছুন"],
  ["Suggestions", "পরামর্শ"],
  ["1 suggestion", "১টি পরামর্শ"],
  ["{n} suggestions", "{n}টি পরামর্শ"],
  ["Recent searches", "সাম্প্রতিক খোঁজ"],
  ["Clear all", "সব মুছুন"],
  ["Remove “{q}” from recent searches", "সাম্প্রতিক খোঁজ থেকে “{q}” সরান"],
  ["Type a name to search.", "খুঁজতে একটি নাম লিখুন।"],
  [
    "A single letter matches almost everything — try two or more.",
    "একটি অক্ষরে প্রায় সবই মিলে যায় — দুই বা তার বেশি অক্ষর লিখুন।",
  ],
  ["{n} results for “{q}”.", "“{q}”-এর জন্য {n}টি ফলাফল।"],
  ["{n} result for “{q}”.", "“{q}”-এর জন্য {n}টি ফলাফল।"],
  ["{n} results", "{n}টি ফলাফল"],
  ["{n} result", "{n}টি ফলাফল"],
  ["See all {n}", "সব {n}টি দেখুন"],
  ["All players", "সব প্লেয়ার"],
  ["All managers", "সব ম্যানেজার"],
  ["All news", "সব খবর"],
  // Language toggle
  ["Language", "ভাষা"],
  ["বাংলা", "English"],
  ["Switch to English", "English-এ দেখুন"],
  // Theme toggle (src/components/public/theme-toggle.tsx)
  ["Theme", "থিম"],
  ["Light", "লাইট"],
  ["Dark", "ডার্ক"],
  ["Switch to light mode", "লাইট মোডে দেখুন"],
  ["Switch to dark mode", "ডার্ক মোডে দেখুন"],
  // Long pages and lists (U4): my club, back to top, jump-to chips, remembered filters
  ["Your club", "আপনার ক্লাব"],
  ["Your club's match", "আপনার ক্লাবের ম্যাচ"],
  ["Jump to my club", "আমার ক্লাবে যান"],
  ["Back to top", "উপরে ফিরে যান"],
  ["Jump to gameweek", "গেমউইকে যান"],
  ["Jump to season", "সিজনে যান"],
  ["Position", "পজিশন"],
  ["All positions", "সব পজিশন"],
  ["Filters restored", "ফিল্টার ফিরিয়ে আনা হয়েছে"],
  ["Reset", "রিসেট"],
  // Off-season empty state
  ["Between seasons", "দুই সিজনের মাঝখানে"],
  ["{season} has finished", "{season} শেষ হয়েছে"],
  ["{season} starts after the transfer window", "{season} শুরু হবে ট্রান্সফার উইন্ডোর পর"],
  ["The next season starts after the transfer window", "পরের সিজন শুরু হবে ট্রান্সফার উইন্ডোর পর"],
  ["{season} archive", "{season} আর্কাইভ"],
  ["{season} auction", "{season} অকশন"],
  ["{season} transfer window", "{season} ট্রান্সফার উইন্ডো"],
  ["Transfer window", "ট্রান্সফার উইন্ডো"],
  ["Friendlies", "ফ্রেন্ডলি ম্যাচ"],
  ["Friendly matches between clubs", "ক্লাবগুলোর ফ্রেন্ডলি ম্যাচ"],
  ["Auction recap", "অকশন রিক্যাপ"],
  // The partner (src/lib/sponsor.ts). Brand names and the URL stay in Latin.
  ["Official partner", "অফিসিয়াল পার্টনার"],
  ["Official partner: {name}", "অফিসিয়াল পার্টনার: {name}"],
  ["Our partner", "আমাদের পার্টনার"],
  [
    "Official partner · Your money, beautifully clear",
    "অফিসিয়াল পার্টনার · আপনার টাকার হিসাব, একদম পরিষ্কার",
  ],
  ["Your money, beautifully clear.", "আপনার টাকার হিসাব, একদম পরিষ্কার।"],
  ["Personal finance, made calm", "ব্যক্তিগত অর্থের হিসাব, নিশ্চিন্তে"],
  ["Free, private, and set up in under a minute.", "ফ্রি, প্রাইভেট, আর চালু করতে এক মিনিটও লাগে না।"],
  [
    "{name} is free, private and set up in under a minute.",
    "{name} ফ্রি, প্রাইভেট, আর চালু করতে এক মিনিটও লাগে না।",
  ],
  ["Try {name}", "{name} ব্যবহার করে দেখুন"],
  ["Keep your own budget as sharp as your squad's.", "স্কোয়াডের মতো নিজের বাজেটও রাখুন নিখুঁত।"],
  ["Try {name}, free.", "{name} ব্যবহার করুন, একদম ফ্রি।"],
  [
    "VFA is supported by {name} — personal finance, made calm.",
    "VFA-এর পাশে আছে {name} — ব্যক্তিগত অর্থের হিসাব, নিশ্চিন্তে।",
  ],
  ["Visit {name} →", "{name} দেখুন →"],
  ["(opens in a new tab)", "(নতুন ট্যাবে খুলবে)"],
  ["{season} · Official partner: {name}", "{season} · অফিসিয়াল পার্টনার: {name}"],
  ["Our partners", "আমাদের পার্টনাররা"],
  // The store sponsor (STORE in src/lib/sponsor.ts).
  ["Official Store Partner", "অফিসিয়াল স্টোর পার্টনার"],
  ["Everything Digital. One Place.", "সব ডিজিটাল, এক জায়গায়।"],
  ["eFootball coins, boosters and subscriptions", "eFootball কয়েন, বুস্টার আর সাবস্ক্রিপশন"],
  ["Visit the shop", "শপে যান"],
  // The one "no matches" message on every search box (lib/no-matches.ts).
  // The query stays exactly as typed; only the words around it change.
  ["Nothing matches “{q}”.", "“{q}”-এর সঙ্গে কিছুই মেলেনি।"],
  ["No players match “{q}”.", "“{q}”-এর সঙ্গে কোনো প্লেয়ার মেলেনি।"],
  ["No clubs match “{q}”.", "“{q}”-এর সঙ্গে কোনো ক্লাব মেলেনি।"],
  ["No managers match “{q}”.", "“{q}”-এর সঙ্গে কোনো ম্যানেজার মেলেনি।"],
  ["No articles match “{q}”.", "“{q}”-এর সঙ্গে কোনো খবর মেলেনি।"],
  ["No matches found for “{q}”.", "“{q}”-এর সঙ্গে কোনো ম্যাচ মেলেনি।"],
  ["No admins match “{q}”.", "“{q}”-এর সঙ্গে কোনো অ্যাডমিন মেলেনি।"],
  ["No rules match “{q}”.", "“{q}”-এর সঙ্গে কোনো নিয়ম মেলেনি।"],
  ["Try fewer letters or check spelling.", "কম অক্ষর লিখে দেখুন বা বানান মিলিয়ে নিন।"],
  ["Other filters are still on.", "অন্য ফিল্টারগুলোও চালু আছে।"],
  ["Search the pool", "পুলে প্লেয়ার খুঁজুন"],
  // Search counts ("3 of 489")
  ["{shown} of {total}", "{total}টির মধ্যে {shown}টি"],
] as const satisfies ReadonlyArray<readonly [string, string]>;

const BN = new Map<string, string>(PAIRS);

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
/** "08" → "০৮". */
export const bnDigits = (s: string): string => s.replace(/\d/g, (d) => BN_DIGITS[+d]);

/** "Season 08" in English, "সিজন ০৮" in Bangla. */
export function seasonName(n: number, lang: Lang): string {
  const two = String(n).padStart(2, "0");
  return lang === "bn" ? `সিজন ${bnDigits(two)}` : `Season ${two}`;
}

/**
 * The text for `en` in `lang`, with `{placeholders}` filled. A string without
 * a Bangla entry falls back to its English, so a missing pair never blanks
 * the screen.
 */
export function tr(en: string, lang: Lang, vars?: Record<string, string>): string {
  const text = lang === "bn" ? (BN.get(en) ?? en) : en;
  return vars ? text.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "") : text;
}

/**
 * What `<Tr>` renders: the text, and whether it is Bangla. Only text that
 * actually changed in Bangla is marked, so a data string with no dictionary
 * entry (a club name, an article title) is not tagged `lang="bn"` and keeps the
 * Latin font and size.
 */
export function trLabel(
  en: string,
  lang: Lang,
  vars?: Record<string, string>,
): { text: string; bn: boolean } {
  const text = tr(en, lang, vars);
  return { text, bn: lang === "bn" && text !== tr(en, "en", vars) };
}

/** The off-season line: "Season 08 has finished · Season 09 starts after the transfer window". */
export function offSeasonLine(finished: number | null, next: number | null, lang: Lang): string {
  const start =
    next === null
      ? tr("The next season starts after the transfer window", lang)
      : tr("{season} starts after the transfer window", lang, { season: seasonName(next, lang) });
  return finished === null
    ? start
    : `${tr("{season} has finished", lang, { season: seasonName(finished, lang) })} · ${start}`;
}
