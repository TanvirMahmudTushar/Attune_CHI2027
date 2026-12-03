/** The black canvas with slow aurora light, a fading dot grid and film grain. Decorative only. */
export function Background() {
  return (
    <div className="attune-bg" aria-hidden>
      <div className="orb orb-1" />
      <div className="orb orb-2" />
      <div className="orb orb-3" />
      <div className="grid" />
      <div className="grain" />
      <div className="vignette" />
    </div>
  );
}
