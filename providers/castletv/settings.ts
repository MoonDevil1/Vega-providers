import { ProviderContext, SettingsField } from "../types";
import { SUFFIX_KEY } from "./api";
export async function getSettingsSchema({ providerContext: _providerContext }: { providerContext: ProviderContext }): Promise<SettingsField[]> {
  return [{ key: SUFFIX_KEY, type: "text", label: "Authorized Castle API key suffix", description: "Required for decrypting Castle API responses. Enter only a suffix you are authorized to use; it is not bundled with this provider.", placeholder: "Enter authorized suffix", defaultValue: "" }];
}
