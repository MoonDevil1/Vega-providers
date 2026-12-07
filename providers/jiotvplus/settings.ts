import { ProviderContext, SettingsField } from "../types";
import { DEFAULT_MANIFEST_URL, MANIFEST_SETTING_KEY } from "./api";

export async function getSettingsSchema({
  providerContext: _providerContext,
}: {
  providerContext: ProviderContext;
}): Promise<SettingsField[]> {
  return [
    {
      key: MANIFEST_SETTING_KEY,
      type: "text",
      label: "CNCVerse manifest URL",
      description: "Profile manifest used to load Jio TV Plus channels, channel logos, categories, and streams.",
      placeholder: "https://cncverse.dpdns.org/u/PROFILE_ID/manifest.json",
      defaultValue: DEFAULT_MANIFEST_URL,
    },
  ];
}
