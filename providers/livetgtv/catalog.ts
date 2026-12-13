import { Catalog } from "../types";

export function catalog(): Catalog[] {
  return [
    { title: "Movies", filter: "category:Movies" },
    { title: "Kids", filter: "category:Kids" },
  ];
}

// Vega Desktop executes all catalog-module exports during discovery.
// Dynamic playlist categories are provided by channel metadata/sidebars instead.
export function genres(): Catalog[] {
  return [];
}
