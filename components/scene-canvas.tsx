import { useEffect, useRef } from "react";

export function SceneCanvas() {
  const videoRef = useRef<HTMLVideoElement>(null);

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

    void video.play().catch(() => undefined);

    const onVisibilityChange = () => {
      if (document.hidden) {
        video.pause();
      } else {
        void video.play().catch(() => undefined);
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="scene-stage"
      data-scene="snowfall-forest"
    >
      <video
        ref={videoRef}
        autoPlay
        loop
        muted
        playsInline
        className="scene-stage__video"
        poster="/scenes/snowfall-forest.jpg"
        preload="auto"
      >
        <source src="/scenes/snowfall-forest.mp4" type="video/mp4" />
      </video>
      <div className="scene-stage__vignette" />
    </div>
  );
}
