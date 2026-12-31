import { ProviderContext } from "../types";
function b64Bytes(value: string): Uint8Array {
  const raw = typeof atob === "function" ? atob(value) : (globalThis as any).Buffer.from(value, "base64").toString("binary");
  return Uint8Array.from(raw, (c: string) => c.charCodeAt(0));
}
function deriveKey(keyB64: string, suffix: string): Uint8Array {
  const bytes = Array.from(b64Bytes(keyB64)).concat(Array.from(suffix, c => c.charCodeAt(0)));
  const key = bytes.slice(0, 16);
  while (key.length < 16) key.push(0);
  return new Uint8Array(key);
}
export async function decrypt(encrypted: string, securityKey: string, suffix: string): Promise<any> {
  const key = deriveKey(securityKey, suffix);
  const cryptoApi = (globalThis as any).crypto;
  if (!cryptoApi?.subtle) throw new Error("Castle TV: this Vega runtime does not expose WebCrypto AES-CBC");
  const cryptoKey = await cryptoApi.subtle.importKey("raw", key, { name: "AES-CBC" }, false, ["decrypt"]);
  const bytes = b64Bytes(encrypted.trim());
  const plain = await cryptoApi.subtle.decrypt({ name: "AES-CBC", iv: key }, cryptoKey, bytes);
  const json = new TextDecoder().decode(plain);
  return JSON.parse(json);
}
export const BASE = "https://api.hlowb.com";
export const SUFFIX_KEY = "castletv_key_suffix";
const CHANNEL = "IndiaA";
const PACKAGE = "com.external.castle";
const headers = { Referer: BASE, "User-Agent": "okhttp/4.9.0", Accept: "application/json" };

type SecurityResponse = { code?: number; data?: string };
type Wrapped<T> = { code?: number; data?: T };
export type CastleItem = {
  id?: number | string; title?: string; name?: string; movieType?: number;
  coverImage?: string; coverVerticalImage?: string; coverHorizontalImage?: string;
  publishTime?: number; score?: number; briefIntroduction?: string;
  episodes?: CastleEpisode[]; seasons?: CastleSeason[]; seasonNumber?: number;
  totalNumber?: number; duration?: number; videos?: CastleVideo[];
  tracks?: CastleTrack[];
};
export type CastleEpisode = { id?: number | string; title?: string; number?: number; coverImage?: string; duration?: number; videos?: CastleVideo[]; tracks?: CastleTrack[] };
export type CastleVideo = { resolution?: number; resolutionDescription?: string };
export type CastleTrack = { languageId?: number; languageName?: string; abbreviate?: string; existIndividualVideo?: boolean };
export type CastleSeason = { movieId?: number | string; number?: number; description?: string };
export type CastleStreamData = { videoUrl?: string; permissionDenied?: boolean; subtitles?: { title?: string; abbreviate?: string; url?: string }[] };

