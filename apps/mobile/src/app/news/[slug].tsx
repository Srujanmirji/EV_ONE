import { useLocalSearchParams } from "expo-router";
import { Linking } from "react-native";
import { Loaded } from "../../components/states";
import { Badges, T, TextLink } from "../../components/ui";
import { ARTICLE_CATEGORY_LABEL, getArticle } from "../../lib/api";
import { formatReviewDate } from "../../lib/shared";
import { useLoad } from "../../lib/use-load";

export default function ArticleScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const query = useLoad(() => getArticle(slug), slug);

  return (
    <Loaded query={query} label="Loading article">
      {(article) => (
        <>
          <T variant="small">{ARTICLE_CATEGORY_LABEL[article.category]}</T>
          <T variant="h1">{article.title}</T>
          {article.isDemo ? <Badges items={[]} demo /> : null}
          <T variant="small">
            {article.byline} · {formatReviewDate(article.publishedAt)}
            {article.correctedAt
              ? ` · Corrected ${formatReviewDate(article.correctedAt)}`
              : ""}
          </T>
          {article.correctionNote ? (
            <T variant="muted">Correction: {article.correctionNote}</T>
          ) : null}
          {article.body.split(/\n\s*\n/).map((paragraph, index) => (
            <T key={index}>{paragraph}</T>
          ))}
          <T variant="h2">Sources</T>
          {article.citations.length ? (
            article.citations.map((source, index) => (
              <TextLink
                key={index}
                label={`${source.title} (${source.publisher})`}
                onPress={() => void Linking.openURL(source.url)}
              />
            ))
          ) : (
            <T variant="muted">No sources added yet.</T>
          )}
        </>
      )}
    </Loaded>
  );
}
