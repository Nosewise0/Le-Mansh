import type { FromFilm, Layout, ToFilm } from "./messages";

export type Film = {
  load(value: number): void;
  hurry(): void;
  parked: Promise<boolean>;
  stop(): void;
};

// null if the browser can't do it
export function startFilm(host: HTMLElement, header: HTMLElement): Film | null {
  if (!("Worker" in window) || !("transferControlToOffscreen" in HTMLCanvasElement.prototype)) {
    return null;
  }
  const worker = new Worker(new URL("./film.worker.ts", import.meta.url), { type: "module" });
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  host.prepend(canvas);
  const offscreen = canvas.transferControlToOffscreen();

  const send = (message: ToFilm, transfer: Transferable[] = []) => worker.postMessage(message, transfer);
  const sendLayout = () => send({ type: "layout", layout: measure(host, header) });
  let finish!: (parked: boolean) => void;
  const parked = new Promise<boolean>((resolve) => (finish = resolve));
  let loaded = 0;

  worker.onmessage = ({ data }: MessageEvent<FromFilm>) => finish(data === "parked");
  worker.onerror = (event) => {
    console.warn("The opening film could not play.", event.message);
    finish(false);
  };
  send({ type: "start", canvas: offscreen, layout: measure(host, header) }, [offscreen]);
  const observer = new ResizeObserver(sendLayout);
  observer.observe(host);
  observer.observe(header);

  return {
    load(value) {
      if (value <= loaded) return;
      loaded = value;
      if (value >= 1) sendLayout();
      send({ type: "load", value });
    },
    hurry: () => send({ type: "hurry" }),
    parked,
    stop() {
      observer.disconnect();
      worker.terminate();
      canvas.remove();
    },
  };
}

function measure(host: HTMLElement, header: HTMLElement): Layout {
  const { width, height } = host.getBoundingClientRect();
  const logo = header.querySelector(".logo")!.getBoundingClientRect();
  return {
    width,
    height,
    pixelRatio: Math.min(window.devicePixelRatio, 2),
    logo: { x: logo.x, y: logo.y, width: logo.width, height: logo.height },
  };
}
