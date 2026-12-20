import { Catalog } from "../types";

export function catalog(): Catalog[] {
  return [
    { title: "Movies", filter: "category:Movies" },
    { title: "Kids", filter: "category:Kids" },
  ];
}

export function genres(): Catalog[] {
  return [];
}
