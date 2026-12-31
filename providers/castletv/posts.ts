import { Post, ProviderContext } from "../types";
import { getShelf } from "./catalog";
const image = (item: any) => String(item?.coverImage || item?.coverVerticalImage || item?.coverHorizontalImage || "").trim();
function toPost(item: any): Post | null {
  const id = String(item?.redirectId || item?.id || "").trim();
  const title = String(item?.title || item?.name || "").trim();
  if (!id || !title) return null;
  return { title, link: id, image: image(item), aspectRatio: 2 / 3, tag: item?.publishTime ? String(new Date(item.publishTime).getFullYear()) : "" };
}
export async function getPosts({ filter, page = 1, providerContext, signal }: { filter: string; page: number; providerValue?: string; providerContext: ProviderContext; signal?: AbortSignal }): Promise<Post[]> {
  const all = (await getShelf(filter, providerContext, signal)).map(toPost).filter((item): item is Post => !!item);
  const start = (Math.max(1, page) - 1) * 20;
  return all.slice(start, start + 20);
}
export async function getSearchPosts({ searchQuery, page = 1, providerContext, signal }: { searchQuery: string; page: number; providerValue?: string; providerContext: ProviderContext; signal?: AbortSignal }): Promise<Post[]> {
  const query = String(searchQuery || "").trim();
  if (!query) return [];
  const { getSuffix, securityKey, fetchSearch } = await import("./api");
  const suffix = await getSuffix(providerContext);
  if (!suffix) throw new Error("Castle TV: configure the authorized API key suffix in provider settings");
  const key = await securityKey(providerContext, signal);
  const data = await fetchSearch(providerContext, query, page, key, suffix, signal);
  return (data?.rows || []).map((item: any) => toPost(item)).filter((item: Post | null): item is Post => !!item);
}
