import { test } from "node:test";
import assert from "node:assert/strict";
import { photoPathsFromSnapshot } from "../scripts/lib/demo.mjs";

const url = (path) => `https://x.supabase.co/storage/v1/object/public/photos/${path}`;

test("la foto del demo junta las imágenes de Storage que usa (sin repetir ni externas)", () => {
  const snapshot = {
    business: { gallery: [url("biz/hero.jpg"), url("biz/2.jpg")], logo_url: url("biz/logo%20nuevo.png?v=3") },
    tables: {
      services: [{ image: url("biz/corte.jpg") }, { image: null }],
      products: [{ image: "https://otro-sitio.com/cera.jpg" }],
      team: [{ photo: url("biz/hero.jpg") }],
      portfolio: [{ image: url("biz/p1.jpg") }],
    },
  };
  assert.deepEqual(photoPathsFromSnapshot(snapshot), [
    "biz/2.jpg",
    "biz/corte.jpg",
    "biz/hero.jpg",
    "biz/logo nuevo.png",
    "biz/p1.jpg",
  ]);
});

test("una foto vacía no rompe", () => {
  assert.deepEqual(photoPathsFromSnapshot(null), []);
  assert.deepEqual(photoPathsFromSnapshot({ business: { gallery: null }, tables: {} }), []);
});
