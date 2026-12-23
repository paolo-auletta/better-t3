const files = new WeakSet<File>();
const seen = new Set<string>();
const revealed = new WeakSet<HTMLImageElement>();
const cardBg = "#1B1B1B";

let accelerated: boolean | undefined;

function supportsReveal() {
  if (accelerated !== undefined) return accelerated;
  const gl = document
    .createElement("canvas")
    .getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  if (!gl) return (accelerated = false);
  // Chromium can still return SwiftShader here. Compiling the mosaic on the CPU
  // can block the chat for seconds, so leave the original image visible instead.
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  accelerated =
    !info || !/swiftshader|llvmpipe/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return accelerated;
}

export function revealImage(image: HTMLImageElement | null, file?: File) {
  if (!image?.complete || !image.naturalWidth || revealed.has(image) || (file && files.has(file)))
    return;
  const view = image.ownerDocument.defaultView;
  const src = image.currentSrc || image.src;
  if (!view || !src || seen.has(src) || view.matchMedia("(prefers-reduced-motion: reduce)").matches)
    return;

  const w = image.offsetWidth;
  const h = image.offsetHeight;
  const style = view.getComputedStyle(image);
  const bounds = image.getBoundingClientRect();
  if (
    !image.isConnected ||
    style.visibility === "hidden" ||
    Math.min(w, h) < 24 ||
    bounds.bottom <= 0 ||
    bounds.top >= view.innerHeight ||
    !supportsReveal()
  )
    return;

  if (file) files.add(file);
  revealed.add(image);
  if (src.length < 2048) {
    seen.add(src);
    if (seen.size > 512) seen.delete(seen.values().next().value!);
  }

  // Image FX draws a cover crop. Fit the layer to the painted area for letterboxed images.
  const scale = Math.min(w / image.naturalWidth, h / image.naturalHeight);
  const contain = style.objectFit === "contain";
  const cssWidth = contain ? Math.round(image.naturalWidth * scale) : w;
  const cssHeight = contain ? Math.round(image.naturalHeight * scale) : h;
  const layer = image.ownerDocument.createElement("span");
  layer.setAttribute("aria-hidden", "true");
  layer.className = "image-reveal";
  Object.assign(layer.style, {
    backgroundColor: cardBg,
    left: image.offsetLeft + (w - cssWidth) / 2 + "px",
    top: image.offsetTop + (h - cssHeight) / 2 + "px",
    width: cssWidth + "px",
    height: cssHeight + "px",
    borderRadius: style.borderRadius,
  });
  image.after(layer);

  let delay: number | undefined;
  let dispose: (() => void) | undefined;
  const finish = () => {
    view.clearTimeout(delay);
    view.clearTimeout(timeout);
    resize.disconnect();
    image.removeEventListener("load", check);
    layer.remove();
    dispose?.();
    dispose = undefined;
  };
  // A blocked chunk or lost WebGL context must never leave the photo covered.
  const timeout = view.setTimeout(finish, 5500);
  const check = () => {
    if (
      !image.isConnected ||
      !layer.isConnected ||
      (!file && (image.currentSrc || image.src) !== src) ||
      image.offsetWidth !== w ||
      image.offsetHeight !== h
    )
      finish();
  };
  const resize = new view.ResizeObserver(check);
  resize.observe(image);
  image.addEventListener("load", check);

  // Image FX uses .width and .height as source pixels. The displayed node
  // reports CSS dimensions, so give the shader a detached, intrinsic-size image.
  const source = new view.Image();
  source.referrerPolicy = image.referrerPolicy;
  if (image.crossOrigin !== null) source.crossOrigin = image.crossOrigin;
  source.src = src;
  void Promise.all([import("img-fx"), source.decode()])
    .then(([{ createInstance, createReveal, destroyInstance, PRESETS }]) => {
      if (!layer.isConnected) return;
      const shaderCanvas = image.ownerDocument.createElement("canvas");
      const canvas = image.ownerDocument.createElement("canvas");
      layer.append(shaderCanvas, canvas);
      const size = { cssWidth, cssHeight };
      const active = createInstance({
        ...size,
        canvas: shaderCanvas,
        preset: PRESETS["pixels-organic"].modes.dark,
        cardBg,
      });
      dispose = () => destroyInstance(active);
      const reveal = createReveal({ ...size, canvas, shaderCanvas });
      active.reveal = reveal;
      // Use the demo's first-cycle delay and native dissolve, then return to the
      // original accessible image instead of cycling through the gallery.
      delay = view.setTimeout(() => {
        reveal.startReveal({
          ...size,
          image: source,
          onRevealComplete: () => {
            // The shader overscans the edges slightly. Blend back to the exact crop.
            const fade = layer.animate([{ opacity: 1 }, { opacity: 0 }], 150);
            fade.onfinish = finish;
          },
        });
      }, Math.random() * 1500);
    })
    .catch(finish);
}
