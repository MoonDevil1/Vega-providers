import { Catalog, ProviderContext } from "../types";
import { getSuffix, securityKey, fetchTab } from "./api";
const shelves: Catalog[] = [
  { title: "Popular Movies", filter: "1001|5661125979266048" },
  { title: "Popular Web Series", filter: "1001|5836681858493440" },
  { title: "International Movies", filter: "1003|5893762742585344" },
  { title: "Bollywood", filter: "1003|5806276744741888" },
  { title: "Tollywood Movies", filter: "1001|6117579693457408" },
  { title: "Comedy", filter: "1003|5760725379365888" },
  { title: "Romance", filter: "1003|5760730682670080" },
  { title: "Korean Drama Hindi", filter: "1002|7954955612732416" },
  { title: "New Anime", filter: "1069|8702100632647680" },
  { title: "Anime Movies", filter: "1069|8807267191114752" },
];
export async function catalog(): Promise<Catalog[]> { return shelves; }
export async function genres(): Promise<Catalog[]> { return shelves; }
export async function getShelf(filter: string, ctx: ProviderContext, signal?: AbortSignal): Promise<any[]> {
  const [location, rowId] = String(filter || "").split("|");
  if (!/^\d+$/.test(location || "") || !/^\d+$/.test(rowId || "")) return [];
  const suffix = await getSuffix(ctx);
  if (!suffix) throw new Error("Castle TV: add your authorized API key suffix in provider settings");
  const key = await securityKey(ctx, signal);
  for (let page = 1; page <= 5; page++) {
    const data = await fetchTab(ctx, Number(location), page, key, suffix, signal);
    const row = data?.rows?.find((item: any) => String(item.id) === rowId);
    if (row) return Array.isArray(row.contents) ? row.contents : [];
    if (page >= Number(data?.pages || 1)) break;
  }
  return [];
}
