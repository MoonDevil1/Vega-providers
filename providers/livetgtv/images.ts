// Use the same wsrv.nl image normalization as Zenda so remote logos render consistently on Android and Desktop.
export function channelImage(
  image: string,
  layout: "card" | "poster" | "backdrop" = "card",
): string {
  if (!/^https?:\/\//i.test(image)) return "";
  if (/^https?:\/\/wsrv\.nl\//i.test(image)) return image;
  const size = layout === "poster"
    ? "&w=300&h=450&fit=contain"
    : layout === "backdrop"
      ? "&w=1280&h=720&fit=contain"
      : "&w=400&h=300&fit=contain";
  return "https://wsrv.nl/?url=" + encodeURIComponent(image) + size + "&bg=grey&cbg=grey";
}
