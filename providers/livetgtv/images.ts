export function channelImage(image: string): string {
  return /^https?:\/\//i.test(image) ? image : "";
}
