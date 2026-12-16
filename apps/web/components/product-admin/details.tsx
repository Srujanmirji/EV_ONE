"use client";
import { useState } from "react";
import {
  Button,
  Checkbox,
  SelectField,
  TextAreaField,
  TextField,
} from "@evone/ui";
import {
  ProductCategoryCreateRequest,
  ProductFields,
  type AdminProductListResponse,
} from "@evone/contracts";
import { paiseToInput, priceToPaise } from "@/lib/sell/values";

const messages: Record<string, string> = {
  sku: "Enter a SKU of up to 64 characters.",
  slug: "Use lowercase letters, numbers and single hyphens, for example type-2-cable.",
  name: "Enter a name of up to 200 characters.",
  description: "Enter a description of up to 5,000 characters.",
  categoryId: "Choose a category.",
  pricePaise: "Enter a price above zero, with at most two decimal places.",
  taxClass: "Enter a tax class of up to 64 characters.",
};
type Errors = Partial<Record<string, string>>;
const errorsFrom = (issues: { path: PropertyKey[] }[]): Errors =>
  Object.fromEntries(
    issues.map(({ path }) => [String(path[0]), messages[String(path[0])]]),
  );

export function DetailsForm({
  initial,
  categories,
  busy,
  onSave,
}: {
  initial: ProductFields | null;
  categories: AdminProductListResponse["data"]["categories"];
  busy: boolean;
  onSave: (fields: ProductFields) => void;
}) {
  const [values, setValues] = useState({
    name: initial?.name ?? "",
    price: initial ? paiseToInput(initial.pricePaise) : "",
    sku: initial?.sku ?? "",
    slug: initial?.slug ?? "",
    categoryId: initial?.categoryId ?? "",
    taxClass: initial?.taxClass ?? "",
    description: initial?.description ?? "",
  });
  const [active, setActive] = useState(initial?.active ?? false);
  const [errors, setErrors] = useState<Errors>({});
  const bind = (key: keyof typeof values) => ({
    value: values[key],
    disabled: busy,
    error: errors[key === "price" ? "pricePaise" : key],
    onChange: (event: { target: { value: string } }) =>
      setValues({ ...values, [key]: event.target.value }),
  });
  return (
    <form
      noValidate
      aria-label="Product details"
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        const { price, ...rest } = values;
        const parsed = ProductFields.safeParse({
          ...rest,
          active,
          pricePaise: priceToPaise(price) ?? "",
        });
        setErrors(parsed.success ? {} : errorsFrom(parsed.error.issues));
        if (parsed.success) onSave(parsed.data);
      }}
    >
      <TextField label="Name" maxLength={200} {...bind("name")} />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          label="Price (₹)"
          hint="Rupees, for example 1499 or 1499.50."
          inputMode="decimal"
          maxLength={16}
          {...bind("price")}
        />
        <SelectField label="Category" {...bind("categoryId")}>
          <option value="">Choose a category</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </SelectField>
        <TextField label="SKU" maxLength={64} {...bind("sku")} />
        <TextField
          label="Web address"
          hint="Lowercase with hyphens."
          maxLength={160}
          {...bind("slug")}
        />
        <TextField
          label="Tax class"
          hint="Free text until GST classes are agreed."
          maxLength={64}
          {...bind("taxClass")}
        />
      </div>
      <TextAreaField
        label="Description"
        rows={4}
        maxLength={5000}
        {...bind("description")}
      />
      <Checkbox
        label="Active"
        checked={active}
        disabled={busy}
        onChange={(event) => setActive(event.target.checked)}
      />
      <Button type="submit" disabled={busy}>
        {initial ? "Save details" : "Create product"}
      </Button>
    </form>
  );
}

export function CategoryForm({
  busy,
  onCreate,
}: {
  busy: boolean;
  onCreate: (input: ProductCategoryCreateRequest) => Promise<boolean>;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  return (
    <form
      noValidate
      className="space-y-4 border-t border-line pt-5"
      onSubmit={(event) => {
        event.preventDefault();
        const slug = name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "");
        const parsed = ProductCategoryCreateRequest.safeParse({ name, slug });
        setError(
          parsed.success
            ? undefined
            : "Enter a category name with letters or numbers, up to 160 characters.",
        );
        if (parsed.success)
          void onCreate(parsed.data).then((ok) => ok && setName(""));
      }}
    >
      <TextField
        label="New category"
        value={name}
        maxLength={160}
        disabled={busy}
        error={error}
        onChange={(event) => setName(event.target.value)}
      />
      <Button type="submit" variant="secondary" disabled={busy}>
        Add category
      </Button>
    </form>
  );
}
