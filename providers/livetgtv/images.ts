export function channelImage(image: string): string {
  if (!/^https?:\/\//i.test(image)) return "";
  return "https://images.weserv.nl/?url=" + encodeURIComponent(image) + "&w=400&h=300&fit=contain";
}
