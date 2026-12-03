import { Catalog } from "../types";
import {
  channels,
  channelsByCategory,
  channelsByLanguage,
  findChannel,
  parsePlaylist,
  playlistUrl,
} from "./playlist";

const categories = [
  "Entertainment", "Infotainment", "English", "Marathi", "Movies", "Lifestyle",
  "Telugu", "News", "Devotional", "Malayalam", "Music", "Business News",
  "Gujarati", "Sports", "Tamil", "Bengali", "Kannada", "Punjabi", "Kids",
  "Odia", "Urdu", "Assamese", "Bhojpuri", "Nepali", "French",
  "Educational", "LIVE SPORTS | STREAMX", "Bangla", "Unknown",
];

const languages = [
  "Assamese", "Bangla", "Bengali", "Bhojpuri", "English", "French",
  "Gujarati", "Kannada", "Malayalam", "Marathi", "Nepali", "Odia",
  "Punjabi", "Tamil", "Telugu", "Urdu",
];

export const catalog: Catalog[] = [
  { title: "All Channels", filter: "all" },
  ...categories.map((title) => ({
    title,
    filter: "group:" + encodeURIComponent(title),
  })),
];

export const genres: Catalog[] = languages.map((title) => ({
  title,
  filter: "language:" + encodeURIComponent(title),
}));

export {
  channels,
  channelsByCategory,
  channelsByLanguage,
  findChannel,
  parsePlaylist,
  playlistUrl,
};
