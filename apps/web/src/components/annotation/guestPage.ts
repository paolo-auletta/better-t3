import {
  pictureGrid,
  union,
  type AnnotationPage,
  type PageCapture,
  type PageSpot,
  type PageState,
  type Target,
} from "./annotationPage";
import {
  loadTextFont,
  PAGE_FRAME,
  paintSpecs,
  TEXT_FONT_FAMILY,
  type MarkSpec,
  type Point,
  type Rect,
  type Region,
} from "./marks";

type Guest = HTMLElementTagNameMap["webview"] & {
  readonly capturePage?: () => Promise<{ toDataURL: () => string }>;
};

let textFontData: Promise<string | null> | null = null;

/** Labels in the page are drawn and photographed in the same font as in the app. */
async function installTextFont(guest: Guest) {
  textFontData ??= loadTextFont().then((bytes) => {
    if (!bytes) return null;
    const view = new Uint8Array(bytes);
    let binary = "";
    for (let index = 0; index < view.length; index += 0x8000)
      binary += String.fromCharCode(...view.subarray(index, index + 0x8000));
    return btoa(binary);
  });
  const data = await textFontData;
  if (!data) return;
  await guest
    .executeJavaScript(
      `window.__t3Annotations?.font(${JSON.stringify(TEXT_FONT_FAMILY)}, ${JSON.stringify(data)})`,
    )
    .catch(() => {});
}

/**
 * Runs inside the page. The marks live in the page itself, so they scroll in the same frame as what
 * they point at. It sits in the top layer and a closed shadow root: above the page's own dialogs,
 * out of reach of its styles, and never in the way of a click.
 */
