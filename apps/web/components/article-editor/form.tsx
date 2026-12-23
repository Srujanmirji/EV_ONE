"use client";

import { useRef, useState } from "react";
import { Button, SelectField, TextAreaField, TextField } from "@evone/ui";
import { ArticleCategory, ArticleDocument } from "@evone/contracts";
import { ArticleContent } from "@/components/articles/article-content";
import { categoryLabels } from "@/lib/articles";

const citationFields = [
  { key: "title", label: "Source title", type: "text" },
  { key: "publisher", label: "Publisher", type: "text" },
  { key: "url", label: "Source address (https)", type: "url" },
  { key: "checkedAt", label: "Date checked", type: "date" },
] as const;

function documentFromForm(form: FormData, rows: number[]) {
  const text = (key: string) => String(form.get(key) ?? "").trim();
  return {
    slug: text("slug"),
    title: text("title"),
    summary: text("summary"),
    category: text("category"),
    byline: text("byline"),
    body: text("body").replaceAll("\r\n", "\n"),
    citations: rows.map((row) =>
      Object.fromEntries(
        citationFields.map(({ key }) => [key, text(`citations.${row}.${key}`)]),
      ),
    ),
  };
}

export function ArticleForm({
  initial,
  busy,
  onSave,
  onDirty,
  saveLabel = "Save draft",
}: {
  initial: ArticleDocument | null;
  busy: boolean;
  onSave: (document: ArticleDocument) => void;
  onDirty: () => void;
  saveLabel?: string;
}) {
  const [rows, setRows] = useState(
    () => initial?.citations.map((_, index) => index) ?? [],
  );
  const nextRow = useRef(rows.length);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<ArticleDocument | null>(null);
  const summary = useRef<HTMLDivElement>(null);

  const read = (form: HTMLFormElement) => {
    const parsed = ArticleDocument.safeParse(
      documentFromForm(new FormData(form), rows),
    );
    if (parsed.success) {
      setErrors({});
      return parsed.data;
    }
    setErrors(
      Object.fromEntries(
        parsed.error.issues.map((issue) => {
          const [first, index, field] = issue.path;
          return [
            first === "citations" && typeof index === "number"
              ? `citations.${rows[index]}.${String(field)}`
              : String(first),
            "Fill this in correctly.",
          ];
        }),
      ),
    );
    requestAnimationFrame(() => summary.current?.focus());
    return null;
  };

  return (
    <form
      noValidate
      className="space-y-5"
      onChange={() => {
        setPreview(null);
        onDirty();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        const document = read(event.currentTarget);
        if (document) onSave(document);
      }}
    >
      {Object.keys(errors).length ? (
        <div ref={summary} role="alert" tabIndex={-1} className="text-danger">
          Check the highlighted fields.
        </div>
      ) : null}
      <TextField
        label="Title"
        name="title"
        required
        maxLength={160}
        defaultValue={initial?.title}
        disabled={busy}
        error={errors.title}
      />
      <TextField
        label="Web address name"
        hint="Lowercase words joined by hyphens."
        name="slug"
        required
        maxLength={120}
        defaultValue={initial?.slug}
        disabled={busy}
        error={errors.slug}
      />
      <SelectField
        label="Type"
        name="category"
        defaultValue={initial?.category ?? "NEWS"}
        disabled={busy}
        error={errors.category}
      >
        {ArticleCategory.options.map((value) => (
          <option key={value} value={value}>
            {categoryLabels[value]}
          </option>
        ))}
      </SelectField>
      <TextField
        label="Author name"
        name="byline"
        required
        maxLength={120}
        defaultValue={initial?.byline}
        disabled={busy}
        error={errors.byline}
      />
      <TextAreaField
        label="Summary"
        name="summary"
        required
        rows={3}
        maxLength={320}
        defaultValue={initial?.summary}
        disabled={busy}
        error={errors.summary}
      />
      <TextAreaField
        label="Article text"
        hint="Plain text. Leave a blank line between paragraphs."
        name="body"
        required
        rows={16}
        maxLength={20000}
        defaultValue={initial?.body}
        disabled={busy}
        error={errors.body}
      />
      {rows.map((row, position) => {
        const source = initial?.citations[row];
        return (
          <fieldset
            key={row}
            className="space-y-4 rounded-card border border-line p-4"
          >
            <legend className="px-1 font-semibold">
              Source {position + 1}
            </legend>
            {citationFields.map(({ key, label, type }) => (
              <TextField
                key={key}
                label={label}
                type={type}
                name={`citations.${row}.${key}`}
                required
                defaultValue={source?.[key]}
                disabled={busy}
                error={errors[`citations.${row}.${key}`]}
              />
            ))}
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => {
                setRows(rows.filter((item) => item !== row));
                setPreview(null);
                onDirty();
              }}
            >
              Remove source {position + 1}
            </Button>
          </fieldset>
        );
      })}
      <p className="text-sm text-secondary">
        At least one source is needed before review.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          variant="secondary"
          disabled={busy || rows.length >= 15}
          onClick={() => {
            // Offset past the saved citations so a new row starts empty.
            const row = nextRow.current++;
            setRows([...rows, row]);
            onDirty();
          }}
        >
          Add source
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={(event) => setPreview(read(event.currentTarget.form!))}
        >
          Preview
        </Button>
        <Button type="submit" disabled={busy}>
          {saveLabel}
        </Button>
      </div>
      {preview ? (
        <section
          aria-label="Preview"
          className="rounded-card border border-control p-4 sm:p-6"
        >
          <p className="text-sm text-secondary">
            Preview · {categoryLabels[preview.category]} · {preview.byline}
          </p>
          <h3 className="mt-2 font-display text-2xl font-semibold break-words">
            {preview.title}
          </h3>
          <p className="my-4 break-words text-secondary">{preview.summary}</p>
          <ArticleContent body={preview.body} citations={preview.citations} />
        </section>
      ) : null}
    </form>
  );
}
