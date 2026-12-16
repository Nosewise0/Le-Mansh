import { meet, plumeThrough, readAir, smokeRound, type Field, type Threads } from "./air";

export type ToAir =
  | { type: "load"; car: string; threads: number }
  | { type: "plume"; car: string; threads: number; at: number[] }
  | { type: "plume"; car: string; threads: number; eye: number[]; way: number[] };

export type FromAir =
  | { type: "air"; car: string; threads: Threads; pressure: Uint8Array }
  | { type: "failed"; car: string; reason: string }
  | { type: "plume"; car: string; threads: Threads };

const fields = new Map<string, Field>();
const send = (message: FromAir, transfer: Transferable[]) =>
  (self as unknown as Worker).postMessage(message, transfer);

self.onmessage = async ({ data }: MessageEvent<ToAir>) => {
  const { car } = data;
  if (data.type === "load") {
    try {
      const field = await readAir(`/air/${car}.bin`);
      fields.set(car, field);
      const threads = smokeRound(field, data.threads);
      send({ type: "air", car, threads, pressure: field.pressure }, [
        threads.places.buffer,
        threads.looks.buffer,
        field.pressure.buffer,
      ]);
    } catch (error) {
      send({ type: "failed", car, reason: String(error) }, []);
    }
    return;
  }
  const field = fields.get(car);
  if (!field) return;
  const at = "at" in data ? data.at : meet(field, data.eye, data.way);
  const threads = plumeThrough(field, data.threads, at);
  send({ type: "plume", car, threads }, [threads.places.buffer, threads.looks.buffer]);
};
