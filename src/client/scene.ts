import { $, D, W, on } from "./dom.ts";

let video: HTMLVideoElement | null = null;
let isReduced = false;
let paused = false;

export function initScene(): void {
  const stage = $(".scene-stage");

  video = $<HTMLVideoElement>(".scene-stage__video", stage ?? D);
  if (!stage || !video) return;

  const mq = W.matchMedia("(prefers-reduced-motion: reduce)");

  isReduced = mq.matches;
  const play = () => {
    if (!isReduced && !D.hidden && !paused) void video?.play().catch(() => {});
  };

  on(video, "playing", () => {
    stage.dataset.playing = "true";
  });
  if (isReduced) video.pause();
  else W.setTimeout(play, 120);

  on(D, "visibilitychange", () => (D.hidden ? video?.pause() : play()));
  on(mq, "change", (e) => {
    isReduced = (e as MediaQueryListEvent).matches;
    if (isReduced) {
      video?.pause();
      stage.dataset.playing = "false";
    } else {
      play();
    }
  });
}

export function pauseScene(): boolean {
  if (!video || video.paused) return false;
  paused = true;
  video.pause();

  return true;
}

export function resumeScene(wasPlaying: boolean): void {
  paused = false;
  if (wasPlaying && video && !isReduced && !D.hidden) {
    void video.play().catch(() => {});
  }
}
