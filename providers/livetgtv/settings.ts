import { ProviderContext, SettingsField } from "../types";
import { PLAYLIST_SOURCE_SETTING_KEY } from "./channels";

export async function getSettingsSchema({
  providerContext: _providerContext,
}: {
  providerContext: ProviderContext;
}): Promise<SettingsField[]> {
  return [
    {
      key: PLAYLIST_SOURCE_SETTING_KEY,
      type: "select",
      label: "Playlist Source",
      description: "Auto tries the API playlist first, then playlist.m3u, then tv.m3u when a source is offline or invalid.",
      defaultValue: "auto",
      options: [
        { label: "Auto (API playlist first)", value: "auto" },
        { label: "API playlist", value: "api" },
        { label: "playlist.m3u", value: "playlist" },
        { label: "tv.m3u", value: "tv" },
      ],
    },
  ];
}