const GUEST_SCRIPT = `(() => {
  const KEY = "__t3Annotations";
  if (window[KEY]) return window[KEY].open();
  const NS = "http://www.w3.org/2000/svg";
  const host = document.createElement("div");
  host.setAttribute("popover", "manual");
  host.setAttribute("aria-hidden", "true");
  const style = { all: "initial", display: "block", position: "fixed", inset: "0", width: "100%",
    height: "100%", "max-width": "none", "max-height": "none", margin: "0", padding: "0", border: "0",
    background: "none", overflow: "hidden", "pointer-events": "none", "z-index": "2147483647" };
  for (const name in style) host.style.setProperty(name, style[name], "important");
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("width", "100%");
  svg.setAttribute("height", "100%");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.style.display = "block";
  const defs = svg.appendChild(document.createElementNS(NS, "defs"));
  host.attachShadow({ mode: "closed" }).appendChild(svg);
  // \`raise\` also puts it above a dialog the page opened since.
  const show = (raise) => {
    if (!host.isConnected) document.documentElement.appendChild(host);
    try {
      if (raise && host.matches(":popover-open")) host.hidePopover();
      if (!host.matches(":popover-open")) host.showPopover();
    } catch {}
  };
  // A scrolling area goes by its path in the document, which finds it again after a reload.
  // "#" enters the shadow root of a web component.
  const areas = new Map();
  const groups = new Map();
  const marks = new Map();
  let count = 0;
  let version = 0;
  // Counts the moves to another place in the page's own history. Rewriting the address is not one.
  let turn = 0;
  const id = crypto.getRandomValues(new Uint32Array(2)).join("-");
  const fonts = {};
  let waiting = [];
  const held = new Map();
  let holding = null;
  // "@" marks an element that sticks to the screen: marks on it follow its box, not a scroll offset.
  const idOf = (el, kind) => {
    for (const [id, area] of areas) if (area === el && id.startsWith("@") === (kind === "@")) return id;
    const steps = [];
    for (let node = el; node !== document.documentElement; ) {
      const above = node.parentNode;
      if (!above) { steps.unshift("detached-" + ++count); break; }
      steps.unshift([...above.children].indexOf(node) + ":" + node.localName);
      if (above.host) steps.unshift("#");
      node = above.host ?? above;
    }
    const id = kind + steps.join("/");
    areas.set(id, el);
    return id;
  };
  const areaOf = (id) => {
    let el = areas.get(id);
    if (el?.isConnected) return el;
    el = document.documentElement;
    for (const step of id.replace("@", "").split("/")) {
      const [index, name] = step.split(":");
      el = step === "#" ? el?.shadowRoot : el?.children?.[index];
      if (name && el?.localName !== name) el = null;
    }
    // The page can have changed since, and something else can be at that place.
    if (el && !(id.startsWith("@") ? sticks(el) : scrolls(el, "y") || scrolls(el, "x"))) el = null;
    areas.set(id, el);
    return el;
  };
  const clips = (el) => {
    if (el === document.body || el === document.documentElement) return false;
    const { overflowX, overflowY } = getComputedStyle(el);
    return overflowX !== "visible" || overflowY !== "visible";
  };
  // An area inside another one shows only where both do. \`size\` is its own box: contents that keep
  // to its right or bottom edge move when it grows, even where it starts stays put.
  const frameOf = (id) => {
    const seen = { left: 0, top: 0, right: innerWidth, bottom: innerHeight, width: innerWidth, height: innerHeight };
    if (id === "page") return { x: -scrollX, y: -scrollY, ...seen, scrollX, scrollY };
    const el = areaOf(id);
    if (!el || !el.isConnected)
      return { x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, scrollX: 0, scrollY: 0,
        size: [0, 0] };
    const stuck = id.startsWith("@");
    for (let at = stuck ? parent(el) : el; at; at = parent(at)) {
      if (stuck && getComputedStyle(el).position === "fixed") break;
      if (at === el || clips(at)) {
        const box = at.getBoundingClientRect();
        const left = box.left + at.clientLeft, top = box.top + at.clientTop;
        seen.left = Math.max(seen.left, left);
        seen.top = Math.max(seen.top, top);
        seen.right = Math.min(seen.right, left + at.clientWidth);
        seen.bottom = Math.min(seen.bottom, top + at.clientHeight);
        seen.width = Math.min(seen.width, at.clientWidth);
        seen.height = Math.min(seen.height, at.clientHeight);
      }
      if (getComputedStyle(at).position === "fixed") break;
    }
    const box = el.getBoundingClientRect();
    if (stuck) return { x: box.left, y: box.top, ...seen, scrollX: 0, scrollY: 0, size: [box.width, box.height] };
    return { x: box.left + el.clientLeft - el.scrollLeft, y: box.top + el.clientTop - el.scrollTop, ...seen,
      scrollX: el.scrollLeft, scrollY: el.scrollTop, size: [el.clientWidth, el.clientHeight] };
  };
  const state = () => {
    const frames = { page: frameOf("page") };
    for (const id of areas.keys()) frames[id] = frameOf(id);
    return { version, turn, document: id, address: location.href, width: innerWidth, height: innerHeight, frames };
  };
  const group = (id) => {
    let entry = groups.get(id);
    if (entry) return entry;
    const outer = svg.appendChild(document.createElementNS(NS, "g"));
    const inner = outer.appendChild(document.createElementNS(NS, "g"));
    const clip = defs.appendChild(document.createElementNS(NS, "clipPath"));
    clip.id = "clip-" + ++count;
    const rect = clip.appendChild(document.createElementNS(NS, "rect"));
    outer.setAttribute("clip-path", "url(#" + clip.id + ")");
    entry = { inner, rect };
    groups.set(id, entry);
    return entry;
  };
  // Where the marks were last drawn, which a page can move away from without a scroll or a resize.
  const placed = new Map();
  const slipped = () => [...placed].some(([id, at]) => JSON.stringify(frameOf(id)) !== at);
  const place = () => {
    placed.clear();
    for (const [id, { inner, rect }] of groups) {
      const frame = frameOf(id);
      placed.set(id, JSON.stringify(frame));
      const { x, y, left, top, right, bottom } = frame;
      inner.setAttribute("transform", "translate(" + x + " " + y + ")");
      rect.setAttribute("x", left);
      rect.setAttribute("y", top);
      rect.setAttribute("width", Math.max(0, right - left));
      rect.setAttribute("height", Math.max(0, bottom - top));
    }
  };
  const moved = () => {
    place();
    version += 1;
    const ready = waiting;
    waiting = [];
    if (ready.length) { const now = state(); for (const resolve of ready) resolve(now); }
  };
  const pathOf = (url) => url.replace(/#.*$/, "");
  window.navigation?.addEventListener("currententrychange", (event) => {
    if (event.navigationType !== "replace" && pathOf(event.from.url) !== pathOf(location.href)) turn += 1;
    moved();
  });
  addEventListener("scroll", moved, { capture: true, passive: true });
  addEventListener("resize", moved);
  const resized = new ResizeObserver(moved);
  resized.observe(document.documentElement);
  const under = (x, y) => {
    let el = document.elementFromPoint(x, y);
    while (el && el.shadowRoot) {
      const inner = el.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === el) break;
      el = inner;
    }
    return el;
  };
  const parent = (el) => el.assignedSlot || el.parentElement || (el.getRootNode().host ?? null);
  const root = () => document.scrollingElement || document.documentElement;
  const scrolls = (el, axis) => {
    if (el === root() || el === document.body || el === document.documentElement) return false;
    const style = getComputedStyle(el);
    return axis === "y"
      ? /auto|scroll|overlay/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 1
      : /auto|scroll|overlay/.test(style.overflowX) && el.scrollWidth > el.clientWidth + 1;
  };
  const sticks = (el) => /fixed|sticky/.test(getComputedStyle(el).position);
  const describe = (el) => {
    const name = el.tagName.toLowerCase();
    const id = el.id ? "#" + el.id : "";
    const classes = [...el.classList].slice(0, 3).map((name) => "." + name).join("");
    const text = (el.getAttribute("aria-label") || el.getAttribute("alt") || el.innerText || "")
      .replace(/\\s+/g, " ").trim();
    return (name + id + classes).slice(0, 120) +
      (text ? ' "' + (text.length > 80 ? text.slice(0, 79) + "…" : text) + '"' : "");
  };
  window[KEY] = {
    state,
    open() { show(); return state(); },
    next: (seen) => seen !== version ? state() : new Promise((resolve) => waiting.push(resolve)),
    locate(x, y) {
      const target = under(x, y);
      let frame = "page";
      for (let el = target; el; el = parent(el)) {
        if (scrolls(el, "y") || scrolls(el, "x")) { frame = idOf(el, ""); break; }
        if (sticks(el)) { frame = idOf(el, "@"); break; }
      }
      let element = null;
      if (target && target !== document.documentElement && target !== document.body) {
        const box = target.getBoundingClientRect();
        element = { rect: { x: box.x, y: box.y, width: box.width, height: box.height }, label: describe(target) };
      }
      return { frame, element, state: state() };
    },
    sync(order, changed) {
      show();
      const known = areas.size;
      for (const spec of changed) {
        if (spec.frame !== "page") areaOf(spec.frame);
        const text = "lines" in spec;
        let node = marks.get(spec.id);
        if (!node || (node.tagName === "path") === text) {
          node?.remove();
          node = document.createElementNS(NS, text ? "text" : "path");
          marks.set(spec.id, node);
        }
        if (text) {
          node.replaceChildren(...spec.lines.map((line) => {
            const span = document.createElementNS(NS, "tspan");
            span.setAttribute("x", line.x);
            span.setAttribute("y", line.y);
            span.textContent = line.text;
            return span;
          }));
          node.style.font = spec.font;
          node.style.whiteSpace = "pre";
          node.style.direction = "ltr";
          node.style.paintOrder = "stroke";
          node.setAttribute("fill", spec.color);
          node.setAttribute("stroke", spec.outline);
          node.setAttribute("stroke-width", spec.outlineWidth);
        } else {
          node.setAttribute("d", spec.path);
          node.setAttribute("stroke", spec.color);
          node.setAttribute("stroke-width", spec.width);
          node.setAttribute("fill", spec.fill ? spec.color : "none");
          node.setAttribute("opacity", spec.opacity);
        }
        node.dataset.frame = spec.frame;
      }
      const kept = new Set(order);
      for (const [id, node] of marks) if (!kept.has(id)) { node.remove(); marks.delete(id); }
      const last = new Map();
      for (const id of order) {
        const node = marks.get(id);
        if (!node) continue;
        const { inner } = group(node.dataset.frame);
        const before = last.get(inner);
        const next = before ? before.nextSibling : inner.firstChild;
        if (next !== node) inner.insertBefore(node, next);
        last.set(inner, node);
      }
      if (areas.size === known) place();
      else moved();
    },
    wheel(x, y, dx, dy) {
      const axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      let left = dx, top = dy;
      for (let el = under(x, y); el; el = parent(el)) {
        if (!scrolls(el, axis)) continue;
        const before = [el.scrollLeft, el.scrollTop];
        el.scrollBy({ left, top, behavior: "instant" });
        if (el.scrollLeft !== before[0] || el.scrollTop !== before[1]) { moved(); return; }
      }
      root().scrollBy({ left, top, behavior: "instant" });
      moved();
    },
    async reveal(frame, x, y) {
      const el = frame === "page" ? root() : areaOf(frame);
      for (let at = el; at; at = parent(at))
        if (!held.has(at)) held.set(at, [at.scrollLeft, at.scrollTop]);
      if (!held.has(root())) held.set(root(), [root().scrollLeft, root().scrollTop]);
      if (frame !== "page") el?.scrollIntoView({ block: "nearest", behavior: "instant" });
      if (!frame.startsWith("@")) el?.scrollTo({ left: x, top: y, behavior: "instant" });
      moved();
      await this.painted();
      return state();
    },
    // Puts back everything that \`reveal\` scrolled.
    async restore() {
      for (const [el, [left, top]] of held) el.scrollTo({ left, top, behavior: "instant" });
      held.clear();
      moved();
      await this.painted();
    },
    /**
     * Draws the marks where their content is now, and watches that it stays there until \`release\`.
     * A resize observer answers after layout and before paint, so it sees what each frame shows.
     */
    hold() {
      this.release();
      show(true);
      if (slipped()) moved();
      else place();
      const root = document.documentElement;
      const look = new ResizeObserver(() => {
        look.disconnect();
        watch.slipped ||= slipped();
        watch.frame = requestAnimationFrame(() => look.observe(root));
      });
      const watch = { slipped: false, frame: 0, look };
      holding = watch;
      look.observe(root);
    },
    release() {
      if (!holding) return;
      holding.look.disconnect();
      cancelAnimationFrame(holding.frame);
      holding = null;
    },
    /**
     * Waits until what is there now has been painted, and tells whether these marks are part of it,
     * still where \`hold\` drew them. A frame that never comes means no.
     */
    async confirm(ids) {
      const watch = holding;
      const painted = await this.painted(2000);
      const there = host.isConnected && host.matches(":popover-open") && ids.every((id) => {
        const node = marks.get(id);
        return !!node && svg.contains(node) &&
          (node.dataset.frame === "page" || !!areaOf(node.dataset.frame)?.isConnected);
      });
      const still = !!watch && watch === holding && !watch.slipped && !slipped();
      return { covered: painted && there && still, state: state() };
    },
    lost(frames) {
      moved();
      return frames.filter((id) => id !== "page" && !areaOf(id)?.isConnected);
    },
    painted: (limit = 300) => Promise.race([
      new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))),
      new Promise((resolve) => setTimeout(() => resolve(false), limit)),
    ]),
    // Bytes, not a URL: the page's own rules could refuse to load a font, and none is fetched offline.
    font(family, data) {
      fonts[family] ??= new FontFace(family, Uint8Array.from(atob(data), (c) => c.charCodeAt(0)))
        .load().then((face) => { document.fonts.add(face); return true; }, () => false);
      return fonts[family];
    },
    // Stays ready to open again, so a drawing left for later finds the same scrolling areas.
    close() {
      this.release();
      host.remove();
      for (const node of marks.values()) node.remove();
      marks.clear();
      for (const resolve of waiting) resolve(null);
      waiting = [];
    },
  };
  show();
  return state();
})()`;

