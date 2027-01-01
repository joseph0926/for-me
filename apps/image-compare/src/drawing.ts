import { clamp, labels, type Point, type Camera, type Settings, type Stroke } from "./project.ts";

export type Size = { w: number; h: number };
export type Photos = { ref?: HTMLImageElement; model?: HTMLImageElement };
const regions = {
  face: [624.5, 525, 553, 530],
  eyes: [624.5, 461, 395, 167],
  mouth: [624.5, 611, 242, 220],
};
export function frame({ ref, model }: Photos): Size {
  const img = ref ?? model;
  return img ? { w: img.naturalWidth, h: img.naturalHeight } : { w: 1254, h: 1254 };
}
export function resolveCamera(c: Camera, size: Size, box: Size): Camera {
  const { w, h } = size;
  const fit = Math.min(box.w / w, box.h / h);
  if (!c.view)
    return {
      view: "",
      cx: clamp(c.cx, 0, w),
      cy: clamp(c.cy, 0, h),
      scale: clamp(c.scale, fit, Math.max(fit * 8, 16)),
    };
  const [x, y, width, height] = c.view === "all" ? [627, 627, 1254, 1254] : regions[c.view];
  return {
    view: c.view,
    cx: (x * w) / 1254,
    cy: (y * h) / 1254,
    scale: Math.min((box.w * 1254) / (width * w), (box.h * 1254) / (height * h)),
  };
}
export function world(p: Point, camera: Camera, box: Size) {
  return {
    x: camera.cx + (p.x - box.w / 2) / camera.scale,
    y: camera.cy + (p.y - box.h / 2) / camera.scale,
  };
}
export function navigate(scale: number, anchor: Point, to: Point, size: Size, box: Size) {
  const camera = resolveCamera({ view: "", scale, cx: 0, cy: 0 }, size, box);
  const offset = world(to, camera, box);
  return resolveCamera({ ...camera, cx: anchor.x - offset.x, cy: anchor.y - offset.y }, size, box);
}
function path({ points, kind, width }: Stroke) {
  const [a, b] = points;
  if (kind !== "arrow" || !b) return points;
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  const len = Math.min(Math.hypot(b.x - a.x, b.y - a.y) * 0.48, width * 4.5);
  const tip = (v: number) => ({ x: b.x - len * Math.cos(v), y: b.y - len * Math.sin(v) });
  return [a, b, tip(angle - 0.54), b, tip(angle + 0.54)];
}
export function touches(stroke: Stroke, at: Point, radius: number) {
  if (stroke.kind === "erase") return false;
  const pts = path(stroke);
  return pts.some((b, i) => {
    const a = pts[Math.max(i - 1, 0)];
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const t = clamp(((at.x - a.x) * dx + (at.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return Math.hypot(at.x - a.x - t * dx, at.y - a.y - t * dy) <= radius + stroke.width / 2;
  });
}
export function paintMarks(ctx: CanvasRenderingContext2D, strokes: Stroke[]) {
  ctx.save();
  ctx.lineJoin = ctx.lineCap = "round";
  for (const stroke of strokes) {
    const points = path(stroke);
    ctx.globalCompositeOperation = stroke.kind === "erase" ? "destination-out" : "source-over";
    ctx.strokeStyle = ctx.fillStyle = stroke.color;
    ctx.lineWidth = stroke.width;
    ctx.beginPath();
    const start = points[0];
    ctx.arc(start.x, start.y, stroke.width / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    for (const p of points) ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
  ctx.restore();
}
export function paintPhoto(ctx: CanvasRenderingContext2D, images: Photos, s: Settings) {
  const { w, h } = frame(images);
  ctx.save();
  ctx.fillStyle = "#202329";
  ctx.fillRect(0, 0, w, h);
  for (const k of ["model", "ref"] as const) {
    const img = images[k];
    if (!img) continue;
    const ratio = Math.min(w / img.naturalWidth, h / img.naturalHeight);
    const width = ratio * img.naturalWidth,
      height = ratio * img.naturalHeight;
    ctx.globalAlpha = s[k] / 100;
    ctx.drawImage(img, (w - width) / 2, (h - height) / 2, width, height);
  }
  ctx.restore();
}
export function output(images: Photos, s: Settings) {
  const { w, h } = frame(images);
  const image = document.createElement("canvas");
  const ink = document.createElement("canvas");
  ink.width = w;
  ink.height = h;
  paintMarks(ink.getContext("2d")!, s.strokes);
  // 작은 사진에서도 메모를 읽을 수 있도록 아래쪽에 별도 공간을 둔다.
  image.width = Math.max(600, w);
  const ctx = image.getContext("2d")!;
  const font = clamp(Math.round(w / 52), 16, 32);
  const style = font + "px Pretendard, sans-serif";
  ctx.font = style;
  const lines: string[] = [];
  for (const paragraph of s.note
    .trim()
    .replace(/\n{3,}/g, "\n\n")
    .split("\n")) {
    let text = "";
    for (const char of paragraph) {
      if (ctx.measureText(text + char).width > image.width - 60) {
        lines.push(text);
        text = "";
      }
      text += char;
    }
    if (s.note.trim()) lines.push(text);
  }
  image.height = h + font * (3 + lines.length * 1.5);
  ctx.fillStyle = "#202329";
  ctx.fillRect(0, 0, image.width, image.height);
  ctx.save();
  ctx.translate((image.width - w) / 2, 0);
  paintPhoto(ctx, images, s);
  ctx.drawImage(ink, 0, 0);
  ctx.restore();
  ctx.font = "650 " + style;
  ctx.fillStyle = "#b6cbff";
  ctx.fillText(
    labels[s.source] + "    /    레퍼런스 " + s.ref + "%    블렌더 " + s.model + "%",
    24,
    h + font * 1.8,
    image.width - 48,
  );
  ctx.font = style;
  ctx.fillStyle = "white";
  lines.forEach((line, i) => ctx.fillText(line, 24, h + font * (3.4 + i * 1.5)));
  return image;
}
