import { motion } from "motion/react";
import { useState, type CSSProperties } from "react";
import { colors, labels, type Layer, type Settings, type Source, type Tool } from "./project.ts";
import { Icon } from "./icons.tsx";
import type { Album } from "./storage.ts";

export const tools = { pen: "펜", arrow: "화살표", erase: "지우개", move: "이동" };
const keys = { pen: "P", arrow: "A", erase: "E", move: "H" };
export function ToolButtons({ tool, choose }: { tool: Tool; choose: (tool: Tool) => void }) {
  return (Object.keys(tools) as Tool[]).map((name) => (
    <button
      key={name}
      data-mode={name}
      aria-pressed={name === tool}
      title={tools[name] + " (" + keys[name] + ")"}
      onClick={() => choose(name)}
    >
      {name === tool && (
        <motion.span
          layoutId="selected-tool"
          className="tool-bg"
          transition={{ duration: 0.16, ease: "easeOut" }}
        />
      )}
      <Icon name={name} />
      <span>{tools[name]}</span>
    </button>
  ));
}
type SliderProps = {
  id: string;
  label: string;
  min?: number;
  max?: number;
  value: number;
  onChange: (value: number) => void;
};
function Slider({ id, label, min = 0, max = 100, value, onChange }: SliderProps) {
  const unit = min === 0 ? "%" : " px";
  return (
    <div className="slider flex-1">
      <div className="flex justify-between items-center">
        <label htmlFor={id}>{label}</label>
        <output id={id.replace("Opacity", "") + "Value"}>
          {value}
          {unit}
        </output>
      </div>
      <input
        type="range"
        id={id}
        min={min}
        max={max}
        value={value}
        aria-valuetext={value + unit}
        style={{ "--fill": (100 * (value - min)) / (max - min) + "%" } as CSSProperties}
        onChange={(e) => onChange(e.target.valueAsNumber)}
      />
    </div>
  );
}

const names = { ref: "레퍼런스", model: "블렌더" };
type UploadProps = {
  layer: Layer;
  open: (file: File, layer: Layer) => void;
  src?: string;
  large?: boolean;
};
export function Upload({ layer, open, src, large }: UploadProps) {
  const [over, setOver] = useState(false);
  const label = names[layer] + (src ? " 바꾸기" : " 열기");
  return (
    <label
      className={large ? "pick" : "thumb"}
      data-over={over}
      title={label}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const file = e.dataTransfer.files[0];
        if (file) open(file, layer);
      }}
    >
      {src ? (
        <>
          <img alt="" src={src} />
          <span>
            <Icon name="swap" />
          </span>
        </>
      ) : (
        <Icon name={large ? "photo" : "plus"} />
      )}
      {large && <strong>{label}</strong>}
      <input
        className="sr-only"
        aria-label={label}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) open(file, layer);
          e.target.value = "";
        }}
      />
    </label>
  );
}

type Props = {
  settings: Settings;
  tool: Tool;
  album: Album;
  update: (changes: Partial<Settings>) => void;
  open: UploadProps["open"];
  clear: () => void;
  status: string;
  error: string;
};
export function Controls({ settings: s, tool, album, update, open, clear, status, error }: Props) {
  const reset = () => update({ ref: 50, model: 100 });
  return (
    <aside aria-label="비교 설정">
      <section>
        <div className="heading">
          <h2>사진 겹치기</h2>
          <button id="reset" onClick={reset}>
            <Icon name="reset" />
            초기화
          </button>
        </div>
        <div className="segment flex" role="group" aria-label="빠른 전환">
          {(
            [
              ["레퍼런스", 100, 0],
              ["겹쳐 보기", 50, 100],
              ["블렌더", 0, 100],
            ] as const
          ).map(([label, ref, model]) => (
            <button
              key={label}
              data-ref={ref}
              aria-pressed={ref === s.ref && model === s.model}
              onClick={() => update({ ref, model })}
            >
              {label}
            </button>
          ))}
        </div>
        {(["ref", "model"] as const).map((layer) => (
          <div className="layer flex gap-3 items-center" key={layer}>
            <Upload layer={layer} src={album[layer === "ref" ? "ref" : s.source]?.src} open={open} />
            <Slider
              label={names[layer]}
              id={layer + "Opacity"}
              value={s[layer]}
              onChange={(value) => update({ [layer]: value })}
            />
          </div>
        ))}
        {album.latest && (
          <select
            id="model"
            aria-label="비교할 블렌더 사진"
            value={s.source}
            onChange={(e) => update({ source: e.target.value as Source })}
          >
            {(Object.keys(labels) as Source[])
              .filter((k) => album[k])
              .map((k) => (
                <option key={k} value={k}>
                  {labels[k]}
                </option>
              ))}
          </select>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>
      <section>
        <div className="heading">
          <h2>{tool === "erase" ? "지우개" : "펜 설정"}</h2>
          <button id="clear" disabled={!s.strokes.length} onClick={clear}>
            <Icon name="trash" />
            모두 지우기
          </button>
        </div>
        {tool === "erase" ? (
          <>
            <div className="segment flex">
              <button aria-pressed={!s.whole} onClick={() => update({ whole: false })}>
                부분 지우기
              </button>
              <button aria-pressed={s.whole} onClick={() => update({ whole: true })}>
                선 전체 지우기
              </button>
            </div>
            <Slider
              id="eraser"
              label="지우개 크기"
              min={4}
              max={120}
              value={s.eraser}
              onChange={(eraser) => update({ eraser })}
            />
          </>
        ) : (
          <>
            <div className="swatches flex justify-between" role="group" aria-label="펜 색상">
              {Object.entries(colors).map(([name, color]) => (
                <button
                  key={name}
                  aria-label={name}
                  title={name}
                  aria-pressed={s.color === color}
                  style={{ background: color }}
                  onClick={() => update({ color })}
                >
                  {s.color === color && <Icon name="check" />}
                </button>
              ))}
            </div>
            <Slider
              id="width"
              label="굵기"
              min={1}
              max={16}
              value={s.width}
              onChange={(width) => update({ width })}
            />
          </>
        )}
      </section>
      <section className="notes">
        <div className="heading">
          <h2>
            <label htmlFor="note">피드백</label>
          </h2>
          <span id="count">{s.note.length} / 300</span>
        </div>
        <textarea
          id="note"
          rows={4}
          maxLength={300}
          value={s.note}
          placeholder="표시한 부분에 대한 의견을 적어 주세요."
          onChange={(e) => update({ note: e.target.value })}
        />
        <div className="status" role="status">
          {status}
        </div>
      </section>
    </aside>
  );
}
