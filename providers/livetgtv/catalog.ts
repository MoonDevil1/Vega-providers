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
  "Entertainment", "Infotainment", "English", "Marathi", "Movies", "Telugu",
  "News", "Devotional", "Malayalam", "Music", "Business News", "Gujarati",
  "Sports", "Tamil", "Assamese", "Bhojpuri", "Odia", "Urdu", "Punjabi",
  "Nepali", "French", "Educational", "LIVE SPORTS | STREAMX", "Unknown",
];

const languages = [
  "Assamese", "Bhojpuri", "English", "French", "Gujarati", "Malayalam",
  "Marathi", "Nepali", "Odia", "Punjabi", "Tamil", "Telugu", "Urdu",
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
