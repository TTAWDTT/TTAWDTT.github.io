import { useEffect, useRef, useState } from "react";

export function SceneCanvas() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const video = videoRef.current;

    if (!video) {
      return;
    }

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    if (reduceMotion) {
      video.pause();

      return;
    }

    const startVideo = () => {
      if (document.hidden) {
        return;
      }

      void video.play().catch(() => undefined);
    };

    // Defer video buffering slightly so HTML, JS, and fonts finish first.
    const timer = window.setTimeout(startVideo, 120);

    const onVisibilityChange = () => {
      if (document.hidden) {
        video.pause();
      } else {
        void video.play().catch(() => undefined);
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="scene-stage"
      data-playing={playing ? "true" : "false"}
      data-scene="snowfall-forest"
    >
      <div className="scene-stage__media">
        <img
          alt=""
          className="scene-stage__poster"
          decoding="async"
          fetchPriority="high"
          src="/scenes/snowfall-forest.jpg"
        />
        <video
          ref={videoRef}
          disablePictureInPicture
          disableRemotePlayback
          loop
          muted
          playsInline
          className="scene-stage__video"
          poster="/scenes/snowfall-forest.jpg"
          preload="none"
          onPlaying={() => setPlaying(true)}
        >
          <source src="/scenes/snowfall-forest.mp4" type="video/mp4" />
        </video>
      </div>
      <div className="scene-stage__vignette" />
    </div>
  );
}
