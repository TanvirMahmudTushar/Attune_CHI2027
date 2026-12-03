/**
 * A script that runs while the HTML is parsed, before first paint (see Next's "Preventing flash
 * before hydration" guide). The type swap keeps React from warning about client-rendered scripts.
 */
export function InlineScript({ html }: { html: string }) {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/** Applies comfort settings saved on this device (or the device's own preferences) to <html> before anything is drawn. */
export const SETTINGS_SCRIPT = `try{var r=localStorage.getItem("attune:v1")||localStorage.getItem("pace:v1");var st=r&&JSON.parse(r).state;st=(st&&st.settings)||{};if(st){var d=document.documentElement;var c=st.contrast;if(c!=="more"&&c!=="normal")c=matchMedia("(prefers-contrast: more)").matches?"more":"normal";d.dataset.contrast=c;d.dataset.motion=st.motion==="reduce"?"reduce":"system";d.dataset.calm=st.calm===true?"true":"false";d.dataset.font=st.font==="legible"?"legible":"geist";var t=[100,115,130,150].indexOf(st.textSize)>=0?st.textSize:100;d.style.setProperty("--text-scale",String(t/100));var th=st.theme==="light"||st.theme==="system"?st.theme:"dark";if(th==="system")th=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";d.dataset.theme=th;if(th==="light"){d.classList.remove("dark");d.style.colorScheme="light";}}}catch(e){}`;
