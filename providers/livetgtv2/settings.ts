import { ProviderContext, SettingsField } from "../types";
import { PLAYLIST_URL_SETTING_KEY } from "./channels";

export async function getSettingsSchema({ providerContext: _providerContext }: {
  providerContext: ProviderContext;
}): Promise<SettingsField[]> {
  return [
    {
      key: PLAYLIST_URL_SETTING_KEY,
      type: "text",
      label: "Your M3U Playlist URL",
      description: "Paste your own HTTP(S) M3U playlist URL. Playback always comes from this playlist; LiveTVByTG is used only to enrich channel logos.",
      defaultValue: "",
      placeholder: "https://example.com/playlist.m3u",
    },
  ];
}
