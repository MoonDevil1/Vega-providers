export function channelImage(image: string): string {
  if (!/^https?:\/\//i.test(image)) return "";
  return image;
}
