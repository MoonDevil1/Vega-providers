// Normalize remote channel logos for Vega Desktop while preserving their aspect ratio.
export function channelImage(image: string, layout: "card" | "poster" | "backdrop" = "card"): string {
  if (!image || !/^https?:\/\//i.test(image)) return "";
  const size = layout === "poster" ? "&w=300&h=450&fit=contain"
    : layout === "backdrop" ? "&w=1280&h=720&fit=contain"
      : "&w=400&h=300&fit=contain";
  return "https://wsrv.nl/?url=" + encodeURIComponent(image) + size + "&bg=grey&cbg=grey";
}
