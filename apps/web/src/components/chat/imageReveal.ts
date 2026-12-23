// A small, temporary pixel layer over the real image. Drawing without reading
// pixels also works for remote images that cannot be fetched with CORS.
const files = new WeakSet<File>();
const seen = new Set<string>();
const revealed = new WeakSet<HTMLImageElement>();

export function revealImage(image: HTMLImageElement | null, file?: File) {
  if (!image?.complete || !image.naturalWidth || revealed.has(image)) return;
  const view = image.ownerDocument.defaultView;
  const src = image.currentSrc || image.src;
  if (!view || !src || seen.has(src) || view.matchMedia("(prefers-reduced-motion: reduce)").matches)
    return;

  const started = view.performance.now();

  // Wait for the loaded image's size, including a pasted thumbnail's frame.
  view.requestAnimationFrame(() => {
    const w = image.offsetWidth;
    const h = image.offsetHeight;
    const style = view.getComputedStyle(image);
    if (
      !image.isConnected ||
      style.visibility === "hidden" ||
      Math.min(w, h) < 24 ||
      revealed.has(image) ||
      seen.has(src) ||
      (image.currentSrc || image.src) !== src
    )
      return;
    if (file && files.has(file)) return;
    if (file) files.add(file);
    revealed.add(image);
    // Bound the cache and never hold on to full data URLs.
    if (src.length < 2048) {
      seen.add(src);
      if (seen.size > 512) seen.delete(seen.values().next().value!);
    }
    const size = Math.max(4, Math.max(w, h) / 64);
    const cols = Math.ceil(w / size);
    const rows = Math.ceil(h / size);
    const canvas = image.ownerDocument.createElement("canvas");

    canvas.width = cols;
    canvas.height = rows;
    canvas.setAttribute("aria-hidden", "true");
    Object.assign(canvas.style, {
      position: "absolute",
      pointerEvents: "none",
      imageRendering: "pixelated",
      left: image.offsetLeft + "px",
      top: image.offsetTop + "px",
      width: w + "px",
      height: h + "px",
      borderRadius: style.borderRadius,
    });
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const scale = (style.objectFit === "cover" ? Math.max : Math.min)(
      w / image.naturalWidth,
      h / image.naturalHeight,
    );
    const width = (image.naturalWidth * scale * cols) / w;
    const height = (image.naturalHeight * scale * rows) / h;
    const sample = image.ownerDocument.createElement("canvas");
    sample.width = cols;
    sample.height = rows;
    const pixels = sample.getContext("2d");
    if (!pixels) return;
    pixels.drawImage(image, (cols - width) / 2, (rows - height) / 2, width, height);
    image.after(canvas);
    const noise = Float32Array.from({ length: cols * rows }, () => Math.random());
    let last = -1;
    const paint = (now: number) => {
      const t = (now - started) / 780;
      if (
        t >= 1 ||
        !image.isConnected ||
        (!file && (image.currentSrc || image.src) !== src) ||
        image.offsetWidth !== w ||
        image.offsetHeight !== h
      )
        return canvas.remove();
      const step = Math.floor(t * 22);
      if (step !== last) {
        last = step;
        ctx.clearRect(0, 0, cols, rows);
        ctx.globalCompositeOperation = "source-over";
        ctx.drawImage(sample, 0, 0);
        ctx.globalCompositeOperation = "source-atop";
        for (let i = 0; i < noise.length; i++) {
          const x = i % cols;
          const y = Math.floor(i / cols);
          const wave = Math.sin(x * 0.31 + t * 5) + Math.cos(y * 0.44 - t * 6);
          const threshold = 0.43 + wave * 0.09 + (noise[i]! - 0.5) * 0.49;
          if (t > threshold) ctx.clearRect(x, y, 1, 1);
          else {
            ctx.fillStyle = Math.random() > 0.55 ? "#ffffff" : "#10131a";
            ctx.globalAlpha = (0.12 + Math.random() * 0.32) * (1 - t);
            ctx.fillRect(x, y, 1, 1);
          }
        }
        ctx.globalAlpha = 1;
        canvas.style.opacity = String(Math.min(1, (1 - t) * 3));
      }
      view.requestAnimationFrame(paint);
    };
    paint(view.performance.now());
  });
}
