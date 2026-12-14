// 같은 파일 버전의 작은 사본을 격자, 필름 띠와 정보 패널이 함께 쓴다.
interface PhotoPreview {
  pixels: HTMLCanvasElement;
  url: string;
  bytes: number;
}

const previews = new Map<string, PhotoPreview>();
const longestEdge = 384;
const byteLimit = 64 * 1024 * 1024;
let bytes = 0;

export function findPreview(source: string): PhotoPreview | undefined {
  const preview = previews.get(source);
  if (preview) {
    previews.delete(source);
    previews.set(source, preview);
  }
  return preview;
}

function discard(source: string, preview: PhotoPreview) {
  previews.delete(source);
  bytes -= preview.bytes;
}

export function retainPreviews(sources: Set<string>) {
  for (const [source, preview] of previews) {
    if (!sources.has(source)) discard(source, preview);
  }
}

export function rememberPreview(source: string, image: HTMLImageElement, encoded?: string): PhotoPreview | undefined {
  const existing = findPreview(source);
  if (existing) return existing;
  const ratio = Math.min(1, longestEdge / Math.max(image.naturalWidth, image.naturalHeight));
  const pixels = document.createElement("canvas");
  pixels.width = Math.max(1, Math.round(image.naturalWidth * ratio));
  pixels.height = Math.max(1, Math.round(image.naturalHeight * ratio));
  const context = pixels.getContext("2d", { willReadFrequently: true });
  if (!context) return;
  try {
    context.drawImage(image, 0, 0, pixels.width, pixels.height);
    // 비어 있는 사본으로 원본을 덮지 않는다. 실제로 완전히 투명한 사진도 원본으로 표시한다.
    const rgba = context.getImageData(0, 0, pixels.width, pixels.height).data;
    let alpha = 3;
    while (alpha < rgba.length && rgba[alpha] === 0) alpha += 4;
    if (alpha >= rgba.length) return;
    // WebP 쓰기를 지원하지 않는 환경에서는 PNG로 저장돼 사진 한 장이 저장 한도를 넘기도 한다.
    const format = /\.jpe?g(?:\?|$)/i.test(source) ? "image/jpeg" : "image/webp";
    const url = encoded ?? pixels.toDataURL(format, 0.88);
    if (url === "data:,") return;
    const preview = { pixels, url, bytes: pixels.width * pixels.height * 4 + url.length * 2 };
    previews.set(source, preview);
    bytes += preview.bytes;
    for (const [oldSource, oldest] of previews) {
      if (bytes <= byteLimit && previews.size <= 512) break;
      discard(oldSource, oldest);
    }
    return preview;
  } catch {
    // 픽셀을 복사할 수 없는 형식은 이미 표시한 원본을 계속 쓴다.
    return;
  }
}
