import {
  Placeholder,
  PolicyPage,
  policyMetadata,
  PolicySection,
} from "@/components/policy-page";
import { listingReviewEnabled } from "@/lib/listing-review/config";

// Read the switch when the page is served, not when it is built.
export const dynamic = "force-dynamic";

export const metadata = policyMetadata(
  "Support (draft)",
  "How to get help with EVONE. Contact details are not yet confirmed.",
);

export default function SupportPage() {
  return (
    <PolicyPage
      title="Support"
      intro="Help with signing in, enquiries and listings. Contact details are not confirmed yet."
    >
      <PolicySection title="Contact">
        <ul>
          <li>
            Email: <Placeholder>support email address</Placeholder>
          </li>
          <li>
            Phone: <Placeholder>support phone number</Placeholder>
          </li>
          <li>
            Hours and response time:{" "}
            <Placeholder>support hours and response time</Placeholder>
          </li>
          <li>
            Complaints:{" "}
            <Placeholder>grievance officer name and contact</Placeholder>
          </li>
        </ul>
      </PolicySection>

      <PolicySection title="Common questions">
        <ul>
          <li>
            Sign-in code: it expires after five minutes and allows three tries.
            Request a new one if it has expired or the tries are used up. A
            sign-in lasts one hour.
          </li>
          <li>
            Enquiries: the seller decides whether and when to contact you. Where
            the account page is switched on, you can withdraw consent there.
          </li>
          <li>
            A listing that looks wrong or dishonest:{" "}
            {listingReviewEnabled()
              ? "open the listing and use “Report this listing”. You need to sign in."
              : "there is no report button yet. Use the contact above and include the page address."}
          </li>
        </ul>
      </PolicySection>

      <PolicySection title="Stay safe when buying">
        <p>
          Never pay a deposit before you have seen the vehicle and its papers.
        </p>
      </PolicySection>
    </PolicyPage>
  );
}
