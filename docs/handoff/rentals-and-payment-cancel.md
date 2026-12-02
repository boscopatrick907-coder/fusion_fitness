# For Emmanuel: hall rental and payment cancellation (backend ready)

Branch `backend/cancel-rules-and-rentals`. Two client decisions, now in the API.

## 1. Cancelling a payment changes the subscription
`POST /payments/{id}/cancel` now also updates the subscription it paid for, in the same transaction:

| Cancelled payment | Effect on the subscription |
|---|---|
| Its only valid payment | Subscription becomes `cancelled` (the member can be sold a new one) |
| The latest renewal | `end_date` goes back to what it was before that renewal |
| An older payment, later ones still valid | Its days are removed from `end_date` |

What to change in the app:
- In the cancel dialog, warn before confirming, e.g. "This also cancels Awa's Weight Room subscription" or "Awa's end date goes back to 2 Jan".
  Use the payment's new fields: `previous_end_date` (empty for a first sale), `period_end_date`, `days_added`.
- After cancelling, refetch the member's subscriptions, the active-members cache for the door, and the dashboard.

## 2. New service type `rental` (hall rental)
- `GET/POST /services` accepts `type: "rental"`. Add it to the type picker on the Services page (label "Rental", French "Location").
- Rental services have no plans, no members and no check-in. Hide "Add plan" for them, and leave them out of the check-in door list.
- New: `POST /payments` records a rental payment:

```json
{
  "service": 12,
  "amount": 50000,
  "method": "orange_money",
  "customer_name": "Église Bethel",
  "customer_phone": "690400001",
  "event_date": "2026-12-20",
  "note": "Saturday afternoon"
}
```

  Required: `service`, `amount` (1 to 10 000 000 FCFA), `method`, `customer_name`. Returns 201 with the payment.
  Errors: `not_your_service` (403), `not_rental_service` (400), `service_unavailable` (400), field errors (400).
  The owner cannot record payments (403), only read.
- Payments list: rental payments have `member: null`. Show `customer_name` instead, plus `event_date`.
- Dashboard: rental services appear in `services` with `type: "rental"`, money in `today` / `month`, and no `checkins_today`.
- Suggested screen: on the Payments page, "Record rental" opens a short form (service, customer, phone, event date, amount, method, note). Keep the amount field empty, never prefilled.
