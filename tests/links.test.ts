import assert from "node:assert/strict";
import { test } from "node:test";
import { linksIn, placeUrl, splitLinks } from "../lib/links";

const urls = (text: string) => linksIn(text).map(({ url }) => url);

test("finds links with and without https", () => {
  assert.deepEqual(urls("Se https://laget.se/hammarby?x=1&y=2 och www.ica.se"), [
    "https://laget.se/hammarby?x=1&y=2",
    "https://www.ica.se",
  ]);
  assert.deepEqual(urls("hemnet.se/bostad/1 eller maps.google.com"), [
    "https://hemnet.se/bostad/1",
    "https://maps.google.com",
  ]);
});

test("what ends the sentence is not part of the link", () => {
  assert.deepEqual(splitLinks("Kolla (https://a.se/b)."), [
    { text: "Kolla (", url: null },
    { text: "https://a.se/b", url: "https://a.se/b" },
    { text: ").", url: null },
  ]);
  assert.deepEqual(urls("https://sv.wikipedia.org/wiki/Sko_(plagg), bra"), [
    "https://sv.wikipedia.org/wiki/Sko_(plagg)",
  ]);
});

test("the pieces make up the same text", () => {
  for (const text of ["", "hej", "a https://x.se, b\nwww.y.com!", "https://x.se"]) {
    assert.equal(splitLinks(text).map((part) => part.text).join(""), text);
  }
});

test("other text is left alone", () => {
  for (const text of [
    "anna@gmail.com", "kl 15.30", "1.500 kr", "Vi ses imorgon.Se till att äta", "hem.nu", "t.ex. skor",
    "https://", "www.", "javascript:alert(1)", "file.pdf", "anna.se@hej.com",
  ]) {
    assert.deepEqual(urls(text), [], text);
  }
});

test("the same link is only told once", () => {
  assert.equal(linksIn("a.se a.se").length, 1);
});

test("a place is looked up on the map, unless it is a link", () => {
  assert.equal(placeUrl(" Storgatan 1, Umeå "), "https://maps.apple.com/?q=Storgatan%201%2C%20Ume%C3%A5");
  assert.equal(placeUrl("https://maps.app.goo.gl/abc"), "https://maps.app.goo.gl/abc");
});
