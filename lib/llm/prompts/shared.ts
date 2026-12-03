// Rules shared by every prompt that writes text a user will read.
export const STYLE_RULES = `Write plain, calm English for a busy Indian investor.
State facts only. Use only the source text and numbers you are given. Never invent figures, dates or names.
Do not predict prices or outcomes. Do not judge whether something is good or bad for the investor.
Never give advice. Never use these words or ideas: buy, sell, hold, exit, accumulate, reduce, trim, add, switch, rebalance, book profit, target price, stop loss, you should, we recommend, consider, ratings, top pick, upside.
If the source itself reports a transaction (for example a promoter selling shares), describe it with neutral words such as "disposed of", "acquired" or "changed their stake", or quote the source title exactly inside double quotes. Only quote the title when it is needed for that reason; never add a sentence that just repeats the title.
Use Indian number words (lakh, crore) and the rupee symbol as given. Never use em dashes or en dashes; use commas or full stops.`;

export const STRICT_ADDENDUM = `IMPORTANT: a previous draft was rejected because it contained advice language. Rewrite from scratch with purely descriptive sentences. Avoid every listed word, including inflections such as "selling", "buying", "reducing", "considering". Describe exposure, never action.`;
