import { Catalog, ProviderContext } from "../types";
import { categories, languages } from "./channels";

type CatalogParams = { signal?: AbortSignal; providerContext?: ProviderContext };

export async function catalog(params?: CatalogParams): Promise<Catalog[]> {
  if (!params?.providerContext) return [{ title: "All Channels", filter: "all" }];
  const values = await categories(params.providerContext, params.signal);
  return [
    { title: "All Channels", filter: "all" },
    ...values.map((title) => ({ title, filter: "category:" + encodeURIComponent(title) })),
  ];
}

export async function genres(params?: CatalogParams): Promise<Catalog[]> {
  if (!params?.providerContext) return [];
  const values = await languages(params.providerContext, params.signal);
  return values.map((title) => ({ title, filter: "language:" + encodeURIComponent(title) }));
}
