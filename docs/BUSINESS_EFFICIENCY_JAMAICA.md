# Assimilis vs how Jamaican businesses work today

## What the published figures say

* **MSMEs are most of the economy.**
  * The Ministry of Industry, Investment and Commerce (MIIC) says MSMEs are about 97.6% of enterprises and about 82.3% of employment ([MIIC](https://www.miic.gov.jm/?p=261)).
  * The government cites about 422,000 registered MSMEs ([MIIC / Mastercard](https://www.miic.gov.jm/seiveright-mastercard-push-greater-digital-payment-adoption-for-growth-of-small-businesses/)).
  * Estimates of their share of GDP range from 28.5% (MIIC, undated) to 44% ([JIS](https://jis.gov.jm/govts-post-melissa-msme-support-focused-on-building-stronger-modernised-sector/)).
  * The ministry itself has said real statistics on the sector are lacking ([MIIC](https://www.miic.gov.jm/real-statistics-needed-msme-sector-stanberry/)).
* **Most businesses are not digital yet.**
  * A JBDC survey found about a third of MSMEs actively use digital tools (about 33%), with 32.44% using them daily ([Jamaica Observer](https://www.jamaicaobserver.com/2024/09/04/jbdc-survey-reveals-digital-divide/), [MIIC](https://www.miic.gov.jm/seiveright-mastercard-push-greater-digital-payment-adoption-for-growth-of-small-businesses/)).
  * More than half of employed Jamaicans (56.2%) work informally ([Jamaica Observer, STATIN](https://www.jamaicaobserver.com/2026/10/02/informal-jobs-grow-smaller-workforce/)).
* **Going digital pays.** Among SMEs that accept digital payments, 91% say it led to growth ([Mastercard survey](https://www.mastercard.com/news/latin-america/en/newsroom/press-releases/pr-en/2025/october/mastercard-survey-91-of-jamaican-smes-using-digital-payments-says-it-has-led-to-business-growth)).
  * That sample is self-selected: only businesses already taking digital payments.
* **The tools that exist are fragmented and priced in US dollars.** Popular POS and accounting products bill in USD and often lack Jamaica tax and JMD support ([vendor claim](https://yaadbooks.com/pos-system-jamaica), [vendor claim](https://headoffice-marketing-site-production-a7kpwu.laravel.cloud/jamaica/blog/best-accounting-software-jamaica-2026)).
  * Both sources are vendors marketing their own products.

I found no Jamaican survey of how much time businesses spend on paperwork. So the time figures below are **estimates to test**, not measurements.

## The typical setups today

1. **Paper and memory** (most micro businesses): exercise books, receipts in a box, stock counted by eye, WhatsApp for customers.
2. **Excel plus a POS plus an accountant.** The POS knows the sales and the spreadsheet knows the stock, but they don't talk to each other. The accountant retypes everything at month end.
3. **Several subscriptions**: a POS, accounting, a CRM or ticketing tool and an ads manager. Each has its own login, its own copy of the customers and its own USD bill.

## Where Assimilis changes the work

| Task | Today (typical) | With Assimilis | Why |
| --- | --- | --- | --- |
| A sale | Ring it up, then update stock by hand later, or not at all | One step: stock, recipe ingredients or kit parts and the sales record update together | The till runs the sale on the server all at once; it can't oversell |
| Knowing what to reorder | Walk the shelves, or run out | Low stock is highlighted on the list and in the Business HQ alerts | Every list shows its own totals |
| Customer asks for something you don't have | "Sorry, we don't have it" | "Carol's Parts in Half Way Tree has it, $14, in stock" | The business directory (opt-in: item, price and in stock only) |
| End of day and end of month | Count cash, reconcile POS against the book, retype for the accountant | Takings, unpaid and stock value are already totalled; the books show whether they balance; export to JSON | One set of records feeds every view |
| Staff access | Share one password, or keep staff out | Each person has a position (Cashier, Chef…) that lets them view, add/sell or edit exactly what they need | Positions are checked by the server on every request |
| Customer service | WhatsApp threads and memory | Tickets with status and priority, answers from a policy memory, a support role brain | Tickets plus memory plus AI in one place |
| Ads | Boost a post and hope | Spend, leads, cost per lead and return per dollar side by side | The campaigns list computes them |
| Questions about the business | Ask the owner, or dig | Ask the role brain; it sees the live records | Records are wired into the brain |

## A worked example (estimates; measure in a pilot)

A small car parts shop with an owner and two counter staff, about 60 sales a day.

| Daily task | Today (est.) | Assimilis (est.) |
| --- | --- | --- |
| Updating stock after sales | 30–45 min (or never) | 0: it happens with the sale |
| Looking up a part, its shelf and price | 1–2 min each, about 20 a day = 20–40 min | Search by part number, make or model: seconds |
| End-of-day reconciliation | 20–30 min | 5 min (check the totals) |
| Turning away a customer | Lost sale | Referral to a listed business (and the reverse brings customers to you) |
| Month end for the accountant | 3–6 h of retyping | Export, or give the accountant a Bookkeeper position |

On these assumptions that is roughly **1–2 hours saved per day**, plus month-end time and fewer stock-outs. That is about **25–45 working hours a month** for a three-person shop.

These are illustrative. The honest test is a **two-week pilot** with three businesses (a shop, a cook shop and a parts counter): time the tasks before, then with Assimilis.

## Cost

Instead of separate POS, accounting, CRM and ticketing subscriptions (several USD bills), one Assimilis account covers all of them. On a PC install it runs without a monthly fee if the business chooses a one-time licence.

## What Assimilis does not replace (yet)

* **Card payments.** Card terminals and bank payment links stay as they are; the sale is recorded in Assimilis.
* **Tax filing.** GCT and income tax filing go through TAJ. The accountant role and the records prepare the numbers; a qualified person files.
* **Legal advice.** The law practice kit organises matters, time and deadlines; advice stays with the lawyer.
* **Internet.** It needs a connection on the server plan. The PC install works offline for the records on that PC.
