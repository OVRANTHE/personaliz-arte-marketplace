import { queryOptions } from "@tanstack/react-query";
import { getBestSellerIds, getProduct, getStoreInfo, listProducts } from "./catalog.functions";

export const catalogQuery = queryOptions({
  queryKey: ["public-products"],
  queryFn: () => listProducts(),
  staleTime: 0,
  refetchOnWindowFocus: true,
});

export const productQuery = (slug: string) =>
  queryOptions({
    queryKey: ["public-product", slug],
    queryFn: () => getProduct({ data: { slug } }),
    staleTime: 0,
  });

export const storeInfoQuery = queryOptions({
  queryKey: ["public-store-info"],
  queryFn: () => getStoreInfo(),
  staleTime: 5 * 60_000,
});

export const bestSellersQuery = queryOptions({
  queryKey: ["public-best-sellers"],
  queryFn: () => getBestSellerIds(),
  staleTime: 10 * 60_000,
});