interface GuestState extends PageState {
  readonly turn: number;
  /** Tells one load of a page from the next. */
  readonly document: string;
  readonly address: string;
}

const isState = (value: unknown): value is GuestState =>
  typeof value === "object" && value !== null && "frames" in value && "version" in value;

const isSameView = (a: PageState, b: PageState) =>
  a.version === b.version && JSON.stringify(a.frames) === JSON.stringify(b.frames);

type Cover = Extract<MarkSpec, { readonly path: string }>;

const withoutHash = (url: string) => url.replace(/#.*$/, "");

const MAX_VIEWS = 9;
const VIEW_MARGIN = 24;
/** A page that moves under its covers gets a few chances to hold still for the picture. */
const MAX_SHOTS = 3;

interface View {
  readonly frame: string;
  readonly x: number;
  readonly y: number;
}

const isShown = ({ frame, box }: Target, state: PageState) => {
  const at = state.frames[frame];
  return (
    !!at &&
    box.x + at.x >= at.left - 1 &&
    box.x + box.width + at.x <= at.right + 1 &&
    box.y + at.y >= at.top - 1 &&
    box.y + box.height + at.y <= at.bottom + 1
  );
};

/** Scroll offsets that show all of `from`–`to`, staying at `now` when that already does. */
function stops(from: number, to: number, size: number, now: number): ReadonlyArray<number> {
  if (from >= now && to <= now + size) return [now];
  if (to - from <= size) return [(from + to - size) / 2];
  const count = Math.ceil((to - from + 2 * VIEW_MARGIN) / size);
  return Array.from({ length: count }, (_, index) => from - VIEW_MARGIN + index * size);
}

/** The scroll positions that show the targets, as many as one picture can hold, and what is left. */
function viewsFor<T extends Target>(targets: ReadonlyArray<T>, state: PageState) {
  const left: T[] = [];
  const views: View[] = [];
  if (targets.every((target) => isShown(target, state))) return { views, left };
  const groups: Array<{ frame: string; box: Rect; targets: T[] }> = [];
  for (const target of targets.toSorted((a, b) => a.box.y - b.box.y || a.box.x - b.box.x)) {
    const at = state.frames[target.frame];
    if (!at) continue;
    const { box } = target;
    const near = groups.find((group) => {
      if (group.frame !== target.frame) return false;
      const both = union(group.box, box);
      return both.width <= at.width - VIEW_MARGIN && both.height <= at.height - VIEW_MARGIN;
    });
    if (near) {
      near.box = union(near.box, box);
      near.targets.push(target);
    } else groups.push({ frame: target.frame, box, targets: [target] });
  }
  for (const { frame, box, targets } of groups) {
    const at = state.frames[frame]!;
    const sticks = frame.startsWith("@");
    const xs = sticks ? [0] : stops(box.x, box.x + box.width, at.width, at.scrollX);
    const ys = sticks ? [0] : stops(box.y, box.y + box.height, at.height, at.scrollY);
    if (views.length > 0 && views.length + xs.length * ys.length > MAX_VIEWS) {
      left.push(...targets);
      continue;
    }
    // Only one target on its own can be larger than a picture; the rest of it goes in the next.
    const columns = xs.slice(0, MAX_VIEWS);
    const rows = ys.slice(0, Math.max(1, Math.floor(MAX_VIEWS / columns.length)));
    views.push(...rows.flatMap((y) => columns.map((x) => ({ frame, x, y }))));
    const x = xs[columns.length];
    const y = ys[rows.length];
    const right = box.x + box.width;
    const bottom = box.y + box.height;
    for (const target of targets) {
      if (x !== undefined && x < right)
        left.push({
          ...target,
          box: { x, y: box.y, width: right - x, height: Math.min(bottom, y ?? bottom) - box.y },
        });
      if (y !== undefined && y < bottom)
        left.push({ ...target, box: { ...box, y, height: bottom - y } });
    }
  }
  return { views, left };
}

/** The live page of a desktop browser tab, as a surface to annotate. */
export class GuestPage implements AnnotationPage {
  private current: GuestState;
  private readonly listeners = new Set<() => void>();
  private sent = new Map<string, MarkSpec>();
  private latest: ReadonlyArray<MarkSpec> = [];
  private disposed = false;
  private capturing = false;
  private wheel: { x: number; y: number; dx: number; dy: number } | null = null;
  private scrolling = false;

  private constructor(
    private readonly guest: Guest,
    private readonly shoot: () => Promise<Blob>,
    state: GuestState,
  ) {
    this.current = state;
    guest.addEventListener("dom-ready", this.reinstall);
    void this.follow();
  }

  static async open(guest: Guest, shoot: () => Promise<Blob>): Promise<GuestPage> {
    const state = await guest.executeJavaScript(GUEST_SCRIPT);
    if (!isState(state)) throw new Error("The page cannot be annotated");
    await installTextFont(guest);
    return new GuestPage(guest, shoot, state);
  }

  onGone: (() => void) | null = null;
  readonly state = () => this.current;
  readonly address = () => this.current.address;
  readonly home = () => PAGE_FRAME;
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  private accept(state: unknown, loaded = false) {
    if (this.disposed || !isState(state)) return;
    const { turn, address } = this.current;
    // A new document starts counting again, and is the same page only at the same address.
    if (loaded ? withoutHash(state.address) !== withoutHash(address) : state.turn !== turn) {
      this.dispose();
      this.onGone?.();
      return;
    }
    this.current = state;
    for (const listener of this.listeners) listener();
  }

  private call(expression: string): Promise<unknown> {
    return this.guest.executeJavaScript(`window.__t3Annotations?.${expression}`);
  }

  /** The page answers when it next scrolls or resizes, so nothing polls while it is still. */
  private async follow() {
    const generation = this.generation;
    while (!this.disposed && generation === this.generation) {
      const state = await this.call(`next(${this.current.version})`).catch(() => null);
      if (generation !== this.generation || !isState(state)) return;
      this.accept(state);
    }
  }
  private generation = 0;

  // A reload throws the marks away with the document; put them back in the new one.
  private readonly reinstall = () => {
    if (this.disposed) return;
    this.generation += 1;
    this.sent = new Map();
    void this.guest
      .executeJavaScript(GUEST_SCRIPT)
      .then((state) => installTextFont(this.guest).then(() => state))
      .then((state) => {
        this.accept(state, true);
        if (this.disposed) return;
        this.show(this.latest);
        void this.follow();
      })
      .catch(() => {});
  };

  private send(specs: ReadonlyArray<MarkSpec>): Promise<unknown> {
    const changed = specs.filter((spec) => this.sent.get(spec.id) !== spec);
    const sent = new Map(specs.map((spec) => [spec.id, spec]));
    this.sent = sent;
    return this.call(
      `sync(${JSON.stringify(specs.map((spec) => spec.id))}, ${JSON.stringify(changed)})`,
    ).catch((error: unknown) => {
      // The page may have none of them, so the next one sends them all.
      if (this.sent === sent) this.sent = new Map();
      throw error;
    });
  }

  show(specs: ReadonlyArray<MarkSpec>) {
    this.latest = specs;
    if (this.capturing || this.disposed) return;
    const shown = [...this.sent.values()];
    if (shown.length === specs.length && specs.every((spec, index) => spec === shown[index]))
      return;
    void this.send(specs).catch(() => {});
  }

  async locate({ x, y }: Point): Promise<PageSpot | null> {
    const spot = (await this.call(`locate(${x}, ${y})`).catch(() => null)) as
      | (PageSpot & { readonly state: GuestState })
      | null;
    if (spot) this.accept(spot.state);
    return spot ?? null;
  }

  async lost(frames: ReadonlyArray<string>) {
    return (await this.call(`lost(${JSON.stringify(frames)})`)) as ReadonlyArray<string>;
  }

  /** Scrolls what is under the pointer. Moves that arrive while one is applied join the next. */
  scroll({ x, y }: Point, dx: number, dy: number) {
    if (this.capturing) return;
    this.wheel = { x, y, dx: (this.wheel?.dx ?? 0) + dx, dy: (this.wheel?.dy ?? 0) + dy };
    if (this.scrolling) return;
    this.scrolling = true;
    void (async () => {
      while (this.wheel) {
        const { x, y, dx, dy } = this.wheel;
        this.wheel = null;
        await this.call(`wheel(${x}, ${y}, ${dx}, ${dy})`).catch(() => {});
      }
      this.scrolling = false;
    })();
  }

  /**
   * A picture of the page as it is now. What a cover hides must never be in it, so nothing is
   * returned unless the page confirms the covers, in the same place, before and after, on frames
   * still the size they were when each cover was drawn.
   */
  private async photograph(document: string, covers: ReadonlyArray<Cover>, drawn: string) {
    const ids = covers.map((spec) => spec.id);
    const sizes = (state: PageState) =>
      JSON.stringify(covers.map((spec) => state.frames[spec.frame]?.size));
    for (let attempt = 0; attempt < MAX_SHOTS; attempt += 1) {
      let bitmap: ImageBitmap | null = null;
      try {
        await this.call("hold()");
        const before = await this.confirm(document, ids);
        bitmap = await createImageBitmap(await this.shoot());
        const after = await this.confirm(document, ids);
        if (
          covers.length === 0 ||
          (before.covered &&
            after.covered &&
            isSameView(before.state, after.state) &&
            sizes(before.state) === drawn)
        ) {
          const taken = { bitmap, state: before.state };
          bitmap = null;
          return taken;
        }
      } finally {
        bitmap?.close();
        // A page that is gone took its watcher with it.
        await this.call("release()").catch(() => {});
      }
    }
    throw new Error("The covers could not be confirmed");
  }

  private async confirm(document: string, covers: ReadonlyArray<string>) {
    const answer = (await this.call(`confirm(${JSON.stringify(covers)})`)) as
      | { readonly covered: boolean; readonly state: unknown }
      | undefined;
    const state = answer?.state;
    if (
      !isState(state) ||
      this.disposed ||
      state.document !== document ||
      state.turn !== this.current.turn
    )
      throw new Error("The page went away");
    return { covered: answer!.covered, state };
  }

  /** Targets further away than one screen take several views, so the page scrolls to each and back. */
  async capture<T extends Target>(
    specs: ReadonlyArray<MarkSpec>,
    targets: ReadonlyArray<T>,
    marks: ReadonlyArray<T>,
    region: Region | null,
    cover: (still: Blob | null) => void,
  ): Promise<PageCapture<T>> {
    if (this.capturing) throw new Error("Already capturing");
    this.capturing = true;
    const { document } = this.current;
    // Only covers are filled among what a picture shows.
    const covers = specs.filter((spec): spec is Cover => "path" in spec && !!spec.fill);
    const shots: Array<{ bitmap: ImageBitmap; state: PageState }> = [];
    let moved = false;
    try {
      // All of them, in case the page never got an earlier one.
      this.sent = new Map();
      await this.send(specs);
      const { state: start } = await this.confirm(
        document,
        covers.map((spec) => spec.id),
      );
      // A cover from before its frame had a size is measured now.
      const drawn = JSON.stringify(
        covers.map((spec) => spec.frameSize ?? start.frames[spec.frame]?.size),
      );
      const { views, left } = viewsFor(targets, start);
      if (views.length === 0) shots.push(await this.photograph(document, covers, drawn));
      else cover(await this.shoot());
      for (const { frame, x, y } of views) {
        moved = true;
        await this.call(`reveal(${JSON.stringify(frame)}, ${x}, ${y})`);
        shots.push(await this.photograph(document, covers, drawn));
      }
      const isPictured = (target: T) => shots.some(({ state }) => isShown(target, state));
      return {
        ...compose(shots, specs, region),
        shown: new Set(marks.filter(isPictured)),
        left: left.filter((target) => !isPictured(target)),
      };
    } finally {
      for (const { bitmap } of shots) bitmap.close();
      if (moved) {
        await this.call("restore()").catch(() => {});
        cover(null);
      }
      this.capturing = false;
      this.show(this.latest);
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.guest.removeEventListener("dom-ready", this.reinstall);
    // A guest that is gone or navigating took its marks with it.
    try {
      void this.call("close()").catch(() => {});
    } catch {}
  }
}

/**
 * The page can put anything above its own marks, even a dialog in a closed shadow root, so each
 * solid cover is painted again where the confirmed frame put it, with what was drawn after it on
 * top. Inside a cover that replaces every pixel, so nothing there is painted twice.
 */
function compose(
  shots: ReadonlyArray<{ readonly bitmap: ImageBitmap; readonly state: PageState }>,
  specs: ReadonlyArray<MarkSpec>,
  region: Region | null,
): Pick<PageCapture<Target>, "canvas" | "region" | "note"> {
  const { width, height } = shots[0]!.bitmap;
  const { canvas, context, columns, cells } = pictureGrid(shots.map(({ bitmap }) => bitmap));
  let place: Rect | null = null;
  shots.forEach(({ bitmap, state }, index) => {
    const { x, y } = cells[index]!;
    const scale = width / state.width;
    context.drawImage(bitmap, x, y, width, height);
    // Clips to what the frame shows and moves to where its content starts, as the page does.
    const enter = (frame: string) => {
      const at = state.frames[frame];
      if (!at) throw new Error("A mark lost its frame");
      context.setTransform(scale, 0, 0, scale, x, y);
      context.beginPath();
      context.rect(
        at.left,
        at.top,
        Math.max(0, at.right - at.left),
        Math.max(0, at.bottom - at.top),
      );
      context.clip();
      context.translate(at.x, at.y);
    };
    specs.forEach((cover, from) => {
      if (!("path" in cover) || !cover.fill || cover.opacity !== 1) return;
      context.save();
      enter(cover.frame);
      context.clip(new Path2D(cover.path));
      for (const spec of specs.slice(from)) {
        context.save();
        enter(spec.frame);
        paintSpecs(context, [spec]);
        context.restore();
      }
      context.restore();
    });
    const frame = region && state.frames[region.frame];
    if (!region || !frame || place) return;
    const { x: originX, y: originY, left, top, right, bottom } = frame;
    const box = {
      left: Math.max(left, region.box.x + originX),
      top: Math.max(top, region.box.y + originY),
      right: Math.min(right, region.box.x + region.box.width + originX),
      bottom: Math.min(bottom, region.box.y + region.box.height + originY),
    };
    if (box.right <= box.left || box.bottom <= box.top) return;
    place = {
      x: x + box.left * scale,
      y: y + box.top * scale,
      width: (box.right - box.left) * scale,
      height: (box.bottom - box.top) * scale,
    };
  });
  const offsets = shots.map(({ state }) => Math.round(state.frames["page"]!.scrollY));
  const { width: viewWidth, height: viewHeight } = shots[0]!.state;
  const viewport = `${Math.round(viewWidth)}×${Math.round(viewHeight)} viewport`;
  return {
    canvas,
    region: place,
    note:
      shots.length === 1
        ? `${viewport}, page scrolled to ${offsets[0]}px`
        : `${shots.length} views of the page, ${columns} per row, ${viewport}, page scrolled to ${offsets.map((offset) => `${offset}px`).join(", ")}`,
  };
}
