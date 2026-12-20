import { ProviderContext, SettingsField } from "../types";
import { DEFAULT_PLAYLIST_URL, PLAYLIST_SETTING_KEY } from "./channels";

export async function getSettingsSchema({ providerContext: _providerContext }: {
  providerContext: ProviderContext;
}): Promise<SettingsField[]> {
  return [
    {
      key: PLAYLIST_SETTING_KEY,
      type: "text",
      label: "Playback playlist URL",
      description: "The channel catalogue and logos come from LiveTVByTG. Playback URLs and request headers are resolved only from this playlist.",
      defaultValue: DEFAULT_PLAYLIST_URL,
      placeholder: "https://your-playlist.example/playlist.m3u",
    },
  ];
}
