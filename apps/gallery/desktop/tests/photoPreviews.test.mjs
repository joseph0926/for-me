import assert from "node:assert/strict";
import test from "node:test";

import { findPreview, rememberPreview, retainPreviews } from "../src/photoPreviews.ts";

test("빈 픽셀을 보관하지 않고 같은 사진에서 나중에 읽은 픽셀을 보관한다", (t) => {
  const rgba = new Uint8ClampedArray([255, 255, 255, 0, 0, 0, 0, 0]);
  const context = { drawImage() {}, getImageData: () => ({ data: rgba }) };
  const canvas = { getContext: () => context, toDataURL: () => "data:image/png;base64,AA==" };
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { createElement: () => canvas },
  });
  t.after(() => {
    delete globalThis.document;
    retainPreviews(new Set());
  });

  const source = "transparent-then-visible";
  const image = { naturalWidth: 2, naturalHeight: 1 };
  assert.equal(rememberPreview(source, image), undefined);
  assert.equal(findPreview(source), undefined);

  rgba[7] = 1;
  const preview = rememberPreview(source, image);
  assert.ok(preview);
  assert.equal(findPreview(source), preview);
});
