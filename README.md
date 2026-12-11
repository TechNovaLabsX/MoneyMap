# MoneyMap

- [Open MoneyMap on Vercel](https://moneymap-eta-murex.vercel.app/)
- [Download the Word quick-start guide](./docs/MoneyMap.docx?raw=true)

A personal income, spending, and category-budget tracker for INR. It runs entirely in the browser, with no account, backend, analytics, or bank connection.

## Start

Open the folder in VS Code and serve it with the Live Server extension, or run `python3 -m http.server 8000` and visit http://localhost:8000. Python is only a local file server: the app uses HTML, CSS and JavaScript.

1. Select a month and add an income or expense with date, amount and category.
2. Review the monthly income, expenses and balance; filter the transaction history by type and search categories or notes. Search and type filters do not change the monthly totals.
3. Set a category spending limit. The app compares recorded expenses in that month with your limit.
4. Download a JSON backup before switching browsers or clearing browser data. Restore merges by ID without duplicating records. A saved budget wins if the incoming backup has the same month and category.

5. Choose **Download matching CSV** to save only the visible rows. Formula-like text is prefixed before export to reduce spreadsheet formula risks. CSV and JSON are not encrypted.

## Reuse and filter transactions

Use **From date** and **Through date** to narrow the transaction table and CSV within the selected month. Dates are inclusive. Choose **Clear dates** to return to the full month; an invalid range cannot be exported. Monthly totals and insights still use the whole selected month.

Choose **Copy** on a row to prefill a new transaction. Review the fields, change anything you need, and choose **Save as new**. The original stays unchanged. Cancelling a copy adds nothing.

## Spending insights

Change the month to see income, expense and balance changes from the previous calendar month. If no records exist for that earlier month, the app says so instead of implying recorded zero spending. The category view ranks recorded expenses and shows amounts and share of total; income is not included. Search and type filters do not change either calculation.

## Architecture and privacy

- `index.html` contains semantic forms, monthly summary, budget list, transaction history and backup controls.
- `style.css` provides mobile layout, visible focus and scrollable tabular data.
- `script.js` validates inputs, stores amounts in integer paise, calculates totals, and saves a versioned journal in browser local storage. Entering expense data never sends it across the network. Imported notes are displayed as text.
- `vercel.json` provides Vercel security headers; no build step is needed.
- Browser storage is not encrypted or synced across devices. JSON backups contain the transaction data in plain text. Use your own trusted browser profile; avoid shared devices. The app has no bank connection and does not provide financial advice.

## Verify

Install Python Playwright and Chromium, then run `python tests.py`. Set `CHROMIUM_EXECUTABLE` to use an already installed browser. Tests cover monthly calculations, category limits, edit/delete, persistence, backup round trip, duplicate handling, search, CSV escaping and formula guards, cross-year month comparison, category shares, and mobile overflow.

### Saving with more than one tab

Open or reload all MoneyMap tabs to use the same version. On HTTPS or localhost,
a current browser that supports the Web Locks API saves each change against the
latest journal. New entries from separate tabs are kept, and a stale edit is
rejected without clearing the form. Browsers without that API can view and
download a backup but cannot change records. Data remains in the same local
journal; this is not cloud sync.

Run `python multi_tab_test.py` to check concurrent additions, stale transaction
and budget edits, draft preservation, and the read-only fallback.
