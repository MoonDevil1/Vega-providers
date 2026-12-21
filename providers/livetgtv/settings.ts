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
      description: "Auto tries TG Hub first, then the alternate playlist URLs if a source fails. Choose one source to use it exclusively.",
      defaultValue: "auto",
      options: [
        { label: "Auto (TG Hub first)", value: "auto" },
        { label: "TG Hub playlist", value: "tghub" },
        { label: "API playlist", value: "api" },
        { label: "playlist.m3u", value: "playlist" },
        { label: "tv.m3u", value: "tv" },
      ],
    },
  ];
}
