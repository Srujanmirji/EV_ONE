# Privacy policy

> **DRAFT. Needs legal sign-off. Do not publish as it stands.** Describes the code at commit `fefad50` (2026-12-25). `[SQUARE BRACKETS]` mark facts the owner or counsel must supply.

Effective date: [EFFECTIVE DATE]

## Who is responsible

- Operator: [COMPANY LEGAL NAME]
- Registered address: [REGISTERED POSTAL ADDRESS]
- Privacy contact: [PRIVACY CONTACT EMAIL]
- Grievance officer: [NAME AND CONTACT]

Some features described below may not be switched on.

## Signing in

You sign in with your email address and a six-digit code sent to it. EVONE does not ask for a password or your name.

- We store your email address. The code is stored encrypted and expires after five minutes.
- A sign-in lasts one hour. We keep a record of it with its start and expiry times and your IP address. Signing out removes it. There is no scheduled removal of expired sign-in records; one is deleted if that expired sign-in is presented again.
- A sign-in cookie keeps you signed in. EVONE uses no advertising or analytics cookies or trackers.
- To limit abuse of sign-in, we record your IP address with the sign-in step requested, and count attempts against scrambled (hashed) forms of your email and IP address. Where the background cleanup job is running, it removes these records after two days without use.
- Some other actions are limited by counters tied to a hashed account identifier or IP address. They expire within one day.

## What you give us

- Enquiries: your message, your account email address, the listing, and when and to which consent wording you agreed. Older enquiries may hold a phone number.
- Listings: vehicle details, year, distance driven, city, asking price, number of owners, condition notes and photos, plus the history of changes, review decisions and reasons, and any inspection or verification records.
- Dealers: business display and legal names, city, contact phone number, team members, their roles and invitations.
- Saved listings and cart contents, linked to your account.
- Articles or catalogue drafts, if you write or edit content for EVONE.

## Photos

Photos upload directly from your browser to our storage provider. EVONE then resizes and re-encodes each one, which removes embedded details such as location, and attempts to delete the file you uploaded. Photos on published pages are delivered through our website and servers. When you preview your own uploads, or staff review them, the browser loads them directly from the storage provider.

Where the cleanup job is running and connected to storage, it removes an upload that was never finished after about a day. Files from rejected uploads are not deleted by the software. Removing a photo from a listing does not delete the stored copy.

## Records we create

- A record of certain account, staff and dealer actions: who, what, which record, the result and the time.
- A record of which notice emails were sent to sellers and when.
- Request logs: a request identifier, method, route pattern, result code and duration.
- If error monitoring is switched on, error reports carry an event name and technical identifiers only.
- Logs kept by hosting providers, which may include IP addresses: [WHAT PROVIDERS LOG AND FOR HOW LONG]

## Emails we send

- The sign-in code.
- If switched on, notices to sellers: that a new enquiry arrived, or that a listing was approved or refused, with the listing identifier and, for a refusal, the reason. They contain nothing about the buyer.

## What stays on your device

The list of models you choose to compare is kept in your browser's storage. Savings calculator values are sent to our servers to work out the estimate and are not saved.

## Who sees your data

- The seller you enquire with sees your message and email address. For a dealer listing, every active member of that dealer's team can see them.
- Everyone can see a published listing, including its city, condition notes and photos. An individual seller's published listings are also grouped on a public profile page under a random identifier. Dealer pages show the dealer's name, city and any current verification. EVONE does not publish your email address or phone number there, but anything you type into a listing is public.
- EVONE reviewers see listings submitted to them. Administrators see dealer applications including the contact phone number, and account deletion requests with your sign-in email. People who operate our systems can access the database.

## Service providers

| Purpose | Provider in the current staging setup (confirm for production) | What it handles | Location |
|---|---|---|---|
| Website hosting | Vercel | Requests, including IP address | [LOCATION] |
| API, background jobs, database, usage counters | Railway | All account and site data | [LOCATION] |
| Photo storage | Cloudflare R2 | Photos, and your IP address when you upload one or open a private preview | [LOCATION] |
| Email | Resend, or another mail (SMTP) service | Your email address and the message | [LOCATION] |
| Error monitoring, if switched on | Sentry | Event names and technical identifiers | [LOCATION] |

EVONE does not take payments and does not collect loan or insurance enquiries. Disclosure to authorities or others: [LEGAL DISCLOSURE POLICY]

## How long we keep it

Retention periods: [RETENTION PERIOD FOR EACH KIND OF DATA]

The software does not delete or anonymise account data, enquiries, listings or activity records on a schedule. Where the cleanup job is running, the scheduled removals are sign-in and usage-limit counters unused for two days, and photo uploads never finished within a day. Removing a saved listing or cart item deletes that entry.

## Your choices

Where the account page is switched on, signed-in people can:

- See the enquiries they consented to and withdraw consent. This closes an open enquiry and removes your email address from the seller's lists. The message remains, and a seller may already have noted your details.
- Download a copy of their data. The file lists what it leaves out.
- Ask for account deletion, or cancel that request, including while it is being reviewed. Administrators record how it is being handled. Nothing is deleted automatically.

For correction, complaints, or without an account page, contact [PRIVACY CONTACT EMAIL]. Response time: [TIME LIMIT FOR PRIVACY REQUESTS]

## For counsel to add

Lawful basis and notice wording under Indian data protection law; children and minimum age; cross-border processing; breach notification; how to complain to a regulator; changes to this policy.
