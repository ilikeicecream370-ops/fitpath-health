import { useRef } from "react";
import type { UseFormRegisterReturn } from "react-hook-form";
import { Minus, Plus } from "lucide-react";
import { limits, validMeasurement } from "../lib/measurements";

const spacing = 6;

export function Ruler({
  attempted,
  field,
  value,
  change,
  busy,
}: {
  attempted: boolean;
  field: UseFormRegisterReturn<keyof typeof limits>;
  value: number | undefined;
  change: (value: number) => void;
  busy: boolean;
}) {
  const { name } = field;
  const { min, max } = limits[name];
  const [label, unit, reference] =
    name === "height"
      ? (["身高", "cm", 168] as const)
      : (["当前体重", "kg", 72] as const);
  const valid = validMeasurement(name, value);
  const invalid = attempted && !valid;
  const center = valid ? value * 10 : reference * 10;
  const drag = useRef<{
    x: number;
    y: number;
    start: number;
    horizontal: boolean;
  } | null>(null);
  function move(tick: number) {
    if (!busy) change(Math.max(min * 10, Math.min(max * 10, tick)) / 10);
  }
  return (
    <div className="measurement">
      <div className="measure-row">
        <label htmlFor={name}>{label}</label>
        <button
          type="button"
          aria-label={label + "减 0.1"}
          disabled={!valid || value === min}
          onClick={() => move(center - 1)}
        >
          <Minus size={17} />
        </button>
        <input
          id={name}
          type="number"
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
          inputMode="decimal"
          required
          min={min}
          max={max}
          step="0.1"
          placeholder="未填写"
          aria-invalid={invalid}
          aria-describedby={name + (invalid ? "-error" : "-hint")}
          {...field}
        />
        <span>{unit}</span>
        <button
          type="button"
          aria-label={label + "加 0.1"}
          disabled={!valid || value === max}
          onClick={() => move(center + 1)}
        >
          <Plus size={17} />
        </button>
      </div>
      <div
        className="ruler"
        role="slider"
        tabIndex={busy ? -1 : 0}
        aria-disabled={busy}
        aria-label={label + "刻度尺"}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={center / 10}
        aria-valuetext={valid ? value + " " + unit : "未填写"}
        data-active={valid}
        onKeyDown={(e) => {
          const keys: Record<string, number> = {
            ArrowLeft: center - 1,
            ArrowDown: center - 1,
            ArrowRight: center + 1,
            ArrowUp: center + 1,
            PageUp: center + 10,
            PageDown: center - 10,
            Home: min * 10,
            End: max * 10,
          };
          if (Object.hasOwn(keys, e.key)) {
            e.preventDefault();
            move(keys[e.key]!);
          }
        }}
        onPointerDown={(e) => {
          if (busy || !e.isPrimary || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = {
            x: e.clientX,
            y: e.clientY,
            start: center,
            horizontal: false,
          };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const dx = d.x - e.clientX;
          if (!d.horizontal) {
            const dy = Math.abs(d.y - e.clientY);
            if (Math.max(Math.abs(dx), dy) < 4) return;
            if (dy > Math.abs(dx)) {
              drag.current = null;
              return;
            }
            d.horizontal = true;
          }
          move(d.start + Math.round(dx / spacing));
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          if (!d || !e.isPrimary) return;
          drag.current = null;
          if (!d.horizontal) {
            const box = e.currentTarget.getBoundingClientRect();
            move(
              d.start +
                Math.round((e.clientX - box.left - box.width / 2) / spacing),
            );
          }
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
      >
        <svg aria-hidden="true" width="100%" height="48">
          <g transform={"translate(" + -(center % 10) * spacing + " 0)"}>
            {Array.from({ length: 11 }, (_, i) => {
              const n = Math.floor(center / 10) + i - 5;
              if (n < min || n > max) return null;
              return (
                <g
                  key={i}
                  transform={"translate(" + (i - 5) * 10 * spacing + " 0)"}
                >
                  <path d="M0 5v15" stroke="currentColor" strokeWidth="2" />
                  {n < max && (
                    <path
                      d="M6 5v6 M12 5v6 M18 5v6 M24 5v6 M30 5v10 M36 5v6 M42 5v6 M48 5v6 M54 5v6"
                      stroke="currentColor"
                      opacity=".6"
                    />
                  )}
                  <text
                    y="38"
                    textAnchor="middle"
                    fill="currentColor"
                    fontSize="12"
                  >
                    {n}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>
      {invalid ? (
        <div id={name + "-error"} role="alert">
          请输入 {min}–{max} {unit} 的{label}，最多一位小数。
        </div>
      ) : (
        <small id={name + "-hint"}>
          {min}–{max} {unit} · 最多一位小数
        </small>
      )}
    </div>
  );
}
