import { Catalog, ProviderContext } from "../types";

const catalogItems: Catalog[] = [
  { title: "Popular Movies", filter: "movie" },
  { title: "Popular Series", filter: "series" },
];

export async function catalog(_params?: {
  providerContext?: ProviderContext;
  signal?: AbortSignal;
}): Promise<Catalog[]> {
  return catalogItems;
}

export async function genres(_params?: {
  providerContext?: ProviderContext;
  signal?: AbortSignal;
}): Promise<Catalog[]> {
  return catalogItems;
}
