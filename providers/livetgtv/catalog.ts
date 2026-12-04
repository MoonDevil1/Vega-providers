import { Catalog, ProviderContext } from "../types";
import {
  channels,
  channelsByCategory,
  channelsByLanguage,
  findChannel,
  parsePlaylist,
  playlistUrl,
} from "./playlist";

const fallbackCategories = [
  "Entertainment", "Infotainment", "English", "Marathi", "Movies", "Telugu",
  "News", "Devotional", "Malayalam", "Music", "Business News", "Gujarati",
  "Sports", "Tamil", "Assamese", "Bengali", "Bhojpuri", "Kannada", "Odia",
  "Urdu", "Punjabi", "Nepali", "French", "Educational", "Kids", "Lifestyle",
  "Bangla", "LIVE SPORTS | STREAMX", "Unknown",
];

const languages = [
  "Assamese", "Bengali", "Bangla", "Bhojpuri", "English", "French",
  "Gujarati", "Kannada", "Malayalam", "Marathi", "Nepali", "Odia",
  "Punjabi", "Tamil", "Telugu", "Urdu",
];

type CatalogParams = {
  signal?: AbortSignal;
  providerContext?: ProviderContext;
};

async function getAvailableGroups(params?: CatalogParams): Promise<string[]> {
  if (!params?.providerContext) return fallbackCategories;
  try {
    const items = await channels(params.providerContext, params.signal);
    const groupNames: string[] = [];
    for (const item of items) {
      for (const group of item.groups) groupNames.push(group);
    }
    const groups = Array.from(new Set(groupNames))
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));
    return groups.length ? groups : fallbackCategories;
  } catch {
    return fallbackCategories;
  }
}

/** Load the complete category list from the same playlist that powers the channel grid. */
export async function catalog(params?: CatalogParams): Promise<Catalog[]> {
  // Vega Desktop loads every catalogue row in parallel, with each provider
  // call running in its own worker. Use one row there to avoid downloading
  // the full M3U once per category. Channel category tags remain on each post.
  if (!params?.providerContext) {
    return [{ title: "All Channels", filter: "all" }];
  }

  const groups = await getAvailableGroups(params);
  return [
    { title: "All Channels", filter: "all" },
    ...groups.map((title) => ({
      title,
      filter: "group:" + encodeURIComponent(title),
    })),
  ];
}

/** Only offer language filters that actually occur in the current playlist. */
export async function genres(params?: CatalogParams): Promise<Catalog[]> {
  const groups = await getAvailableGroups(params);
  const available = new Set(groups.map((group) => group.toLowerCase()));
  return languages
    .filter((title) => available.has(title.toLowerCase()))
    .map((title) => ({
      title,
      filter: "language:" + encodeURIComponent(title),
    }));
}

export {
  channels,
  channelsByCategory,
  channelsByLanguage,
  findChannel,
  parsePlaylist,
  playlistUrl,
};
