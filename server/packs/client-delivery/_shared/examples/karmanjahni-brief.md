# Brief: Karmanjahni Company Limited

Interview date: 2026-09-18 · With: the director (owner) · Recorded: notes and transcript, with permission

A worked example from the UWI COMP2140 project (2026), written in the Agentsar brief format.

## The business
A dealership importing used cars, trucks, buses and heavy farm and service equipment from Japan, the US, Singapore, Thailand and Europe. Also some parts, servicing and detailing. Serves anyone with a specific need: "you come to me ... I can search and fit whatever it is that you request."

## The problem
Tracking shipments is manual and slow. When a customer asks about a delay (a storm, a changed sailing), staff have to contact the supplier and wait: "sometimes you have customers waiting on me and ... I can't get to track the ship to find out when it arrived." It doesn't lose trust outright, but customers wait and the owner spends time chasing updates.

## What success looks like
"I can just check by putting in the bill of lading number and the information will just populate right away", and tell the customer what is happening on the spot.

## What it must do
- Track purchased vehicles: arrival date (e.g. December 30) and whether it's on time or delayed.
- Let the purchasing department log a unit by hand once its deposit is paid.
- Work on a tablet on the lot: type, specs, mileage, photos, colour of incoming vehicles.
- A customer-facing, website-like search ("a Tacoma pickup") showing what's in stock or coming, with an estimated time and price.
- Estimate prices, because the foreign exchange rate and the government duty by engine CC size move the final price.

## Who's involved
| Person or role | What they do with it | Can change data? |
|---|---|---|
| Director (owner) | finances the business, buys distinctive high-feature vehicles, oversees everything | yes |
| Purchasing manager | logs vehicles once a deposit is paid, updates shipping status | yes |
| Sales staff | show specs, mileage and photos on a tablet to walk-in customers | no |
| Customers | browse stock and incoming vehicles, estimated price and time | no, and must not see internal costs |
| Marketing, detailing and servicing, fitness valuation | use the stock list for promotion and customer follow-ups | no |

## Where it runs
Office computers and tablets on the lot; customers on their own phones and browsers. About five staff use it daily; the owner expects tablets to be handy for them.

## Constraints
- Prices can only be estimates: exchange rate and CC-based duty change.
- Customers must only see a restricted public view.
- Shipment updates depend on staff entering what suppliers tell them.
- Deadline and budget: not discussed (class project).

## Open questions
- Could supplier or shipping-line data feed statuses automatically, instead of manual updates? (The owner hoped so; the SRS kept it manual.)

## Fit
Yes: a small web app with a database and roles.
