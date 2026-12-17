import { useEffect, useMemo, useRef } from "react";

export interface CaptchaBoxProps {
  code: string;
  onRefresh: () => void;
  /** 令牌是否已由接口签发，用于给用户可见状态（令牌本身只放内存，不进 DOM 文本） */
  issued?: boolean;
  width?: number;
  height?: number;
}

/** 确定性伪随机：同一个验证码在重渲染时不会跳字形。 */
function seeded(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** 图形验证码：本地 canvas 绘制干扰线与倾斜字符，不依赖任何第三方/境外服务。 */
export function CaptchaBox({ code, onRefresh, issued = false, width = 112, height = 40 }: CaptchaBoxProps) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const seed = useMemo(() => {
    let h = 7;
    for (const ch of code) h = (h * 31 + ch.charCodeAt(0)) % 100000;
    return h + 13;
  }, [code]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const rand = seeded(seed);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#eef3f9";
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 4; i += 1) {
      ctx.strokeStyle = `rgba(${80 + Math.floor(rand() * 120)}, ${110 + Math.floor(rand() * 90)}, 170, 0.55)`;
      ctx.beginPath();
      ctx.moveTo(rand() * width, rand() * height);
      ctx.lineTo(rand() * width, rand() * height);
      ctx.stroke();
    }
    const chars = Array.from(code);
    chars.forEach((ch, i) => {
      ctx.save();
      ctx.translate(14 + i * ((width - 28) / Math.max(chars.length, 1)), height / 2);
      ctx.rotate((rand() - 0.5) * 0.6);
      ctx.font = "bold 22px Menlo, Consolas, monospace";
      ctx.fillStyle = ["#1f4e79", "#7a3b12", "#245c3a", "#5b2a63"][i % 4];
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    });
  }, [seed, code, width, height]);

  return (
    <button
      type="button"
      className="captcha-box"
      title="看不清？点击换一张"
      aria-label="换一张图形验证码"
      data-testid="captcha-box"
      onClick={onRefresh}
    >
      <canvas ref={ref} width={width} height={height} data-testid="captcha-canvas" />
      <span className="captcha-token" data-testid="captcha-token-state" data-token-ready={issued ? "1" : "0"} hidden>
        {issued ? "令牌已下发（绑定手机号，5 分钟内一次性提交有效）" : "令牌未下发"}
      </span>
    </button>
  );
}
