import { analyze } from "./analysis";
import type { Draft } from "./draft";
import { friendly } from "./validate";

self.onmessage = ({ data }: MessageEvent<{ draft: Draft; peers: Draft[] }>) => {
  try {
    const report = analyze(data.draft, progress => self.postMessage({ progress }), data.peers);
    self.postMessage({ report });
  } catch (error) {
    self.postMessage({ report: { level: data.draft.level.id, errors: [friendly(error)], warnings: [], data: null } });
  }
};
