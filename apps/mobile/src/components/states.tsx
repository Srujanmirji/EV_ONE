import type { ReactElement, ReactNode } from "react";
import { FlatList, View } from "react-native";
import type { Failure } from "../lib/use-load";
import { Button, Empty, ErrorView, Loading, Screen, styles } from "./ui";

interface Loadable<D> {
  data: D | undefined;
  error: Failure | undefined;
  loading: boolean;
  reload: () => void;
}

/** One place for a detail screen's loading, error and ready states. */
export function Loaded<D>({
  query,
  label,
  children,
}: {
  query: Loadable<D>;
  label: string;
  children: (data: D) => ReactNode;
}) {
  return (
    <Screen onRefresh={query.reload}>
      {query.data !== undefined ? (
        children(query.data)
      ) : query.error ? (
        <ErrorView failure={query.error} onRetry={query.reload} />
      ) : (
        <Loading label={label} />
      )}
    </Screen>
  );
}

/** A paged list with its loading, empty, error and "load more" states. */
export function PagedList<I>({
  query,
  header,
  label,
  emptyTitle,
  emptyText,
  keyOf,
  render,
}: {
  query: Loadable<unknown> & {
    items: I[];
    hasMore: boolean;
    loadingMore: boolean;
    moreError: Failure | undefined;
    loadMore: () => void;
  };
  header?: ReactElement;
  label: string;
  emptyTitle: string;
  emptyText: string;
  keyOf: (item: I) => string;
  render: (item: I) => ReactElement;
}) {
  return (
    <FlatList
      data={query.items}
      keyExtractor={keyOf}
      renderItem={({ item }) => render(item)}
      contentContainerStyle={styles.screen}
      keyboardShouldPersistTaps="handled"
      refreshing={false}
      onRefresh={query.reload}
      ListHeaderComponent={header}
      ListEmptyComponent={
        query.loading ? (
          <Loading label={label} />
        ) : query.error ? (
          <ErrorView failure={query.error} onRetry={query.reload} />
        ) : (
          <Empty title={emptyTitle}>{emptyText}</Empty>
        )
      }
      ListFooterComponent={
        query.items.length && query.hasMore ? (
          <View style={styles.gapSmall}>
            {query.moreError ? (
              <ErrorView failure={query.moreError} onRetry={query.loadMore} />
            ) : (
              <Button
                label={query.loadingMore ? "Loading more" : "Load more"}
                busy={query.loadingMore}
                onPress={query.loadMore}
                secondary
              />
            )}
          </View>
        ) : undefined
      }
    />
  );
}
