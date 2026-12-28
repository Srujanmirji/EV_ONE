import {
  Placeholder,
  PolicyPage,
  policyMetadata,
  PolicySection,
} from "@/components/policy-page";

export const metadata = policyMetadata(
  "Privacy (draft)",
  "Draft description of the personal data EVONE collects, shares and keeps.",
);

// Every statement here describes current code. Change the code, change this.
export default function PrivacyPage() {
  return (
    <PolicyPage
      title="Privacy"
      intro="What EVONE collects, who sees it and how long it stays. Some features described here may not be switched on yet."
    >
      <PolicySection title="Who is responsible">
        <ul>
          <li>
            Operator: <Placeholder>company legal name</Placeholder>
          </li>
          <li>
            Address: <Placeholder>registered postal address</Placeholder>
          </li>
          <li>
            Privacy contact:{" "}
            <Placeholder>privacy contact email address</Placeholder>
          </li>
        </ul>
      </PolicySection>

      <PolicySection title="Signing in">
        <p>
          You sign in with your email address and a six-digit code sent to it.
          EVONE does not ask for a password or your name to sign in.
        </p>
        <ul>
          <li>
            We store your email address. The code is stored encrypted and
            expires after five minutes.
          </li>
          <li>
            A sign-in lasts one hour. We keep a record of it with its start and
            expiry times and your IP address. Signing out removes it. Where the
            background cleanup job is running, it removes expired sign-in
            records every hour; one is also deleted if that expired sign-in is
            presented again.
          </li>
          <li>
            A sign-in cookie keeps you signed in. EVONE uses no advertising or
            analytics cookies or trackers.
          </li>
          <li>
            To limit abuse of sign-in, we record your IP address with the
            sign-in step requested, and count attempts against scrambled
            (hashed) forms of your email and IP address. Where the background
            cleanup job is running, it removes these records after two days
            without use.
          </li>
          <li>
            Some other actions are limited using counters tied to a hashed
            account identifier or IP address. They expire within one day.
          </li>
        </ul>
      </PolicySection>

      <PolicySection title="What you give us">
        <ul>
          <li>
            Enquiries: your message, your account email address, the listing,
            and when and to which consent wording you agreed. Older enquiries
            may hold a phone number.
          </li>
          <li>
            Listings: vehicle details, year, distance driven, city, asking
            price, number of owners, condition notes and photos, plus the
            history of changes, review decisions and reasons, and any inspection
            or verification records.
          </li>
          <li>
            When you submit a listing you confirm a seller declaration. We store
            its wording version, the listing revision, your account and the
            time.
          </li>
          <li>
            Dealers: business display and legal names, city, contact phone
            number, team members and their roles. For a team invitation we store
            the role offered, who created it, when it expires, whether it was
            used or revoked, and only a scrambled (hashed) form of the
            invitation code.
          </li>
          <li>Saved listings and cart contents, linked to your account.</li>
          <li>
            Your display name, if you choose to add one. It is optional, is not
            shown to other people, and you can remove it on your account page.
          </li>
          <li>
            Articles or catalogue drafts, if you write or edit content for
            EVONE.
          </li>
          <li>
            Listing reports, if switched on: your account, the listing, the kind
            of problem, any note you write and the time.
          </li>
        </ul>
      </PolicySection>

      <PolicySection title="Ordering accessories">
        <p>
          Ordering may not be switched on. If it is, we store your delivery
          name, mobile number and address, the items and amounts, the order,
          payment and refund status, and the payment provider’s order and
          payment identifiers. The order amount and identifiers are exchanged
          with the payment provider (Razorpay is the intended one). EVONE does
          not collect or store card, UPI or bank details.
        </p>
      </PolicySection>

      <PolicySection title="Loan and insurance requests">
        <p>
          These may not be switched on, and no real partner is connected. If
          switched on, a signed-in person can ask for a loan or insurance
          contact. We store your name, phone number, city, the vehicle or loan
          amount and tenure you enter, which partners you ticked, the wording
          you agreed to and the time.
        </p>
        <ul>
          <li>Only the partners you tick receive the request.</li>
          <li>
            An administrator sees your contact details only when another
            administrator has assigned the request to them, and those reads are
            logged.
          </li>
          <li>
            You can withdraw each consent from your account page. Withdrawing
            all of them erases the contact details. A withdrawal after sending
            is not passed to the partner automatically. Consent and event
            records are kept.
          </li>
        </ul>
      </PolicySection>

      <PolicySection title="Charger reports">
        <p>
          Charging station information is demonstration data. If reporting is
          switched on, a signed-in person can report a problem with a station:
          we store your account, the station, the kind of problem, your note and
          the time.
        </p>
      </PolicySection>

      <PolicySection title="Photos">
        <p>
          Photos upload directly from your browser to our storage provider,
          which sees your IP address. Photos on published pages are delivered
          through our website and servers. When you preview your own uploads, or
          staff review them, the browser loads them directly from the storage
          provider.
        </p>
        <p>
          An uploaded photo is resized and re-encoded, which removes embedded
          details such as location. After that succeeds, we attempt to delete
          the file you uploaded. Where the background cleanup job is running and
          connected to photo storage, it removes an upload that was never
          finished, with its record, after about a day. Files from rejected
          uploads are not deleted by the software. Removing a photo from a
          listing does not delete the stored copy.
        </p>
      </PolicySection>

      <PolicySection title="Records we create">
        <ul>
          <li>
            A record of certain account, staff and dealer actions: who, what, on
            which record, the result and the time.
          </li>
          <li>
            A record of which notice emails were sent to sellers and buyers, and
            when.
          </li>
          <li>
            Request logs: a request identifier, method, route pattern, result
            code and duration.
          </li>
          <li>
            If error monitoring is switched on, error reports carry an event
            name and technical identifiers only.
          </li>
          <li>
            Logs kept by hosting providers, which may include IP addresses:{" "}
            <Placeholder>
              what hosting providers log and for how long
            </Placeholder>
          </li>
        </ul>
      </PolicySection>

      <PolicySection title="Emails we send">
        <ul>
          <li>The sign-in code.</li>
          <li>
            If switched on, notices to sellers about a new enquiry, or about an
            approved, refused or taken-down listing. They carry the listing
            identifier and, for a refusal or takedown, the reason. They contain
            nothing about the buyer.
          </li>
          <li>
            If ordering and notices are switched on, notices to buyers that an
            order was paid, cancelled or refunded.
          </li>
        </ul>
      </PolicySection>

      <PolicySection title="What stays on your device">
        <p>
          The list of models you choose to compare is kept in your browser’s
          storage. Savings calculator values are sent to our servers to work out
          the estimate and are not saved.
        </p>
      </PolicySection>

      <PolicySection title="Who sees your data">
        <ul>
          <li>
            The seller you enquire with sees your message and email address, and
            the phone number if an older enquiry holds one. For a dealer
            listing, every active member of that dealer’s team can see them.
          </li>
          <li>
            Everyone can see a published listing, including its city, condition
            notes and photos. An individual seller’s published listings are also
            grouped on a public profile page under a random identifier. Dealer
            pages show the dealer’s name, city and any current verification.
            EVONE does not publish your email address or phone number there, but
            anything you type into a listing is public.
          </li>
          <li>
            Administrators and moderators see listing and charger reports
            without the reporter’s identity.
          </li>
          <li>
            EVONE reviewers see listings submitted to them, administrators see
            dealer applications including the contact phone number and account
            deletion requests with your sign-in email, and people who operate
            our systems can access the database.
          </li>
          <li>
            If ordering is switched on, EVONE administrators see the delivery
            details of an order.
          </li>
          <li>
            Service providers handle data to run EVONE: email delivery (your
            address and the message sent to you), photo storage, hosting, the
            database, the queue that holds usage counters and, if switched on,
            error monitoring. Where email is sent through Resend, Resend
            processes your address and the message. Providers and the countries
            where they process data:{" "}
            <Placeholder>service provider names and locations</Placeholder>
          </li>
        </ul>
        <p>
          While ordering and finance requests are switched off, EVONE does not
          take payments or collect loan or insurance enquiries. Any other
          disclosure, such as to authorities:{" "}
          <Placeholder>legal disclosure policy</Placeholder>
        </p>
      </PolicySection>

      <PolicySection title="How long we keep it">
        <p>
          No retention periods have been decided:{" "}
          <Placeholder>retention periods for each kind of data</Placeholder>
        </p>
        <p>
          The software does not delete or anonymise account data, enquiries,
          listings or activity records on a schedule. Where the background
          cleanup job is running, the scheduled removals are expired sign-in
          records, sign-in limit records left unused for two days, photo uploads
          never finished within a day, and unpaid order quotes, 24 hours after
          they expire. Removing a saved listing or a cart item does delete that
          entry.
        </p>
      </PolicySection>

      <PolicySection title="Your choices">
        <p>
          Where the account page is switched on, signed-in people can use it to:
        </p>
        <ul>
          <li>
            See the enquiries they consented to and withdraw consent. This
            closes the enquiry and removes your email address and any phone
            number from the seller’s lists. The message remains, and a seller
            may already have noted your details.
          </li>
          <li>
            Download a copy of their data, including any reports they made. The
            file lists what it leaves out.
          </li>
          <li>
            Ask for account deletion, or cancel that request, including while it
            is being reviewed. Asking deletes nothing by itself. When an
            administrator marks a deletion request complete, the contact details
            on your loan and insurance requests are erased; the software erases
            nothing else at that point.
          </li>
        </ul>
        <p>
          For correction, complaints, or if you have no account page, contact{" "}
          <Placeholder>privacy contact email address</Placeholder> Response
          time: <Placeholder>time limit for privacy requests</Placeholder>
        </p>
      </PolicySection>
    </PolicyPage>
  );
}
