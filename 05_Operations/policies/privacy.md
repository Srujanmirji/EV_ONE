# Privacy policy

> **DRAFT. Needs legal sign-off. Do not publish as it stands.** Describes the code on 2026-12-28, including features that are switched off. `[SQUARE BRACKETS]` mark facts the owner or counsel must supply.

Effective date: [EFFECTIVE DATE]

## Who is responsible

- Operator: [COMPANY LEGAL NAME]
- Registered address: [REGISTERED POSTAL ADDRESS]
- Privacy contact: [PRIVACY CONTACT EMAIL]
- Grievance officer: [NAME AND CONTACT]

Some features described below may not be switched on.

## Signing in

You sign in with your email address and a six-digit code sent to it. EVONE does not ask for a password or your name to sign in.

- We store your email address. The code is stored encrypted and expires after five minutes.
- A sign-in lasts one hour. We keep a record of it with its start and expiry times and your IP address. Signing out removes it. Where the background cleanup job is running, it removes expired sign-in records every hour; one is also deleted if that expired sign-in is presented again.
- A sign-in cookie keeps you signed in. EVONE uses no advertising or analytics cookies or trackers.
- To limit abuse of sign-in, we record your IP address with the sign-in step requested, and count attempts against scrambled (hashed) forms of your email and IP address. Where the background cleanup job is running, it removes these records after two days without use.
- Some other actions are limited by counters tied to a hashed account identifier or IP address. They expire within one day.

## What you give us

- Enquiries: your message, your account email address, the listing, and when and to which consent wording you agreed. Older enquiries may hold a phone number.
- When you submit a listing you confirm a seller declaration. We store its wording version, the listing revision, your account and the time.
- Listings: vehicle details, year, distance driven, city, asking price, number of owners, condition notes and photos, plus the history of changes, review decisions and reasons, and any inspection or verification records.
- Dealers: business display and legal names, city, contact phone number, team members and their roles. For a team invitation: the role offered, who created it, when it expires, whether it was used or revoked, and only a scrambled (hashed) form of the invitation code.
- Saved listings and cart contents, linked to your account.
- Your display name, if you choose to add one. It is optional, is not shown to other people, and you can remove it on your account page.
- Articles or catalogue drafts, if you write or edit content for EVONE.
- Listing reports (if switched on): your account, the listing, the kind of problem, any note you write and the time.

## Ordering accessories (switched off)

Ordering is not switched on, and only a test payment provider has been used. If it is switched on: we store your delivery name, mobile number and address, the items and amounts, the order, payment and refund status, and the payment provider's order and payment identifiers. The order amount and identifiers are exchanged with the payment provider (Razorpay is the intended one). EVONE does not collect or store card, UPI or bank details.

## Loan and insurance requests (switched off)

No real partner is connected and nothing is sent to one. If it is switched on: a signed-in person can ask for a loan or insurance contact. We store your name, phone number, city, the vehicle or loan amount and tenure you enter, which partners you ticked, the wording agreed to and its version, and the time. Only the partners you tick receive the request. An administrator sees your contact details only when another administrator has assigned the request to them, and reads are logged. You can withdraw each consent from your account page; withdrawing all of them erases the contact details. A withdrawal after sending is not passed to the partner automatically. Completing an account deletion request also erases these contact details. Consent and event records are kept.

## Charger reports (switched off)

Charging station information is demonstration data. If switched on, a signed-in person can report a problem with a station: we store your account, the station, the kind of problem, your note and the time. Administrators and moderators see the report without your identity. Your reports are in your data export.

## Photos

Photos upload directly from your browser to our storage provider. EVONE then resizes and re-encodes each one, which removes embedded details such as location, and attempts to delete the file you uploaded. Photos on published pages are delivered through our website and servers. When you preview your own uploads, or staff review them, the browser loads them directly from the storage provider.

Where the cleanup job is running and connected to storage, it removes an upload that was never finished after about a day. Files from rejected uploads are not deleted by the software. Removing a photo from a listing does not delete the stored copy.

## Records we create

- A record of certain account, staff and dealer actions: who, what, which record, the result and the time.
- A record of which notice emails were sent and when.
- Request logs: a request identifier, method, route pattern, result code and duration.
- If error monitoring is switched on, error reports carry an event name and technical identifiers only.
- Logs kept by hosting providers, which may include IP addresses: [WHAT PROVIDERS LOG AND FOR HOW LONG]

## Emails we send

- The sign-in code.
- If switched on, notices to sellers: that a new enquiry arrived, or that a listing was approved, refused or taken down, with the listing identifier and, for a refusal or takedown, the reason. They contain nothing about the buyer.
- If ordering and notices are switched on, notices to buyers that an order was paid, cancelled or refunded.

## What stays on your device

The list of models you choose to compare is kept in your browser's storage. Savings calculator values are sent to our servers to work out the estimate and are not saved.

## Who sees your data

- The seller you enquire with sees your message and email address, and the phone number if an older enquiry holds one. For a dealer listing, every active member of that dealer's team can see them.
- Everyone can see a published listing, including its city, condition notes and photos. An individual seller's published listings are also grouped on a public profile page under a random identifier. Dealer pages show the dealer's name, city and any current verification. EVONE does not publish your email address or phone number there, but anything you type into a listing is public.
- Administrators and moderators see listing and charger reports without the reporter's identity.
- EVONE reviewers see listings submitted to them. Administrators see dealer applications including the contact phone number, and account deletion requests with your sign-in email. People who operate our systems can access the database.
- If ordering is switched on, EVONE administrators see the delivery details of an order.

## Service providers

| Purpose | Provider in the current staging setup (confirm for production) | What it handles | Location |
|---|---|---|---|
| Website hosting | Vercel | Requests, including IP address | [LOCATION] |
| API, background jobs, database, usage counters | Railway | All account and site data | [LOCATION] |
| Photo storage | Cloudflare R2 | Photos, and your IP address when you upload one or open a private preview | [LOCATION] |
| Email | Resend, or another mail (SMTP) service | Your email address and the message | [LOCATION] |
| Error monitoring, if switched on | Sentry | Event names and technical identifiers | [LOCATION] |

While ordering and finance requests are switched off, EVONE does not take payments or collect loan or insurance enquiries. Disclosure to authorities or others: [LEGAL DISCLOSURE POLICY]

## How long we keep it

Retention periods: [RETENTION PERIOD FOR EACH KIND OF DATA]

The software does not delete or anonymise account data, enquiries, listings or activity records on a schedule. Where the cleanup job is running, the scheduled removals are expired sign-in records, sign-in limit records unused for two days, photo uploads never finished within a day, and unpaid order quotes, 24 hours after they expire. Removing a saved listing or cart item deletes that entry.

## Your choices

Where the account page is switched on, signed-in people can:

- See the enquiries they consented to and withdraw consent. This closes an open enquiry and removes your email address and any phone number from the seller's lists. The message remains, and a seller may already have noted your details.
- Download a copy of their data, including any reports they made. The file lists what it leaves out.
- Ask for account deletion, or cancel that request, including while it is being reviewed. Administrators record how it is being handled. Asking deletes nothing by itself. When an administrator marks a deletion request complete, the contact details on your loan and insurance requests are erased; the software erases nothing else at that point.

For correction, complaints, or without an account page, contact [PRIVACY CONTACT EMAIL]. Response time: [TIME LIMIT FOR PRIVACY REQUESTS]

## For counsel to add

Lawful basis and notice wording under Indian data protection law; children and minimum age; cross-border processing; breach notification; how to complain to a regulator; changes to this policy.
