import { Post, ProviderContext } from "../types";
import { channelLink, loadChannels } from "./playlist";

function desktopLogoUrl(value: string): string {
  // LiveTGTV escapes underscores in M3U attributes; remove the escape before parsing.
  const raw = String(value || "").trim().replace(/&amp;/gi, "&").replaceAll(String.fromCharCode(92) + "_", "_");
  if (!raw) return "";
  if (raw.toLowerCase().startsWith("data:image/")) return raw;
  try {
    const url = new URL(raw, "https://livetgtv.lovable.app/");
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    // Vega Desktop requests card images with no referrer. Use weserv's expected
    // host/path query format instead of passing an encoded https:// URL.
    const source = \`\${url.host}\${url.pathname}\${url.search}\`;
    return "https://images.weserv.nl/?url=" + encodeURIComponent(source);
  } catch {
    return "";
  }
}

function toPost(channel: Awaited<ReturnType<typeof loadChannels>>[number]): Post {
  return {
    title: channel.name,
    link: channelLink(channel.id),
    image: desktopLogoUrl(channel.logo),
    tag: channel.group,
    cornerTag: channel.requiresDrm ? "DRM" : channel.requiresAuthorization ? "Login" : "LIVE",
  };
}

export async function getPosts({
  filter,
  page = 1,
  providerContext,
}: {
  filter?: string;
  page?: number;
  providerContext: ProviderContext;
}): Promise<Post[]> {
  const channels = await loadChannels(providerContext);
  const route = String(filter || "all");
  const selected = route.startsWith("group:")
    ? channels.filter((channel) => channel.group === route.slice(6))
    : channels;
  const start = (Math.max(1, page) - 1) * 60;
  return selected.slice(start, start + 60).map(toPost);
}

export async function getSearchPosts({
  searchQuery,
  page = 1,
  providerContext,
}: {
  searchQuery: string;
  page?: number;
  providerContext: ProviderContext;
}): Promise<Post[]> {
  const query = String(searchQuery || "").trim().toLowerCase();
  if (!query) return [];
  const channels = await loadChannels(providerContext);
  const matched = channels.filter((channel) =>
    channel.name.toLowerCase().includes(query) ||
    channel.group.toLowerCase().includes(query)
  );
  const start = (Math.max(1, page) - 1) * 60;
  return matched.slice(start, start + 60).map(toPost);
}
