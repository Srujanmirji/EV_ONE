import { buttonClasses } from "@evone/ui";
import Link from "next/link";
import { exampleSavingsValues as example } from "@/lib/savings-form";

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

/**
 * A worked example from the calculator's own example inputs, with the inputs
 * stated beside it so it cannot read as a promise.
 */
export function SavingsBanner() {
  const km = Number(example.monthlyKm);
  const monthly =
    (km / Number(example.iceKmPerLitre)) *
      Number(example.fuelPriceInrPerLitre) -
    km * Number(example.evKwhPerKm) * Number(example.electricityInrPerKwh);
  const figures = [
    ["Monthly savings", monthly],
    ["Annual savings", monthly * 12],
    ["5-year savings", monthly * 60],
  ] as const;

  return (
    <div className="mx-auto w-full max-w-content px-4 py-6 sm:px-8">
      <section
        aria-labelledby="savings-heading"
        className="grid gap-8 rounded-card bg-linear-to-r from-ink to-graphite p-6 text-paper sm:p-10 lg:grid-cols-[1fr_1.4fr] lg:items-center"
      >
        <div>
          <h2
            id="savings-heading"
            className="font-display text-3xl font-semibold text-balance"
          >
            Electric Makes Financial Sense.
          </h2>
          <p className="mt-3 text-titanium">
            See how much you could save by switching to an electric vehicle.
          </p>
          <Link
            href="/calculator"
            className={buttonClasses(
              "secondary",
              "lg",
              "mt-6 focus-visible:outline-paper",
            )}
          >
            Calculate savings
          </Link>
        </div>
        <div>
          <dl className="grid gap-4 rounded-card border border-glass-line bg-glass p-5 sm:grid-cols-3">
            {figures.map(([label, value]) => (
              <div key={label}>
                <dd className="font-display text-2xl font-semibold">
                  {rupees.format(value)}
                </dd>
                <dt className="text-sm text-titanium">{label}</dt>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-sm text-titanium">
            Example only: {km.toLocaleString("en-IN")} km a month, petrol ₹
            {example.fuelPriceInrPerLitre}/L at {example.iceKmPerLitre} km/L,
            electricity ₹{example.electricityInrPerKwh}/kWh. An estimate, not a
            guarantee. Excludes maintenance, depreciation, charging losses and
            finance.
          </p>
        </div>
      </section>
    </div>
  );
}
