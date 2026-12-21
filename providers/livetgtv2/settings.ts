import { ProviderContext, SettingsField } from "../types";
import { DEFAULT_PLAYLIST_URL, PLAYLIST_SETTING_KEY } from "./channels";

export async function getSettingsSchema({ providerContext: _providerContext }: {
  providerContext: ProviderContext;
}): Promise<SettingsField[]> {
  return [
    {
      key: PLAYLIST_SETTING_KEY,
      type: "text",
      label: "M3U playlist URL",
      description: "This single M3U playlist supplies all home categories, channel names, logos and playback streams.",
      defaultValue: DEFAULT_PLAYLIST_URL,
      placeholder: "https://your-playlist.example/playlist.m3u",
    },
  ];
}
