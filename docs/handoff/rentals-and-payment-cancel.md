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

---

## Update, 3 December: two server changes to use in the app

### A. Cancel warning: use `cancel_effect` from the server (replaces your own logic)
`GET /payments/{id}` now includes `cancel_effect`. It is computed by **the same function the real cancel uses**, so the warning is always right, including the cases a simple rule gets wrong (first payment while renewals are still valid, an older renewal, the last remaining payment).

```json
"cancel_effect": {
  "action": "remove_days",
  "subscription": 42,
  "end_date_before": "2027-03-03",
  "end_date_after": "2027-02-01"
}
```

| `action` | Show in the cancel dialog |
|---|---|
| `cancel_subscription` | "This also cancels {member}'s {service} subscription." |
| `restore_end_date` | "{member}'s {service} end date goes back to {end_date_after}." |
| `remove_days` | "{member}'s {service} end date moves from {end_date_before} to {end_date_after}." |
| `none` | Nothing extra (the subscription was already cancelled). |
| `cancel_effect: null` | Nothing extra (rental payment, or already cancelled). |

- When the cancel dialog opens, fetch `GET /payments/{id}` and show the line above. While it loads, show the dialog without the line, and keep the Confirm button disabled.
- Delete `getCancelSubscriptionWarning` in `PaymentsPage.jsx`: the rule must live in one place, on the server.
- The list (`GET /payments`) does not include `cancel_effect`, on purpose: it stays fast.

### B. Never record a payment twice: send `client_uuid`
`POST /subscriptions`, `POST /subscriptions/{id}/renew` and `POST /payments` (rental) accept an optional `client_uuid`.
If the same `client_uuid` arrives again, the server **returns the first result** instead of recording a second payment, and adds the header `Idempotent-Replayed: true`.

How to use it:
1. When the user presses Pay / Renew / Record rental, create the key once: `crypto.randomUUID()`.
2. Keep the **same** key while retrying that same attempt (after the 90 s timeout, after "Try again").
3. Make a **new** key only when the form changes (other plan, amount, member) or after success.
4. A `409 idempotency_conflict` means the key was reused for a different payment: make a new key. That is a bug in the app if it happens.

With this, your timeout message can say: "The server did not answer. Press Try again: the payment will not be recorded twice."