function b64Bytes(value: string): number[] {
  const raw = typeof atob === "function" ? atob(value) : (globalThis as any).Buffer.from(value, "base64").toString("binary");
  return Array.from(raw, (c) => c.charCodeAt(0));
}
function deriveKey(keyB64: string, suffix: string): Uint8Array {
  const bytes = b64Bytes(keyB64).concat(Array.from(suffix, c => c.charCodeAt(0)));
  const key = bytes.slice(0, 16);
  while (key.length < 16) key.push(0);
  return new Uint8Array(key);
}
function wordArray(bytes: Uint8Array): any {
  const words: number[] = [];
  for (let i = 0; i < bytes.length; i += 4) {
    words.push(((bytes[i] || 0) << 24) | ((bytes[i+1] || 0) << 16) | ((bytes[i+2] || 0) << 8) | (bytes[i+3] || 0));
  }
  return CryptoJS.lib.WordArray.create(words, bytes.length);
}
export function decrypt(encrypted: string, securityKey: string, suffix: string): any {
  const key = wordArray(deriveKey(securityKey, suffix));
  const cipher = CryptoJS.enc.Base64.parse(encrypted.trim());
  const plain = CryptoJS.AES.decrypt({ ciphertext: cipher }, key, { iv: key, mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7 });
  const json = plain.toString(CryptoJS.enc.Utf8);
  if (!json) throw new Error("Castle TV: response decryption failed; verify the authorized key suffix");
  return JSON.parse(json);
}
export async function getSuffix(ctx: ProviderContext): Promise<string> {
  return String(await ctx.kvStore?.get<string>(SUFFIX_KEY) || "").trim();
}
async function request(ctx: ProviderContext, url: string, body?: unknown, signal?: AbortSignal): Promise<string> {
  const response = await ctx.axios.request({
    url, method: body ? "POST" : "GET", data: body ? JSON.stringify(body) : undefined,
    headers: { ...ctx.commonHeaders, ...headers, ...(body ? { "Content-Type": "application/json" } : {}) },
    timeout: 25000, responseType: "text", ...(signal ? { signal } : {}),
  });
  return typeof response.data === "string" ? response.data : JSON.stringify(response.data);
}
export async function securityKey(ctx: ProviderContext, signal?: AbortSignal): Promise<string> {
  const raw = await request(ctx, `${BASE}/v0.1/system/getSecurityKey/1?channel=${CHANNEL}&clientType=1&lang=en-US`, undefined, signal);
  const data = JSON.parse(raw) as SecurityResponse;
  if (data.code !== 200 || !data.data) throw new Error("Castle TV: security-key request failed");
  return data.data;
}
export async function getDecrypted<T>(ctx: ProviderContext, url: string, key: string, suffix: string, signal?: AbortSignal): Promise<T> {
  const raw = await request(ctx, url, undefined, signal);
  let encrypted = raw;
  try { encrypted = (JSON.parse(raw) as Wrapped<string>).data || raw; } catch {}
  return await decrypt(encrypted, key, suffix) as T;
}
export function endpoint(path: string): string {
  return `${BASE}${path}`;
}
export const params = `channel=${CHANNEL}&clientType=1&lang=en-US&packageName=${PACKAGE}`;
export async function fetchDetails(ctx: ProviderContext, id: string, key: string, suffix: string, signal?: AbortSignal): Promise<CastleItem> {
  const url = endpoint(`/film-api/v1.9.9/movie?${params}&movieId=${encodeURIComponent(id)}`);
  const result = await getDecrypted<Wrapped<CastleItem>>(ctx, url, key, suffix, signal);
  return (result as any).data || result as any;
}
export async function fetchTab(ctx: ProviderContext, location: number, page: number, key: string, suffix: string, signal?: AbortSignal): Promise<any> {
  const url = endpoint(`/film-api/v0.1/category/home?${params}&locationId=${location}&mode=1&page=${page}&size=17`);
  const result = await getDecrypted<any>(ctx, url, key, suffix, signal);
  return result.data || result;
}
export async function fetchSearch(ctx: ProviderContext, query: string, page: number, key: string, suffix: string, signal?: AbortSignal): Promise<any> {
  const url = endpoint(`/film-api/v1.1.0/movie/searchByKeyword?${params}&keyword=${encodeURIComponent(query)}&mode=1&page=${page}&size=30`);
  const result = await getDecrypted<any>(ctx, url, key, suffix, signal);
  return result.data || result;
}
export async function fetchVideo(ctx: ProviderContext, movieId: string, episodeId: string, resolution: number, languageId: number | undefined, key: string, suffix: string, signal?: AbortSignal): Promise<CastleStreamData> {
  const url = endpoint(`/film-api/v2.0.1/movie/getVideo2?clientType=1&packageName=${PACKAGE}&channel=${CHANNEL}&lang=en-US`);
  const body: Record<string, string> = { mode: "1", appMarket: "GuanWang", clientType: "1", woolUser: "false", apkSignKey: "ED0955EB04E67A1D9F3305B95454FED485261475", androidVersion: "13", movieId, episodeId, isNewUser: "true", resolution: String(resolution), packageName: PACKAGE };\n  if (languageId !== undefined) body.languageId = String(languageId);
  const raw = await request(ctx, url, body, signal);
  const result = await decrypt(raw, key, suffix);\n  return (result?.data || result) as CastleStreamData;
}
export function yearOf(timestamp?: number): string {
  return timestamp ? String(new Date(timestamp).getFullYear()) : "";
}
