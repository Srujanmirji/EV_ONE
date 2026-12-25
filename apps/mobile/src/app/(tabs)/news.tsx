import type { ArticleCategory } from "@evone/contracts";
import { useState } from "react";
import { ArticleCard } from "../../components/cards";
import { PagedList } from "../../components/states";
import { Chips } from "../../components/ui";
import { ARTICLE_CATEGORY_LABEL, listArticles } from "../../lib/api";
import { usePaged } from "../../lib/use-load";

export default function NewsScreen() {
  const [category, setCategory] = useState<ArticleCategory>();
  const query = usePaged(
    (cursor) => listArticles({ category }, cursor),
    `${category}`,
  );
  return (
    <PagedList
      query={query}
      label="Loading articles"
      emptyTitle="No articles"
      emptyText="Nothing is published here yet."
      keyOf={(article) => article.slug}
      render={(article) => <ArticleCard article={article} />}
      header={
        <Chips
          label="Category"
          options={
            Object.entries(ARTICLE_CATEGORY_LABEL) as [
              ArticleCategory,
              string,
            ][]
          }
          value={category}
          onChange={setCategory}
        />
      }
    />
  );
}
