import {
  Placeholder,
  PolicyPage,
  policyMetadata,
  PolicySection,
} from "@/components/policy-page";

export const metadata = policyMetadata(
  "Terms of use (draft)",
  "Draft terms for using EVONE.",
);

export default function TermsPage() {
  return (
    <PolicyPage
      title="Terms of use"
      intro="How EVONE works today and the rules proposed for using it."
    >
      <PolicySection title="Who you are dealing with">
        <p>
          EVONE is operated by <Placeholder>company legal name</Placeholder> at{" "}
          <Placeholder>registered postal address</Placeholder>
        </p>
      </PolicySection>

      <PolicySection title="What EVONE is">
        <ul>
          <li>
            EVONE is a preview. Information may be incomplete and features may
            change or be unavailable.
          </li>
          <li>
            Used vehicle listings are for enquiries only. Buyer and seller
            arrange any viewing, sale and payment between themselves. EVONE does
            not take payments or deposits for vehicles.
          </li>
          <li>Accessory ordering may not be switched on.</li>
          <li>
            EVONE does not offer loans or insurance. A form to ask partners for
            contact may not be switched on.
          </li>
          <li>
            Charging station information, where shown, is demonstration data. Do
            not rely on it to plan a journey.
          </li>
          <li>
            A claimed range depends on the test standard shown with it. Savings
            figures are estimates from the values you enter, not offers.
          </li>
          <li>
            A verification badge refers to a particular check with its own date
            and expiry. It is not a guarantee of the vehicle’s condition.
          </li>
        </ul>
      </PolicySection>

      <PolicySection title="Proposed rules for users">
        <ul>
          <li>List only a vehicle you are allowed to sell.</li>
          <li>
            Describe it honestly and upload only photos you have the right to
            use.
          </li>
          <li>
            Use an enquirer’s contact details only to answer their enquiry.
          </li>
          <li>Do not send spam or try to get around site limits.</li>
        </ul>
        <p>
          Listings are reviewed before they are published and may be refused.
          Suspension and appeals:{" "}
          <Placeholder>suspension and appeal process</Placeholder>
        </p>
      </PolicySection>

      <PolicySection title="Still to be written by legal counsel">
        <ul>
          <li>
            <Placeholder>who may use EVONE, including minimum age</Placeholder>
          </li>
          <li>
            <Placeholder>rights in content that users upload</Placeholder>
          </li>
          <li>
            <Placeholder>warranties and limits of liability</Placeholder>
          </li>
          <li>
            <Placeholder>governing law and dispute resolution</Placeholder>
          </li>
          <li>
            <Placeholder>changes to these terms and effective date</Placeholder>
          </li>
        </ul>
      </PolicySection>
    </PolicyPage>
  );
}
