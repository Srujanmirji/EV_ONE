import { router, type Href } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import {
  ArticleCard,
  ListingCard,
  ModelCard,
  ProductCard,
} from "../../components/cards";
import {
  Button,
  ErrorView,
  Loading,
  Screen,
  T,
  TextLink,
} from "../../components/ui";
import {
  listArticles,
  listListings,
  listModels,
  listProducts,
  type Page,
} from "../../lib/api";
import { colors, fonts, radius } from "../../lib/theme";
import { useLoad } from "../../lib/use-load";

const PREVIEW = 2;

export default function HomeScreen() {
  // Loaded separately: one slow or failed request only affects its section.
  const used = useLoad(() => listListings({ sort: "YEAR_DESC" }), "used");
  const models = useLoad(() => listModels({}), "models");
  const products = useLoad(() => listProducts({}), "products");
  const news = useLoad(() => listArticles({}), "news");
  const reload = () =>
    [used, models, products, news].forEach((q) => q.reload());

  return (
    <Screen onRefresh={reload}>
      <View style={styles.hero}>
        <T style={styles.eyebrow}>THE EV ECOSYSTEM</T>
        <T accessibilityRole="header" style={styles.headline}>
          Everything EV.
        </T>
        <T style={styles.subhead}>One Premium Platform.</T>
        <T style={styles.heroText}>
          Buy, sell and explore electric vehicles and accessories, all in one
          place.
        </T>
        <Button
          label="Explore Used EVs"
          secondary
          onPress={() => router.push("/used")}
        />
      </View>

      <Button
        label="Calculate your savings"
        onPress={() => router.push("/calculator")}
      />

      <Section
        title="Quality Pre-Owned EVs"
        href="/used"
        query={used}
        empty="No used EVs are listed yet."
        render={(item) => <ListingCard key={item.id} listing={item} />}
      />
      <Section
        title="Discover What's Next"
        href="/evs"
        query={models}
        empty="No models are published yet."
        render={(item) => <ModelCard key={item.id} model={item} />}
      />
      <Section
        title="Accessories"
        href="/shop"
        query={products}
        empty="No accessories are published yet."
        render={(item) => <ProductCard key={item.id} product={item} />}
      />
      <Section
        title="News and reviews"
        href="/news"
        query={news}
        empty="No articles are published yet."
        render={(item) => <ArticleCard key={item.slug} article={item} />}
      />
    </Screen>
  );
}

function Section<I>({
  title,
  href,
  query,
  empty,
  render,
}: {
  title: string;
  href: Href;
  query: ReturnType<typeof useLoad<Page<I>>>;
  empty: string;
  render: (item: I) => ReactNode;
}) {
  return (
    <View style={styles.section}>
      <T variant="h2">{title}</T>
      {query.error ? (
        <ErrorView failure={query.error} onRetry={query.reload} />
      ) : !query.data ? (
        <Loading label={`Loading ${title}`} />
      ) : query.data.items.length === 0 ? (
        <T variant="muted">{empty}</T>
      ) : (
        <>
          {query.data.items.slice(0, PREVIEW).map(render)}
          <TextLink
            label={`View all: ${title}`}
            onPress={() => router.navigate(href)}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    backgroundColor: colors.graphite,
    borderRadius: radius.card,
    padding: 20,
    gap: 8,
  },
  eyebrow: {
    fontFamily: fonts.bold,
    fontSize: 12,
    letterSpacing: 2,
    color: colors.titanium,
  },
  headline: {
    fontFamily: fonts.displayBold,
    fontSize: 36,
    lineHeight: 42,
    color: colors.paper,
  },
  subhead: {
    fontFamily: fonts.displayLight,
    fontSize: 28,
    lineHeight: 34,
    color: colors.paper,
  },
  heroText: { color: colors.titanium, marginBottom: 8 },
  section: { gap: 12, marginTop: 12 },
});
