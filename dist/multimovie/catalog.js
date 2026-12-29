"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.catalog = exports.genres = void 0;
const items = [
  { title: "Popular Movies", filter: "movie" },
  { title: "Popular Series", filter: "series" }
];
const catalog = async function () { return items; };
exports.catalog = catalog;
const genres = async function () { return items; };
exports.genres = genres;
