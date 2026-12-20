import { Catalog } from "../types";

// Keep catalogue discovery static: Desktop calls it before loading channel data.
export function catalog(): Catalog[] {
  return [
    { title: "Movies", filter: "category:Movies" },
    { title: "Kids", filter: "category:Kids" },
  ];
}

export function genres(): Catalog[] {
  return [];
}
