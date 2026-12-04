import { investmentTypes, templateColumns } from "./csv";

const headerLine = templateColumns.join(",");

export const holdingsTemplateCsv = `${headerLine}\n`;

export const holdingsExampleCsv = [
  headerLine,
  "Demat account,SAMPLE Equity fund,Equity fund,125000,100000,250,,Financials,Replace this sample row with actual client data,2026-01-31,,,,,",
  "Demat account,SAMPLE Gold ETF,Gold ETF,60000,,100,,,Leave invested amount blank if unknown,2026-01-31,,,,,",
  "Demat account,SAMPLE Listed company,Stock,48000,40000,30,,Banks,ISIN or NSE symbol helps matching,2026-01-31,INE000A00000,,,,",
  "\"PMS account, Strategy A\",SAMPLE PMS strategy,PMS strategy,2500000,2000000,,,,,2026-01-31,,,,,",
  "US broker,SAMPLE US ETF,US stock / ETF,,,10,,,Rupee value is calculated from the dollar value and rate,2026-01-31,,,USD,1000,88",
  "US broker,SAMPLE US dollar cash,Cash,44000,,,,,,2026-01-31,,,USD,500,88",
  "",
].join("\n");

export const holdingsAiInstructions = `Fill the attached holdings CSV template using only the client statements or portfolio data I provide.

Return a downloadable UTF-8 CSV file. Keep these headers exactly:
${headerLine}

Required: Account, Investment, Investment type, Current value (INR).
Optional: Amount invested (INR), Units, Owner, Sector, Notes, Statement date, ISIN or symbol, Client, Currency, Current value (currency), FX rate (INR).

Rules:
- Use one holding per row. The same investment may appear in different accounts.
- Keep account names consistent with existing accounts. Do not rename accounts casually.
- Indian rupees are the primary currency. Every holding needs a Current value (INR), including holdings priced in another currency.
- For a holding valued in another currency (for example a US account in dollars), fill Currency with its three letter code (USD), Current value (currency) with the statement value in that currency, and FX rate (INR) with the rupees per unit of that currency that I give you. Current value (INR) is Current value (currency) times FX rate (INR), rounded to two decimals; you may leave it blank and the import calculates it.
- If I have not given an exchange rate, ask me for one. Do not fetch exchange rates or new market prices, and do not leave a foreign holding out.
- Leave Currency, Current value (currency) and FX rate (INR) blank for rupee holdings.
- Amount invested (INR) stays in rupees. For a foreign holding, fill it only with the rupees actually paid; do not convert a foreign cost at a current rate.
- Values are plain non-negative numbers, with no currency symbols, lakh or crore abbreviations or formulas.
- Amount invested (INR) is the total amount invested in that holding, not the price per unit.
- Quote any CSV cell containing a comma, quote or line break. Escape a quote inside a quoted cell by doubling it.
- Leave unknown optional fields empty. Do not turn an unknown invested amount into zero.
- Missing current values are a question for me; do not invent them or substitute cost without telling me.
- Owner is the account holder, not the financial advisor. Leave it blank when unknown.
- Statement dates use YYYY-MM-DD. Do not replace a statement date with today's date.
- ISIN or symbol: copy the ISIN or NSE symbol from the statement when it is printed there. Leave it blank otherwise.
- Client: leave blank when the file covers one client. Fill it only when one file covers several clients.
- Do not include totals, headings, proposed trades, advisory notes or sample investments as holdings.
- A tracker investment already included in a holding must not appear a second time.
- If a holding is split across statement rows, combine it only when its identity and account are unambiguous; otherwise ask me.
- Preserve source names, quantities, notes and valuations. Do not guess missing data.
- Give unresolved questions separately, outside the CSV.

Use one of these investment types exactly:
${investmentTypes.map(([label]) => label).join("\n")}

The import screen will show a review of the result before anything is saved.
`;
