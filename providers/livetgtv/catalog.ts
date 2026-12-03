import { Catalog } from "../types";
import {
  channels,
  parseChannelsApi,
  decodeSiteResponseNode,
  parseSitePlayerResponse,
  signedPlayerUrl,
  playerConfigFunctionId,
  website,
} from "./site";

// Vega invokes catalog and genres without providerContext. Keep these as
// static V1 filters; channel records are fetched from the official site API
// only when posts or search are requested.
export const catalog: Catalog[] = [
  { title: "All Channels", filter: "all" },
  ...[
    "Animation", "Auto", "Business", "Comedy", "Cooking", "Culture",
    "Documentary", "Education", "Entertainment", "General", "Infotainment",
    "Kids", "Legislative", "Lifestyle", "Live Sports", "Movies", "Music",
    "News", "Other", "Religious", "Science", "Sports", "Weather",
  ].map((title) => ({ title, filter: "group:" + encodeURIComponent(title) })),
];

export const genres: Catalog[] = [
  "Assamese", "Bengali", "Bhojpuri", "English", "Gujarati", "Hindi",
  "Kannada", "Malayalam", "Marathi", "Multi", "Odia", "Punjabi",
  "Tamil", "Telugu", "Urdu",
].map((title) => ({ title, filter: "language:" + encodeURIComponent(title) }));

export {
  channels,
  parseChannelsApi,
  decodeSiteResponseNode,
  parseSitePlayerResponse,
  signedPlayerUrl,
  playerConfigFunctionId,
  website,
};
