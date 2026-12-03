"use client";

/**
 * Last resort when the app shell itself fails. It renders its own document without the app's
 * styles, so it carries a few plain ones and follows the device's light or dark setting.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          fontFamily: "system-ui, sans-serif",
          colorScheme: "light dark",
          background: "Canvas",
          color: "CanvasText",
        }}
      >
        <title>Attune could not start</title>
        <main role="alert" style={{ maxWidth: "28rem", padding: "2rem", textAlign: "center", lineHeight: 1.6 }}>
          <h1 style={{ fontSize: "1.5rem", margin: "0 0 0.5rem" }}>Attune could not start</h1>
          <p style={{ margin: "0 0 1.5rem" }}>Something went wrong. Your plan, notes and settings are safe on this device.</p>
          <button
            type="button"
            onClick={() => retry()}
            style={{ minHeight: 44, padding: "0 1.25rem", fontSize: "1rem", borderRadius: 12, cursor: "pointer" }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
