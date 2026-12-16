# EV-036 — Seller and verified dealer profiles (local)

Status: in progress. Built and verified locally with fictional data under the 2026-12-16 owner exception.

## Acceptance
Covered by `apps/api/test/seller-profiles.integration.test.ts`:

| Case | Result |
|---|---|
| Individual listing | labelled individual; profile URL uses a public ID, not the user ID |
| Dealer listing | labelled dealer; on the dealer profile, not on the member's personal profile |
| Approved dealer, current check | "Verified dealer" with what was checked, date and expiry |
| Approved dealer, expired check | no verified claim |
| Pending or suspended dealer | 404 |
| Dealer suspended after publishing | profile, listing page and search results all drop it |
| Suspended seller | 404 |
| Member removed from the dealer | their listings for it are hidden |
| Dealer suspended or member removed | the member's inbox stops showing buyers' phone numbers |
| Approval of a listing whose dealer was suspended meanwhile | refused by the database |
| Listing created under a dealer the seller does not belong to | refused by the database |
| Published listing moved under a dealer | refused by the database |
| `APPROVED` without scope, date and expiry | refused by the database |

## Also checked
- Browser: dealer profile at 375 px, seller profile at 1280 px, link from listing detail.

## Not done
- Dealer application, admin approval screen, staff invites and the dealer console. Dealer rows can only be created directly in the database today.
- Choosing a dealer when creating a listing in the sell wizard.
- Identity verification of individual sellers. The profile page says so.
- Profile pagination. Profiles show the 50 newest listings.

## Required before production
- A staffed dealer verification process and legally approved wording for "Verified dealer".
