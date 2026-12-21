/**
 * The lab registry: one entry per experiment, newest last.
 *
 * `description` carries the same two-token inline markup the blog uses,
 * `backticks` for code and [text](url) for links, rendered by `RichText`.
 *
 * There is no `image` field. The old registry pointed at screenshots of the
 * dark build, which are both wrong on a white page and wrong about what the
 * components now look like. The detail page renders the real component, so a
 * still of it was never earning its place.
 */
export interface LabMetadata {
  slug: string;
  title: string;
  /**
   * Two or three lines: what the thing is, then `key insight:` and the one
   * decision that made it work, then at most one more note. Not a write-up.
   * See CLAUDE.md, and note that the first line doubles as the page's meta
   * description and is clamped at 155 characters.
   */
  description: string[];
  /** ISO `YYYY-MM-DD`, formatted for display by `formatLabDate` */
  createdAt: string;
  /**
   * Whether the lab is out on sanyam.sh. False keeps it a draft: it renders
   * locally so it can be finished in advance, and the production deployment
   * leaves it out of everything, the index, its route, the sitemap, the
   * markdown and the cards. Flipping it to true and deploying is what
   * publishes it.
   *
   * Required, so a new entry cannot ship without saying which it is.
   */
  live: boolean;
  source?: string;
  reference?: string;
  /**
   * Render without the `Demo` frame, so the experiment gets the column's full
   * width. For a demo that draws its own container: the frame's hairline then
   * sits a padding-width outside the experiment's own edge, and two nested
   * boxes read as chrome around chrome.
   */
  bare?: boolean;
  /**
   * Keep the `Demo` frame but drop its padding, so the experiment fills the
   * frame edge to edge. For a demo whose whole surface is the interaction rather
   * than a component sitting on a surface: the padding then reads as dead space
   * inside the thing you are meant to be poking.
   *
   * Not `bare`. That removes the frame, and a demo whose surface is the
   * interaction still wants the hairline to say where that surface stops.
   */
  flush?: boolean;
  /**
   * Break the demo out of the prose column to the blog posts' wide figure,
   * `min(100vw - 2rem, 54rem)`, with its hint row under it. For a lab whose
   * whole surface is a space to work in, a board or a pane, which a 538px
   * column leaves cramped. A flush 8:5 stage then grows to 540px tall with it.
   */
  wide?: boolean;
  /**
   * One line naming the gesture the experiment answers to, shown beside the
   * source links rather than inside the demo.
   *
   * For an experiment whose affordance is not visible: `event-stacking` looks
   * like a calendar and says nothing about the arrow keys. It lives here rather
   * than in the component because it is copy about the demo and not part of it,
   * and because that row is where the page already puts everything else in that
   * category.
   *
   * Not a replacement for `document-pocket`'s handwritten note, which is inside
   * the drawing and is pointing at one part of it.
   */
  hint?: string;
}

/**
 * Drafts are hidden on sanyam.sh and nowhere else. Vercel sets `VERCEL_ENV` to
 * `production` for the production deployment only, so `next dev`, a local
 * build and a preview deploy all show drafts.
 *
 * `NEXT_PUBLIC_VERCEL_ENV` is the same value, which Vercel also sets for a
 * Next build and the bundler inlines into client code, where `VERCEL_ENV` is
 * not available. Reading both keeps the server and a client caller of
 * `getLabBySlug` agreeing.
 */
const HIDE_DRAFTS =
  process.env.VERCEL_ENV === "production" ||
  process.env.NEXT_PUBLIC_VERCEL_ENV === "production";

const ALL_LABS: LabMetadata[] = [
  {
    slug: "cursor-origin-button",
    title: "Cursor Origin Button",
    description: [
      "A button component that follows the cursor's position for its hover effect origin point. The expansion animation originates from wherever your cursor enters the button.",
      "grabbed mouse origin coords on the fly using `ref`, added a buffer to the origin instead of locking to the exact mouse-enter point, used a `::before` pseudo for the animated background scaling from cursor-origin using CSS variables, and set `transform-origin` dynamically to follow mouse position",
    ],
    createdAt: "2025-08-23",
    live: true,
    source: "https://x.com/sanyampunia/status/1959210575361142944",
  },
  {
    slug: "phrase-transition",
    title: "Phrase Transition",
    description: [
      "Built a phrase transition component using Framer Motion's `AnimatePresence` with staggered opacity/y transforms.",
      'key insight: `useEffect` with `setInterval` + `setTimeout` creates smooth state transitions without jank. the magic is in the exit/enter animations with `mode="wait"` - prevents layout shift while cycling through phrases.',
    ],
    createdAt: "2025-09-27",
    live: true,
    source: "https://x.com/sanyampunia/status/1971659845028733322",
  },
  {
    slug: "split-to-edit",
    title: "Split to Edit",
    description: [
      "my take on `split-to-edit` interaction. built using Next.js + Framer Motion.",
      'allow smooth transition wrapped within `LayoutGroup` + shared `layoutId` on the three segments i.e animates the position/size between "together" and "separated" layouts.',
      "use `contentEditable` instead of inputs to maintain pixel perfect UI, `settleBordersAfter()` delays switching inner corners from rounded to sharp, so borders don't snap immediately after saving.",
    ],
    createdAt: "2025-09-04",
    live: true,
    source: "https://x.com/sanyampunia/status/1963333460065391066",
  },
  {
    slug: "spring-image",
    title: "Spring Image",
    description: [
      "a draggable profile image with smooth spring physics using Framer Motion's `useMotionValue` and `useSpring` hooks.",
      "key insight: using `useMotionValue` for base position values, `useSpring` for smooth physics, and `dragConstraints` to limit drag area. the placeholder appears during drag/animation states to maintain layout stability.",
      "combines `drag`, `whileDrag`, `onDragStart/End` with spring physics for natural feel. the `setTimeout` ensures placeholder visibility matches spring animation duration.",
    ],
    createdAt: "2025-08-11",
    live: true,
    source: "https://x.com/sanyampunia/status/1954901980180254787",
  },
  {
    slug: "discount-code-input",
    title: "Discount Code Input",
    description: [
      "stripe-inspired button-to-input morph built with framer motion. implements a single state machine driving four distinct UI states: idle, editing, loading, and applied.",
      "key insight: measuring DOM nodes with `offsetWidth` in `useLayoutEffect` before paint, then animating between measured values. this prevents text scaling artifacts during width transitions.",
      "progressive width morphs using cubic-bezier easing `[0.2, 0, 0.38, 0.9]`. each state transition maintains pixel-perfect layout by pre-calculating target widths rather than relying on content reflow.",
    ],
    createdAt: "2025-10-10",
    live: true,
    source: "https://x.com/sanyampunia/status/1976531889226695106",
  },
  {
    slug: "file-tree-explorer",
    title: "File Tree Explorer",
    description: [
      "framer-motion powered tree view with animated expand/collapse interactions and subtle hover reactions.",
      "focuses on readability and polish: depth-aware indentation, animated chevrons, and smooth height transitions for nested folders.",
    ],
    createdAt: "2025-11-07",
    live: true,
    source: "https://x.com/sanyampunia/status/1987472200174346528",
  },
  {
    slug: "sonner-extended-toast",
    title: "Extended Sonner Toast",
    description: [
      "custom sonner toast layout with animated background fill, icon states, footer, and promise-aware durations.",
      "gradient glass panel, animated dot rows, and per-state color accents; includes promise demo with loading/success/error.",
      "extended sonner with shared vs unique toast ids, single-instance updates, bottom-right toaster, no icons, and promise-driven state transitions.",
    ],
    createdAt: "2025-12-07",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/sonner-extended-toast/index.tsx",
  },
  {
    slug: "number-counter",
    title: "Number Counter",
    description: [
      "animated number counter with directional slide transitions using Framer Motion's AnimatePresence.",
      "key insight: using `useRef` to track direction (1 for increment, -1 for decrement) and passing it as `custom` prop to control enter/exit animations. the `mode='popLayout'` prevents layout shift during transitions.",
      "variants handle y-axis movement based on direction - numbers slide up when incrementing and down when decrementing. `tabular-nums` ensures consistent width for smooth transitions.",
    ],
    createdAt: "2025-12-22",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/number-counter/index.tsx",
  },
  {
    slug: "multi-step-form",
    title: "Multi Step Form",
    description: [
      "a sequential multi-step form with a smooth height transition between steps (no layout jump).",
      'key insight: observe the active step content with `ResizeObserver`, store its `offsetHeight`, and animate a wrapper `motion.div` height with a spring. `AnimatePresence` (mode="wait") keeps enter/exit clean while the height animates to the next step.',
    ],
    createdAt: "2025-12-27",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/multi-step-form/index.tsx",
  },
  {
    slug: "morphing-icons",
    title: "Morphing Icons",
    description: [
      "minimal keyboard-like UI for smooth icon morphing using Framer Motion. preview icon at top with dot indicators showing sequence position, keyboard grid below with 21 icons arranged 6 per row.",
      "key insight: all icons use exactly 3 lines with standardized coordinates (center at 50,50). unused lines collapse to center point. Framer Motion's `motion.line` animates coordinate transitions with 150ms easeOut timing. opacity handles zero-length lines for smooth fade in/out during morphing.",
      "click icons to toggle selection (highlighted state), click preview to cycle through selected sequence. dot indicators show total count and current position. minimal select all/none controls. each icon button scales to 0.98 on tap for tactile feedback.",
    ],
    createdAt: "2026-01-15",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/morphing-icons/morphing-icon-demo.tsx",
    reference: "https://benji.org/morphing-icons-with-claude",
  },
  {
    slug: "animated-dashed-border",
    title: "Animated Dashed Border",
    description: [
      "an SVG-based animated dashed border that appears on hover. the dashes march around the border continuously using `stroke-dashoffset` animation.",
      "key insight: using an SVG `path` starting from the middle of the top edge instead of a corner hides the animation seam. `vectorEffect='non-scaling-stroke'` keeps stroke width consistent regardless of container size. `preserveAspectRatio='none'` stretches the path to fit any aspect ratio.",
      "the path is drawn clockwise from center-top, through all four rounded corners using arc commands (`A`). CSS keyframes animate `stroke-dashoffset` from 0 to -14 (dash + gap sum) creating the marching effect. `group-hover` triggers opacity fade-in for smooth appearance.",
    ],
    createdAt: "2026-02-21",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/animated-dashed-border/index.tsx",
  },
  {
    slug: "tab-overview",
    title: "Tab Overview",
    description: [
      "a terminal tab strip in three stages: a row of labels, a taller strip where each tab previews what it holds, and an overview grid where a tab is picked by its shape rather than its title.",
      "key insight: a tab is one element in all three stages, so a shared `layoutId` carries it between the strip and the grid rather than one node vanishing while another appears in place. tab order never changes, which is what makes that readable.",
      'everything runs on one spring so the card, the strip and the window resize together. `layout="position"` on the content plus `overflow-hidden` on the card is what stops the label riding the scale, and locking only the label is worse than locking neither.',
    ],
    createdAt: "2026-08-19",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/tab-overview/index.tsx",
    reference: "https://x.com/mitchellh/status/2087537750182666290",
    bare: true,
  },
  {
    slug: "tether-button",
    title: "Tether Button",
    description: [
      "a button with its own cursor. pressing anywhere on the stage shoots a web at the nearest edge of the button, and the button goes down when the web lands rather than when the mouse does.",
      "key insight: `cursor-none` has to go on the whole subtree, not just the stage. the UA stylesheet sets `cursor: default` on a `button`, and a real declaration beats an inherited value, so the system arrow comes back over the one thing you aim at.",
      "the anchor is fixed at impact, so holding the press and moving the hand pays the strand out against one point. re-deriving the nearest edge every frame slides the splat around the button, and a splat that slides is not stuck to anything.",
    ],
    createdAt: "2026-08-20",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/tether-button/index.tsx",
    reference: "https://x.com/ozzyxs1a/status/2086332798709715445",
    flush: true,
  },
  {
    slug: "document-pocket",
    title: "Document Pocket",
    description: [
      "a pocket of paper. hovering fans the cards out and tilts the front panel forward, hovering one singles it out, and clicking grows it to the middle of the stage.",
      "key insight: hover is answered by hit-testing the fan's neutral geometry, never the DOM. a card that moves because it was hovered moves out from under the pointer, the hover drops, the card falls back and the fan flickers. reading the boxes with nothing hovered means a hover cannot change the geometry that decides it.",
      "a card is staged by animating `width`, never `scale`: 113px to 322px would paint its 1px hairline at 3px. contents are `cqw` against the card, but `cqw` on the card itself resolves against the stage, which inflated every card past twice its size before it was found.",
    ],
    createdAt: "2026-08-20",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/document-pocket/index.tsx",
    reference: "https://x.com/raul_dronca/status/1992227756407685269",
    flush: true,
  },
  {
    slug: "event-stacking",
    title: "Event Stacking",
    description: [
      "a four-day calendar whose events drag between slots. drop a card on another and they join as a pile, and the pile compresses to fit the cell it is in.",
      "key insight: `dragSnapToOrigin`'s spring has to match the `layout` spring exactly. drag writes an offset from a box the drop has already moved, and `layout`'s own transform unwinds from the old cell, so the two compose to the pointer on the first frame and the target cell on the last. different springs send the card round a curve.",
      "`dragConstraints` is a plain object of numbers and never the grid's ref. ref constraints put a `ResizeObserver` on the draggable and rewrite `x`/`y` on every resize, which strands a card that changed height mid-drop a cell away from where it was dropped.",
    ],
    createdAt: "2026-08-23",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/event-stacking/index.tsx",
    reference: "https://x.com/artntek/status/2090533166696014035",
    hint: "Hold a stack to take it whole, or move one with the arrow keys.",
    bare: true,
    wide: true,
  },
  {
    slug: "stamp-collection",
    title: "Stamp Collection",
    description: [
      "three stamps on a dark table. hovering lifts one, clicking brings it to the front and pushes the others behind it, and the print inside a focused stamp slides under its own window.",
      "key insight: the hover lift felt laggy for four separate reasons and only the last one mattered. it is a tween and not a spring, because 14px on a spring is 1.5px a frame and spends most of its time on the last two, and sub-pixel creep reads as sluggish however short the total is.",
      "the paper is an SVG rather than a div with a CSS mask, so its `drop-shadow` follows the scallops instead of the bounding box. the holes sit centred on the edge line so half of each one bites in, which is the shape a torn perforation has.",
    ],
    createdAt: "2026-08-24",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/stamp-collection/index.tsx",
    reference: "https://x.com/AdityaSur11/status/2091805210280919082",
    hint: "Hover a stamp to lift it, click one to bring it forward.",
    flush: true,
  },
  {
    slug: "book-opening",
    title: "Book Opening",
    description: [
      "a book on a table, fourteen sheets deep. hovering fans every leaf off the spine and lays the front board out to the left.",
      "key insight: one inherited custom property drives all fourteen transforms. the stage carries `--book-open` and each sheet is `rotateY(calc(var(--book-open) * var(--sheet-angle)))`, so a frame is one `setProperty` and nothing in the component renders.",
      "the lerp is of the fore-edge and not of the angle. even angles are not even paper: a sheet's free end sits at `cos(angle)` of the way out, so half the fan was slivers and half was wide open pages. spacing the edges and taking the angle back out with `acos` shows the same strip of every sheet.",
    ],
    createdAt: "2026-08-27",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/book-opening/index.tsx",
    hint: "Hover the book, or pick cursor and move left across the stage.",
    flush: true,
  },
  {
    slug: "folder-stack",
    title: "Folder Stack",
    description: [
      "a drawer of card index folders, eight tabs deep. hovering pulls that one folder up out of the pile.",
      "key insight: the reveal is occlusion. every card is the same box in the same place and exactly one `translateY` moves, so the hovered card comes out from behind the card in front of it and there is nothing to fade, mount or measure.",
      "the lift is a whole number of rows, and three of them. at any other value the lifted card's paper edge lands part way through a tab behind it and slices it, which reads as a rendering fault rather than as one card in front of another.",
    ],
    createdAt: "2026-08-28",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/folder-stack/index.tsx",
    reference: "https://x.com/edo_lunardi/status/2085743043982897338",
    hint: "Hover a folder to open it, or tap one.",
    flush: true,
  },
  {
    slug: "window-shade",
    title: "Window Shade",
    description: [
      "a cabin window with a shade drawn down by hand, and a cabin that goes dark as it comes.",
      "key insight: one number carries the panel and the whole palette. every tone on the stage is `color-mix(in oklab, <light token>, <inverse token>, var(--shade))`, so the theme is a position rather than a state and half way down is a place a reader can stop.",
      "`oklab` and not the default `srgb`, which is already dark for most of its travel and lurches at the end. text cannot interpolate at all, since its tone has to cross the ground it sits on, so the ink steps over 0.04 of travel at the point where both sides are least unequal.",
    ],
    createdAt: "2026-08-29",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/window-shade/index.tsx",
    reference: "https://x.com/mjbarton_/status/2093354383379399012",
    hint: "Drag the shade down by its grip, or tap the window.",
    flush: true,
  },
  {
    slug: "rain-splatter",
    title: "Rain Splatter",
    description: [
      "a painting that makes itself. rain lands on a floor drawn in perspective, and every landing throws specks that bead or skid depending on how fast they arrive.",
      "key insight: two canvases, and that split is the whole design. one is cleared every frame and holds what is moving, the other is never cleared and holds what has landed. a mark costs one draw and then nothing, which is what lets the piece accumulate thousands on one clear.",
      "the fade is spent in whole steps, since a canvas holds 8 bits a channel and an erase under 1/255 rounds to nothing and silently stops fading. `destination-out` rather than a wash of the ground colour, so the layer stays transparent.",
    ],
    createdAt: "2026-08-29",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/rain-splatter/index.tsx",
    reference: "https://x.com/okazz_/status/2092923357931176017",
    hint: "Press the stage to aim a drop, or tab in and use the arrows.",
    flush: true,
    wide: true,
  },
  {
    slug: "sticker-peel",
    title: "Sticker Peel",
    description: [
      "five die-cut stickers loose on a board. press one and pull, and the paper folds back over itself so what is on top of the sticker is the back of the same sticker.",
      "key insight: the fold is a reflection. mirroring the sticker across a crease square to the pull carries the peeling edge exactly onto the hand, so one clip polygon serves both the face and the flap and there is no second clip to keep in step with the first.",
      "the peel runs from an edge picked once and then held. deriving it from the pull every frame is the obvious build and it makes the lifted corner hop from one side of the sticker to another every time the hand changes direction.",
    ],
    createdAt: "2026-09-02",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/sticker-peel/index.tsx",
    hint: "Press a sticker and pull to peel it off, then drop it anywhere.",
    flush: true,
  },
  {
    slug: "halftone-ripple",
    title: "Halftone Ripple",
    description: [
      "a pill toggle with a heart and a count. pressing it sends a ripple of dots out across the button from under the pointer, on a fixed grid.",
      "key insight: the ripple is a field sampled on a grid and no dot ever moves. every frame asks each grid point how far it is from the crest and the answer is the size of the dot there, which is what a halftone screen being run looks like. scaling a drawing of a ring reads as a texture sliding instead.",
      "a dot has six sizes rather than sliding, and its radius goes with the square root of the field, since the eye reads a halftone's ink area and area goes with the square of the radius. the ink is the state: a press that turns the button off sends the same ripple in `text-muted`.",
    ],
    createdAt: "2026-09-03",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/halftone-ripple/index.tsx",
  },
  {
    slug: "notch-drop",
    title: "Notch Drop",
    description: [
      "a notch hanging from the top edge of a page of cards. lift a card, hold it over the notch, and let go: a black drop leaves the card and merges into the notch.",
      "key insight: the notch is a liquid, which is two black shapes under one SVG filter. `feGaussianBlur` bleeds them into each other and an `feColorMatrix` alpha row of `22 -10` cuts the bleed back to an edge, so two shapes within a few pixels grow a neck.",
      "the label is not under the filter, since the threshold destroys any edge worth keeping, so the face is a second layer animated to the same box. the opening spring overshoots on purpose: a box resizing on an ease is a box resizing.",
    ],
    createdAt: "2026-09-04",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/notch-drop/index.tsx",
    hint: "Drag a card up to the notch, or focus one and press Enter.",
    flush: true,
  },
  {
    slug: "island-menu",
    title: "Island Menu",
    description: [
      "a pill of a nav bar that opens into a menu in two moves. tall first, a black slab rising off the bar, then wide, and only then does the menu arrive in it.",
      "key insight: the two moves overlap by 30% and their order flips with the direction. a menu that grew tall then wide has to shrink wide then short, or the shape it passes through on the way out is one it never had on the way in. butted end to end they read as two animations, and a spring runs both axes at once, which reads as a zoom.",
      "the width is measured against the stage, and the stage needs `min-w-0` to be measurable at all: as a flex item at `min-width: auto` its used width is its own child's, so the ruler was elastic and the thing it measured was stretching it.",
    ],
    createdAt: "2026-09-06",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/island-menu/index.tsx",
    reference: "https://annnimate.com/",
    hint: "Press Menu to open it, and Close or Escape to shut it.",
  },
  {
    slug: "custom-cursor",
    title: "Custom Cursor",
    description: [
      "a gallery of four cards under a cursor of its own. crossing into the stage swaps the arrow for a dot that chases the hand, and hovering a card grows the dot into a pill naming the lab.",
      "key insight: the dot and the pill are one element and nothing scales. a `clip-path` window decides how much of the pill shows, because `torph` sizes its box off `getBoundingClientRect`, which reports the transformed size, so a label changed while the pill was small got a box a fraction of its text's width.",
      "the one lab on `gsap`. one `quickTo` per axis keeps a single tween and retargets it on every move, and the hand is read once a frame at the front of the ticker, so a burst of events at 120Hz costs one layout read rather than one each.",
    ],
    createdAt: "2026-09-07",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/custom-cursor/index.tsx",
    flush: true,
    hint: "Hover the cards with a mouse. Touch gets the plain links.",
  },
  {
    slug: "radial-menu",
    title: "Radial Menu",
    description: [
      "a file on a stage. press it and pull, and a wheel of five formats opens around where it was. let go over one and the file converts.",
      "key insight: which wedge is under the hand is arithmetic and not a hit test. the file is what the pointer is over, so the wedges could never see it: `wedgeAt` maps the hand's angle onto five slices and returns null inside the dead zone, and the same maths serves a mouse, a finger and the arrow keys.",
      "the wedge under the hand previews its format on the file itself, drawn once and reused through `<use>` under an SVG filter. jpg blocks up, gif dithers to six levels, avif softens a touch and pdf sets it small on a white page, so the wheel demos what the names mean.",
    ],
    createdAt: "2026-09-08",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/radial-menu/index.tsx",
    flush: true,
    hint: "Drag the file out. On a keyboard, press it and use the arrows.",
  },
  {
    slug: "flip-clock",
    title: "Flip Clock",
    description: [
      "a flip clock in 24-hour time. when a number changes the top half falls forward through 180 degrees as a real flap and lands on the stop with a bounce.",
      "key insight: the flap's front is the old number's top and its back is the new number's bottom, pre-turned 180 degrees, so the card reads right on every frame of the fall and nothing fades or morphs.",
      "a half is a full glyph box clipped to half a card, so both halves of both numbers meet at the hinge to the pixel whatever the glyph is. the cards carry a hue because black hid every bit of the depth pass: a sheen and a shadow on near-black are the same near-black.",
    ],
    createdAt: "2026-09-08",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/flip-clock/index.tsx",
    flush: true,
    hint: "Press a card to set it forward by one.",
  },
  {
    slug: "wrapped-pattern",
    title: "Wrapped Pattern",
    description: [
      "a printed sheet that rolls into a column. flat it is a drawing, wrapped it turns under a drag, coasts when let go and idles on a slow turn.",
      "key insight: the roll is a bend, not seventy-two strips turning about their own centres, which tears the print into ragged verticals on the way. the sheet lies on a cylinder whose radius closes from infinite to `R`, so at every point the strips still lie edge to edge on one curved surface.",
      "two numbers drive everything and nothing renders. `--t` and `--rot` are written to the scene once a frame and every strip's transform, its shade and the shadow's width are `calc()` off them.",
    ],
    createdAt: "2026-09-09",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/wrapped-pattern/index.tsx",
    reference: "https://x.com/joshpuckett/status/2095686863634006120",
    flush: true,
    hint: "Press the mode to roll it, then drag the column to turn it.",
  },
  {
    slug: "book-shelf",
    title: "Book Shelf",
    description: [
      "a shelf of twelve books. press a spine and that book comes out of the row, turns to face you and lands in the middle of the stage with a scrim behind it.",
      "key insight: the thing arriving in the centre is the object that was on the shelf, turned. the spine is the box's front face and the cover its right face, so bringing the cover to the reader is one rotation and nothing is faded into anything. a modal grown out of a card is two elements and a crossfade.",
      "the scrim is a plane in the same 3D scene at `translateZ(100px)`, since a `preserve-3d` context paints by depth and ignores `z-index`. no `backdrop-filter` on it: chrome cuts the backdrop where the book sits and leaves two seams the height of the stage.",
    ],
    createdAt: "2026-09-11",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/book-shelf/index.tsx",
    flush: true,
    hint: "Press a spine to take the book out, Escape to put it back.",
  },
  {
    slug: "shelf-drop",
    title: "Shelf Drop",
    description: [
      "six prints standing on a picture ledge. press one and it is knocked off, tumbling as it goes. some fall in front of the ledge and some behind it, and which one you get is the experiment.",
      "key insight: front and back are the same fall with a different sign on one number. the scene is `preserve-3d`, which paints by depth and ignores stacking order, so a card travels to a depth in front of the ledge and grows, or to one behind it and shrinks and comes out under the fascia. no `z-index` is involved in either.",
      "gravity accelerates and a tumble does not, so the vertical travel eases in and the rotation, the drift and the depth all run linear. on one curve the spin appears to wind up as the card falls and the throw reads as a fling rather than a drop.",
    ],
    createdAt: "2026-09-12",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/shelf-drop/index.tsx",
    reference: "https://x.com/Jaytel/status/2098595800427487324",
    flush: true,
    hint: "Press a print to knock it off the ledge.",
  },
  {
    slug: "crack-button",
    title: "Crack Button",
    description: [
      "a Save button made of glass. every press cracks it from the point it was hit, the cracks accumulate, and the eleventh takes the face apart.",
      "key insight: a crack stops where it meets an older crack. a fracture cannot cross a free surface, so real broken glass is one connected web of T-junctions and never a pile of independent stars laid over each other. every walk is truncated at its first intersection with anything already open.",
      "the break is a partition of the face rather than a pile of shapes: each shard is the wedge between two walks out of the last impact, so an edge is one walk shared by the two shards either side and no gap can open between them. the clip goes inside the thing that moves, or the pill becomes a window the pieces slide out of and vanish at.",
    ],
    createdAt: "2026-09-13",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/crack-button/index.tsx",
    flush: true,
    hint: "Press the button until the glass gives.",
  },
  {
    slug: "stem-picker",
    title: "Stem Picker",
    description: [
      "a quantity stepper where the thing being counted is the thing you see. press the plus and a stem swings up into the fan, or grab the tie and pull to draw them in.",
      "key insight: the arrival and the resting place are the same geometry. every stem is pinned at the knot and differs from its neighbours by one number, the angle it leans at, so a stem arriving is that angle changing. arc an item into a straight row instead and the arc is decoration laid over the top.",
      "two springs, because two things happen on one press. `rotate` takes the quieter one and `scale` the livelier, and since only the arriving stem ever animates its scale, the bounce lands on that stem alone with no branch on which one is new.",
    ],
    createdAt: "2026-09-13",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/stem-picker/index.tsx",
    reference: "https://x.com/archivess_19/status/2099135335171264618",
    flush: true,
    hint: "Pull the bunch up by its tie to add stems, or use the controls.",
  },
  {
    slug: "pixel-reveal",
    title: "Pixel Reveal",
    description: [
      "one flat tile that splits into four, then sixteen, and keeps halving until the tiles stop being tiles and the picture arrives over the top.",
      "key insight: nothing fades in. every level is a box filter over the one below it, so the picture is complete from the first frame and the filter is what throws it away. a reveal built as an opacity ramp says nothing about why detail arrives in the order it does.",
      "there are no levels either, which is the change that mattered most. it is a quadtree: every tile splits on its own schedule and inherits it from its parent, so detail spreads out of the places it already reached and the canvas holds four or five tile sizes at once.",
    ],
    createdAt: "2026-09-15",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/pixel-reveal/index.tsx",
    reference: "https://x.com/SwamiMalode/status/2092578177092931724",
    flush: true,
    hint: "Pick a pattern, then press generate to resolve it.",
  },
  {
    slug: "ember-burst",
    title: "Ember Burst",
    description: [
      "a wick on a dark stage. tap it to strike, tap again to snuff it, hold it to blaze and drag it to draw.",
      "key insight: an ember's colour is its age. the ramp runs near-white through yellow and orange into a deep red the ground swallows, so a spark is gone before its alpha has finished and what the eye reads is the heat leaving rather than an opacity being taken away.",
      "dragging draws because the sparks leave carrying the wick's own velocity, at 62% of it, and nothing about the launch changes. the six things separating a spark from a particle are all knobs: run `spray`, `drag`, `lift`, `pops` and `trail` to their floors and what comes back is the wheel of equals the first build was.",
    ],
    createdAt: "2026-09-16",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/ember-burst/index.tsx",
    flush: true,
    hint: "Tap the wick to strike it, hold it to blaze, and drag it to draw.",
    wide: true,
  },
  {
    slug: "gooey-chips",
    title: "Gooey Chips",
    description: [
      "filter chips that merge into the tray they are dropped in. pick one and it flies out of the row, grows a neck and fuses into the slab, or carry one there by hand and hold it in the neck.",
      "key insight: the goo is a function of the gap and not of the clock. it reads the distance between the flying chip and the tray on every frame: zero far apart, widest about to touch, and zero again once they overlap, because two shapes that have merged have no neck left. one press and six at once behave the same, and the tear falls out for free.",
      "`sRGB` on the filter is load-bearing, since the default `linearRGB` lands the same alpha crush somewhere else and the neck comes out thin and grey. the blur has to be back at its floor before the filter comes off, or its removal is a frame of animation nobody wrote.",
    ],
    createdAt: "2026-09-17",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/gooey-chips/index.tsx",
    reference: "https://annnimate.com/animations/gooey-filter-chips",
    hint: "Pick a tag to filter 20 camera lenses, or drag one into the tray.",
  },
  {
    slug: "notice-stack",
    title: "Notice Stack",
    description: [
      "a pile of notices in a tray. point at it and the one behind rises into a thicker edge, move onto that edge and it rises again to read its title, and press to advance.",
      "key insight: nothing here crossfades content. every card owns its own copy for the whole session and what changes is which depth it is at, so a notice arriving at the front is not being filled in, it is being uncovered.",
      "the peek is one number because the cards scale about `50% 0`. scaling from the top never moves the edge the peek is measured from, where scaling about the centre drags it down by a height nothing here knows and every peek would carry a correction.",
    ],
    createdAt: "2026-09-18",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/notice-stack/index.tsx",
    reference: "https://rauno.me/notes/5",
    flush: true,
    hint: "Point at the pile, then at the edge that rises. Press it to advance.",
  },
  {
    slug: "tide-card",
    title: "Tide Card",
    description: [
      "press `Check the tide` and the button opens into a live tide: the station, the height now, and one cycle of water under a marker that creeps along it.",
      "key insight: the button is not replaced by the card, it is the card cropped to its title. one box, one ground, one label, and the whole morph is that box's `overflow-hidden` opening. the rows and the chart are laid out at full size the entire time the button is a pill, so nothing mounts and nothing can pop.",
      "the content arrives by coming into focus rather than by fading, since a blur is distance where an opacity is existence. three curves carry it: the box leaves at 2.25 times its own average speed, a row's slide is the sharpest ease-out in the piece, and a rack of focus is plain `ease`.",
    ],
    createdAt: "2026-09-19",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/tide-card/index.tsx",
    reference: "https://x.com/wherescz/status/2100473433897222224",
    flush: true,
    hint: "Press the pill. It opens into the tide and the water comes in.",
  },
  {
    slug: "cube-orbit",
    title: "Cube Orbit",
    description: [
      "repeat a sequence of turns and the cube comes back to solved. the dial is one ring per cycle of that sequence, and the cube is home when every ring is.",
      "key insight: a ring's rotation is the permutation rather than a picture of one. a cycle's stickers sit on their ring in the order the sequence sends them, so one notch puts every one of them exactly where the sequence would have, and the dial and the cube cannot drift apart.",
      "one number folds the net into the cube. `--fold` drives the five hinges, the angle it is seen from and the light on each face, and the faces hang off each other the way the paper does, so a hinge is one rotation about an edge two faces already share.",
    ],
    createdAt: "2026-09-20",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/cube-orbit/index.tsx",
    reference: "https://x.com/TheMathFlow/status/2101154346583154801",
    flush: true,
    hint: "Turn the dial. Press the cube to unfold it, then point at a ring.",
    wide: true,
  },
  {
    slug: "foil-card",
    title: "Foil Card",
    description: [
      "a profile card stamped with a dot-matrix hologram. point at it and it tips toward the pointer, weighted, while the foil under the print picks up colour.",
      "key insight: none of that colour is an ink. a dot-matrix hologram is a grid of microscopic diffraction gratings, one per dot, and what leaves a dot is whichever wavelength its own grating sends to the eye at the angle the card is held at. the whole equation is one dot product against the half vector, and straight under the light that part is zero, so the dot beneath the pointer is dark and the coloured orders ring it.",
      "a press stretches the foil, and a stretched grating has a wider pitch, so the wave leaving the finger is a redshift rather than a ring of brightness. the card is weighted too: it turns about the ink-weighted centroid of its own print, measured off the rendered card, so a finger on the empty end has much the longer lever.",
    ],
    createdAt: "2026-09-20",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/foil-card/foil.ts",
    reference: "https://jackandjill.ai",
    flush: true,
    hint: "Point at the card to move the light. Press to send a wave through it.",
  },
  {
    slug: "heart-flipbook",
    title: "Heart Flipbook",
    description: [
      "a like button and the strip it is played from. press the heart and a ring goes out, the confetti scatters and the heart lands in the middle of it.",
      "key insight: twitter's own heart is not an animation. it is a sprite sheet of 29 frames played with `steps(28)`, and it gets away with that because 29 frames over 800ms is one image every 28.6ms, which is under two display frames. the strip here is baked from the same painter that draws the live version, so swapping between them changes nothing you can see in the button.",
      "the ring is one stroked circle and never a disc with a smaller disc masked out of it. `r` grows while `lineWidth` shrinks, so the inner edge and the outer one travel at different rates from one shape, which is the seed dot, the disc, the hole punching through and the annulus thinning away in that order. the `run` knob is what breaks the flipbook, since the same 29 frames over 2.4s are 86ms apart.",
    ],
    createdAt: "2026-09-21",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/heart-flipbook/burst.ts",
    flush: true,
    hint: "Open the sheet, then press the heart and swap to live.",
  },
  {
    slug: "arc-menu",
    title: "Arc Menu",
    description: [
      "a launcher whose items ride an arc. press the plus and five marbles file out from under it, swing round a circle and settle.",
      "key insight: one scalar carries the whole strand, and that has a consequence nobody expects. whichever ball is last through the mouth spends its entire passage in whatever part of the curve the end of the move lands on, so an ease-out puts the crawl on the last one in. measured per frame: 408ms for the leader, the biggest ball, against 33 for each of the others, which is why the two directions cannot share a curve.",
      "the strand is a chain rather than a rail. each ball follows the one ahead through its own exponential instead of sitting a fixed arc behind the leader, so it pays out under a fast hand and gathers when the hand stops. a hover peeks a sliver of the leader past the button's rim, and a crank turns a degree of strand per degree of hand.",
    ],
    createdAt: "2026-09-23",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/arc-menu/track.ts",
    flush: true,
    hint: "Press the plus, or crank it round the arc. Pick a marble.",
  },
  {
    slug: "venetian-blind",
    title: "Venetian Blind",
    description: [
      "a venetian blind over a page, tilted by its two cords. pull the left cord and the slats turn open, pull the right one and they shut.",
      "key insight: the tilt runs down the blind instead of landing on every slat at once. each slat follows the one above it through its own exponential, the way a ladder tape carries the drum's turn down one rung at a time, so a hard tug reaches the foot a beat after the head and a slow pull shows no lag at all.",
      "the slats are taller than their pitch, so a shut blind overlaps itself and no light gets through until each slat is past 27 degrees. that dead band at the start of a pull is what a real blind does too.",
    ],
    createdAt: "2026-09-23",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/venetian-blind/index.tsx",
    reference: "https://x.com/samdape/status/2102774261912068585",
    bare: true,
    hint: "Pull the left cord to open the slats, the right to shut them.",
  },
  {
    slug: "gust-flag",
    title: "Gust Flag",
    description: [
      "a flag toggle. press it and the flag runs up the pole, a gust rolls along the cloth with a halftone fill riding behind it, and the tails throw three splashes.",
      "key insight: the cloth is described once in its own coordinates, along it from the pole and across it from the top edge, and every point drawn goes through one `warp`. so the outline, the solid fill, the halftone dots and the spots the splashes leave from all bend by the same rule and cannot disagree.",
      "a raised flag never stops fluttering, and the halftone stays after the fill as the light on the folds: where the wave tilts the cloth away, the screen punches through. move the pointer past it and the pointer is wind.",
    ],
    createdAt: "2026-09-25",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/gust-flag/flag.ts",
    reference: "https://x.com/kippe07/status/2103036199774585026",
    flush: true,
    hint: "Press the flag to raise it, and move past it to blow.",
  },
  {
    slug: "region-comment",
    title: "Region Comment",
    description: [
      "a poster under review. drag across it to mark a region and a composer comes up under the box. post it and the box keeps its colour and carries the comment as a pill.",
      "key insight: the composer answers the box, not the page. it lands under the box's left edge, flips above it when the stage runs out, and fades in travelling a few pixels away from the box, so it reads as coming out of the thing it is about. both it and the pill are fixed heights, so where they go is arithmetic rather than a measurement.",
      "a composer holding unsaved words does not close on a stray press: the press goes back to the field. press a pill to edit it, and a saved comment takes two presses to delete.",
    ],
    createdAt: "2026-09-26",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/region-comment/index.tsx",
    reference: "https://x.com/nonzeroexitcode/status/2103203539174436892",
    flush: true,
    hint: "Drag across the poster to mark it, then leave a comment.",
    wide: true,
  },
  {
    slug: "forecast-list",
    title: "Forecast List",
    description: [
      "a week of forecasts as five rows of type. point at a row and a card of that day's weather opens beside the list, and the word takes the weather too.",
      "key insight: the letters are measured, not guessed. the row's text is drawn onto a canvas in its own font and read back, which gives the top edge of the ink in every column, so snow settles on the letters and slumps, rain lands on them and runs down the stroke it hit, and leaving the row shakes it all off.",
      "the card beside the list is one card. it rides from row to row while its sky slides through it in the direction of travel behind a feathered edge, and its icon shrinks out and grows back in place.",
    ],
    createdAt: "2026-09-27",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/forecast-list/index.tsx",
    reference: "https://useplanes.com/components/shader-index",
    flush: true,
    hint: "Point at a day, then run down the list.",
  },
  {
    slug: "photo-stack",
    title: "Photo Stack",
    description: [
      "a pile of photos, each tilted a different way. drag the front one off either side and it tucks in at the back while the next comes forward. press any photo, or the edge of one leaking out from behind, and it opens as a carousel.",
      "key insight: every card is always mounted and only ever moved. the pile and the carousel are two sets of poses for the same five elements, so opening a photo is that card travelling and growing from where it lay, and closing puts the one you were looking at on top.",
      "a thrown card stays in front until it is clear of the pile, so the only part of it that goes behind the new front card is the part still over it.",
    ],
    createdAt: "2026-09-28",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/photo-stack/index.tsx",
    reference: "https://x.com/radiofun8/status/2103909911826702684",
    flush: true,
    hint: "Drag the top photo aside, or press one to open it.",
  },
  {
    slug: "invite-flap",
    title: "Invite Flap",
    description: [
      "an invite sealed under a flap. press the pill and it flips up over its own top edge like a page of a desk calendar, and what was under it is the code.",
      "key insight: the flap is one element with two faces, and it hinges on a line half a gap above the pill rather than on its edge. so half a turn lands it one gap clear of the code, its back is pre-turned by 180 degrees to read upright once it has gone over, and the code was mounted under it the whole time, so the reveal is occlusion and nothing fades in.",
      "one spring carries the flap whatever it is doing, so a press mid-flight turns it round from the speed it already has, and it overshoots its stop by about seven degrees, which is a page landing rather than a box rotating to an angle.",
    ],
    createdAt: "2026-09-29",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/invite-flap/index.tsx",
    reference: "https://x.com/nitishkmrk/status/2103061978680086905",
    flush: true,
    hint: "Press the invite to flip it open, and press the flap to close it.",
  },
  {
    slug: "point-cloud",
    title: "Point Cloud",
    description: [
      "a figure drawn in dots. a few thousand points take the shape of a sphere, turn slowly, lean toward the pointer and scatter away from it, and one button folds them into the next shape.",
      "key insight: every shape is a cloud of the same number of points sorted by height, so dot i always goes to point i of the next shape. that one sort carries the top of a sphere to the top of a helix instead of throwing every dot across the room, and a staggered start with a swirl through the middle of each flight makes it read as the cloud rearranging itself rather than two pictures crossfading.",
      "a frame is ten fills, not one per dot: the dots are bucketed by depth into ten opacity bands and each band is one path, so 3,500 of them cost about as much to paint as the floor grid under them.",
    ],
    createdAt: "2026-09-30",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/point-cloud/shapes.ts",
    flush: true,
    hint: "Move over the dots to scatter them. Press to reshape.",
    wide: true,
  },
  {
    slug: "fingerprint-ink",
    title: "Fingerprint Ink",
    description: [
      "a blank fingerprint, drawn as the faint impression of its ridges. press the print and ink spreads out from that point through the patch of ridges around it, or drag across it, and once all seven patches are full a light reads the print and it verifies.",
      "key insight: every ridge is sampled once along its own outline, and each sample belongs to the nearest of seven hand-placed seeds. a press floods one seed's samples, each arriving by its distance from the press and growing a disc clipped to its own ridge, so the ink stains a patch of several ridges outward from the point of contact and a ridge crossing two patches is half inked until the second is pressed.",
      "the light that reads the print is also what turns it green: everything above the band has been read, so the colour change rides under the brightest part of it.",
    ],
    createdAt: "2026-10-01",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/fingerprint-ink/ink.ts",
    flush: true,
    hint: "Press the print to ink a patch of it, or drag across it.",
  },
  {
    slug: "weather-morph",
    title: "Weather Morph",
    description: [
      "five flat weather icons, cloudy, a clear night, sunny, light rain and snow. press the icon and it morphs into the next one, outline into outline, with a slight dip in scale through the middle of the change.",
      "key insight: every icon is one body and its small parts, every outline is resampled to the same 256 points, and every morph is the same three moves. the body morphs into the next body, the old small parts wind home into it, and the new ones come out of it, so the sun pulls its rays in, becomes the cloud, and the rain drips out.",
      "the shape runs on a strong ease-out so it answers the press on the first frame, the small parts stagger round the icon, and a press mid-morph starts from the shapes as they are that frame, so it turns round without jumping back.",
    ],
    createdAt: "2026-10-02",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/weather-morph/morph.ts",
    reference: "https://x.com/raul_dronca/status/2094013190673670458",
    flush: true,
    hint: "Press the icon to morph it into the next one.",
  },
  {
    slug: "bento-focus",
    title: "Bento Focus",
    description: [
      "five gradient tiles on a bento grid with one large focus slot. press a small tile and it grows into the slot, or carry it there by hand while the grid makes room, and the focus tile dragged onto a small slot swaps with the tile there.",
      "key insight: every tile is a window onto a picture laid out at the focus slot's size, so a tile that grows shows more of its picture rather than the same picture bigger, and the target's rim, the ball's flight and the holds only appear in the focus slot. its box is four motion values on one spring, so a drag and a press write the same values and a release carries the hand's speed.",
      "hover is tested against the resting slots, so a hovered tile can grow into the gap without moving the edge that decides it. the arrow keys walk the grid by position.",
    ],
    createdAt: "2026-10-03",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/bento-focus/index.tsx",
    reference: "https://annnimate.com/animations/bento-focus",
    flush: true,
    hint: "Press a tile, or drag it into the focus slot.",
  },
  {
    slug: "sketch-book",
    title: "Sketch Book",
    description: [
      "a book drawn in thin pen strokes, seen from straight above, so all there is of it is a cover. hover it and the camera swings down to an isometric view and it turns out to be a cuboid, and press it and the cover opens and the first page writes itself.",
      "key insight: the book is four boxes and the camera is two angles under an orthographic projection, so the cover and the cuboid are one drawing at two poses. every line is a filled ribbon whose width is the pen's pressure, landing heavy and lifting thin, and every wobble is a share of its own line's length, so a side turning edge on takes its scribble with it.",
      "the drawing inks itself in the order a sketch is built when it first comes into view, and redraws its wobble about twelve times a second while the book moves.",
    ],
    createdAt: "2026-10-04",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/sketch-book/book.ts",
    flush: true,
    hint: "Hover the book to turn it, then press to open it.",
  },
  {
    slug: "ambient-card",
    title: "Ambient Card",
    description: [
      "a picture that casts its shadow in its own colours. each side of the shadow is the colour most of that side of the picture is, so a picture that runs from cobalt to emerald throws blue off one corner and green off the other.",
      "key insight: the edge is cut into thirty segments and each one takes a majority vote over a band of the picture just inside it, 64 coarse bins and the mean of the fullest, because the average of a band holding two colours is a third colour that is on neither. each colour is then pulled darker and more saturated, since a shadow on white has to be darker than the page to show at all.",
      "the picture is a canvas sampled live, so dragging it round turns the shadow's colours with it, and a new picture's colours travel round the edge from the dot that was pressed.",
    ],
    createdAt: "2026-10-04",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/ambient-card/glow.ts",
    flush: true,
    hint: "Drag the picture to turn it, or pick another below.",
  },
  {
    slug: "highlight-wave",
    title: "Highlight Wave",
    description: [
      "a page of notes you can mark up. select a run of text and a palette comes up over it, and picking a colour sends a wave along the selection: each character swells, glows in that colour and settles into it while the bar fills in behind.",
      "key insight: the bars are drawn from the mark's own line fragments in a layer under the text rather than as a background on it, so each line rounds its own ends and the bar can sweep in a line at a time behind the characters. every character holds its old colour until the wave reaches it, so recolouring a mark runs the same wave from one colour to the next.",
      "kerning is off on the notes, so a run split into characters for the wave sets at exactly the width it had as plain text and nothing reflows when it is marked.",
    ],
    createdAt: "2026-10-06",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/highlight-wave/wave.ts",
    reference: "https://x.com/heydamir/status/2106779932659470606",
    flush: true,
    hint: "Select some text, then pick a colour.",
  },
  {
    slug: "abacus",
    title: "Abacus",
    description: [
      "an abacus drawn in single strokes: where the pointer sits along the rod splits the ten beads, the ones to its left packed against the left post and counted, the rest against the right.",
      "key insight: one pointer position always gives one arrangement, since the split is read against the rod, which never moves, and never against a bead. the beads cannot pass each other, so the bead at the front of each moving group leaves first.",
      "built on the `hairline` engine by [lucas markes](https://hairline.lucasmarkes.com/).",
    ],
    createdAt: "2026-10-07",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/abacus/figure.ts",
    reference: "https://hairline.lucasmarkes.com/",
    flush: true,
    hint: "Move along the rod to count the beads.",
  },
  {
    slug: "scratch-card",
    title: "Scratch Card",
    description: [
      "a scratch card: nine symbols under a silver coating, and three of a kind wins a code. the card leans toward the pointer, lies flat under a press, and sheds shavings that blow off it when the prize comes up.",
      "key insight: the brush is the edge of a tilted coin, an ellipse with two nicks in it, so it clears a wider band across than along and leaves streaks a second pass takes. the scratch is one looping noise whose level, pitch and pan follow the coin's speed, place and the coating under it.",
      "a pen's pressure and a finger's contact patch scale the coin's edge, and a phone ticks under a finger on foil.",
    ],
    createdAt: "2026-10-08",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/scratch-card/foil.ts",
    flush: true,
    hint: "Scratch the silver. Three of a kind wins. Sound on.",
  },
  {
    slug: "scribble-type",
    title: "Scribble Type",
    description: [
      "a note written out by hand, a stroke at a time, and a pen that goes back over it: once the hand finishes a marked run, the pen circles, underlines, strikes or highlights it before the hand writes on.",
      "key insight: the hand is a single-line font, so every letter is the path a nib takes and the ink is drawn rather than revealed. the pen slows into turns, the ink is heavier where the nib lands and lighter where it lifts, and every stroke goes down wet blue and dries to blue-black.",
      "the hand is [EMS Neato](https://gitlab.com/oskay/svg-fonts), a single-stroke Bad Script under the OFL, and with the sound on the nib scratches as it writes.",
    ],
    createdAt: "2026-10-09",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/scribble-type/layout.ts",
    flush: true,
    hint: "Turn the sound on, then watch the pen.",
  },
  {
    slug: "smooth-caret",
    title: "Smooth Caret",
    description: [
      "a text field whose caret glides to where it is going instead of jumping: click, type or use the arrow keys and it travels there, stretching into a short streak on a long move.",
      "key insight: a textarea has no `Range` into its own text, so the caret is measured off a hidden mirror of the field, laid out with the same width, padding, font and wrapping, with the text after the caret in a span whose first line box is the caret. the native caret is painted transparent and a drawn one follows.",
      "the head and the tail of the caret are two springs, so a long move leaves a streak behind it, and a move to a new line travels as one piece rather than smearing across two.",
    ],
    createdAt: "2026-10-10",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/smooth-caret/caret.ts",
    flush: true,
    hint: "Click into the note, then type or use the arrow keys.",
  },
  {
    slug: "voice-orb",
    title: "Voice Orb",
    description: [
      "a voice assistant's orb, drawn by one fragment shader: hold it to talk and it listens, let go and it thinks, then it answers. a tap pokes it, and a tap while it answers cuts it off.",
      "key insight: the inside is a sphere of domain-warped noise, sampled at `(q, sqrt(1 - |q|^2))` for each point `q` on the disc, so the flow bunches toward the rim the way a texture on a ball does. the rim wobbles by how loud the orb is, and every phase is a palette rather than a branch in the shader.",
      "the reply is a list of syllables grouped into words and sentences, and the orb swells with each one, so it reads as talking rather than pulsing. moving while you hold is talking louder.",
    ],
    createdAt: "2026-10-11",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/voice-orb/shader.ts",
    flush: true,
    hint: "Hold to talk, move to speak up, let go for a reply.",
  },
  {
    slug: "scrub-number",
    title: "Scrub Number",
    description: [
      "two words and the four numbers that set them, each one scrubbable: press its icon or the number and drag, and let go mid-drag to throw it.",
      "key insight: the scrub integrates each pointer event at the speed in force for it, rather than mapping total distance to a value, so shift, alt or a hand drifting down changes what comes next and never what came before. the throw runs through the same integrator, so a coasting value still catches on bold, on solid, and on inter's own tracking for its size.",
      "x-ray reads out the hand, the gain, the raw value and a detent's hold as you drag. select both words and a scrub moves each by the same amount. typing takes sums, `size/40` included.",
    ],
    createdAt: "2026-10-12",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/scrub-number/scrub.ts",
    flush: true,
    hint: "Drag an icon or number. Shift ×10, Alt ×0.1, drag down to slow.",
  },
  {
    slug: "dot-island",
    title: "Dot Island",
    description: [
      "a screen recorder in a dynamic island, drawn on a dot-matrix panel: press it for a menu, record, stop, then save, restart or delete. every word, icon and digit is lit cells on one grid.",
      "key insight: a change of state is the lit dots travelling to their places in the next one, paired left to right by rank so no two cross, and ticking as they land. the grid belongs to the stage, so the pill is a window that grows on a spring and a dot at rest is always on a cell.",
      "hover a row and its icon plays as a flipbook. dots shared by name travel to each other, so the record icon becomes the red dot and the bin carries into the pill.",
    ],
    createdAt: "2026-10-13",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/dot-island/dots.ts",
    flush: true,
    hint: "Press the island, then record or take a screenshot.",
  },
  {
    slug: "home-hub",
    title: "Home Hub",
    description: [
      "five home hubs on the front of a round table, a screen on a dome each, facing out. one hub in profile turns to face you as the view closes in, then the others fan out from behind it. drag or press a hub to turn the table.",
      "key insight: the dome is a solid of revolution, so it is drawn flat and turned back to face the camera, and only the screen is a real 3d slab. the billboard stands on the dome's axis, so a screen behind it is hidden where the real dome would hide it.",
      "every hub is placed by two numbers, its seat round the table and how far the hubs have spread. past the last seat a hub walks round the back of the table, so the arc wraps with no jump.",
    ],
    createdAt: "2026-10-13",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/home-hub/pose.ts",
    flush: true,
    hint: "Drag the table, or press a hub to bring it to the front.",
    wide: true,
  },
  {
    slug: "text-reveal",
    title: "Text Reveal",
    description: [
      "eight ways to reveal the same three lines, from one fade to a cloud of dots that settles into the type. step through them with the chevrons under the copy, and press the name to replay it.",
      "key insight: every pattern is a pure function of one clock, so a pattern is the same at any instant however it got there, and the noise in `decode` is a hash of the frame rather than a random roll.",
      "`wipe` is the reference: a rectangle squeezes off each line and the line slides in 60% into its move. `weight` holds every glyph at its resting width, so a swell past black spills over its neighbours instead of shoving the line.",
    ],
    createdAt: "2026-10-14",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/text-reveal/patterns.ts",
    flush: true,
    hint: "Step through the patterns. Press the name to replay one.",
  },
  {
    slug: "loupe",
    title: "Loupe",
    description: [
      "a magnifying glass over a printed harbour map. drag it to read the print, press the map to bring it there, and raise or lower it to change how much it shows.",
      "key insight: the glass is held at a height, never set to a magnification. a lens at `u` of its focal length shows the print `1 / (1 - u)` times its size, and the bright spot it focuses on the paper is its radius times `1 - u`, so the view grows as the spot tightens.",
      "the map is drawn once at up to seven times the stage's size and read through mipmaps. its border is a line of microprint that only the glass at full height resolves.",
    ],
    createdAt: "2026-10-15",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/loupe/optics.ts",
    bare: true,
    hint: "Drag the glass over the map. Pinch or use the corner to raise it.",
    wide: true,
  },
  {
    slug: "drop-zone",
    title: "Drop Zone",
    description: [
      "an upload card that tells every state with its picture: the flap falls open for a drag, refused files shake it, accepted ones fall in and rise out as they upload, and a check draws when they are gone.",
      "key insight: the card's own edge is the progress bar. it marches when a file enters the window, closes into a solid line over the card, traces round it as the upload goes, and turns green or red when it ends.",
      "nothing on it changes size. a drag is judged by its types before it lands, and whether the pointer is over the card is a test against its box on every `dragover`, never `dragenter`, which flickers.",
    ],
    createdAt: "2026-10-16",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/drop-zone/folder.tsx",
    flush: true,
    hint: "Drop files on the card, or try the samples.",
  },
  {
    slug: "hold-confirm",
    title: "Hold Confirm",
    description: [
      "a delete button you hold. the ink spreads from your finger and the button swells, then the bin's lid flies off, spins and lands back on it.",
      "key insight: the fill is one number that holding adds to at a constant rate and letting go drains on an exponential. it measures time honestly, and a press during the drain catches it where it is.",
      "the ink is a red copy of the button clipped to a pill that grows from the press, so the label turns white exactly at its edge.",
    ],
    createdAt: "2026-10-17",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/hold-confirm/hold.ts",
    flush: true,
    hint: "Press and hold the button. Let go early to cancel.",
  },
  {
    slug: "swipe-row",
    title: "Swipe Row",
    description: [
      "an inbox you swipe the way mail does. a short swipe opens the actions, a long one does them, and a trackpad swipe drives the same row.",
      "key insight: the row goes where its momentum would carry it, not where the finger let go. the release velocity is projected the way a scroll view decays, so a short flick opens a row and a slow drag back closes it.",
      "the far action arms past half the row and lets go under 44%, so a hand resting on the line does not flicker it. everything that moves reads one offset, so the face and the actions under it cannot disagree.",
    ],
    createdAt: "2026-10-18",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/swipe-row/swipe.ts",
    flush: true,
    hint: "Swipe a row left or right. Swipe far to act.",
  },
  {
    slug: "pull-refresh",
    title: "Pull Refresh",
    description: [
      "pull to refresh the way ios does it, on a watchlist that scrolls freely. the spinner draws itself tick by tick as you pull, and new prices land in a wave.",
      "key insight: the refresh starts the moment the pull crosses the line, while the hand is still down, with a detent you hear and feel. letting go only decides where the list rests.",
      "the list scrolls natively, and only the part of a gesture past its top becomes a pull. tap a pill to switch what every pill shows, and press a sparkline to scrub it.",
    ],
    createdAt: "2026-10-19",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/pull-refresh/pull.ts",
    flush: true,
    hint: "Pull from the top. Tap a pill, or press a chart to scrub.",
  },
  {
    slug: "reading-depth",
    title: "Reading Depth",
    description: [
      "a page of a story with depth. each line arrives faint, sharpens in the reading band, then shrinks, blurs and fades as it scrolls out at the top.",
      "key insight: the depth is per line, not per paragraph, so the text is split into the lines the browser actually draws. each line is then a css animation on a view timeline, which runs on the compositor.",
      "one curve feeds both paths: it is written out as keyframes, and the same stops are sampled on scroll where scroll timelines are not supported. the rail in the margin takes you to any paragraph.",
    ],
    createdAt: "2026-10-20",
    live: true,
    reference: "https://x.com/zzzzshawn/status/2111001941677617197",
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/reading-depth/depth.ts",
    flush: true,
    hint: "Scroll the page. Tap a tick in the margin to jump.",
  },
  {
    slug: "wheel-picker",
    title: "Wheel Picker",
    description: [
      "the ios time picker: three drums of numbers you flick, that coast, and land on a row with a click. the hour passing 11 and 12 turns am and pm over, the way a clock does.",
      "key insight: a release coasts on uiscrollview's own time constant to the nearest row, with the decay picked so it leaves at the hand's own speed. the drag hands over to the coast with no seam, and the coast still ends exactly on a row.",
      "each row is a chord of the drum, so the rows meet with no gap. a tap goes to the row drawn under it, and digits type a value.",
    ],
    createdAt: "2026-10-21",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/wheel-picker/wheel.ts",
    flush: true,
    hint: "Flick a wheel, or tap a row. Digits type a value.",
  },
  {
    slug: "volume-slider",
    title: "Volume Slider",
    description: [
      "the control center volume slider. drag it and the fill follows the hand, pull past either end and the slab stretches and springs back.",
      "key insight: every sixteenth is heard at the level it lands on, so the slider lets you hear what it sets. letting go plays the mac pop at the new level, and an end is a soft knock.",
      "the stretch is the uiscrollview rubber band, and the end the slab hits gets a doodle. a release settles the fill on the nearest sixteenth.",
    ],
    createdAt: "2026-10-22",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/volume-slider/volume.ts",
    flush: true,
    hint: "Drag the slider, and pull past either end. Sound on.",
  },
  {
    slug: "zoom-dial",
    title: "Zoom Dial",
    description: [
      "the iphone camera's zoom control. tap a lens to zoom there, or hold and drag and the pill opens into a curved ruler you scrub, which folds back a moment after you let go.",
      "key insight: the ruler is longer than the zoom range by a short flat at each lens, so the zoom holds at the stop while the hand keeps moving. that is the catch, and leaving it is continuous.",
      "the dial is one float in octaves, so zoom is even along the ruler. the photograph is zoomed by its svg's viewbox and the frame is held inside its edges, so the zoom closes in on the sofa.",
    ],
    createdAt: "2026-10-23",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/zoom-dial/dial.ts",
    flush: true,
    hint: "Tap a lens, or hold and drag the pill. Pinch works too.",
  },
  {
    slug: "zipper-pouch",
    title: "Zipper Pouch",
    description: [
      "a pouch with a zipper across its front. drag the pull tab and the teeth part behind the slider, the pouch opens, and what is inside rises through the gap.",
      "key insight: the whole pouch is one number, where the slider sits. every tooth, both tapes, the hole and how far each item may rise are read off it, so an item only comes out where the zipper is open.",
      "once it is open, take hold of what is inside and pull: it gives on a rubber band and springs back when you let go. every tooth the slider crosses is one short click, and a tap on the tab zips it the whole way.",
    ],
    createdAt: "2026-10-24",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/zipper-pouch/zipper.ts",
    flush: true,
    hint: "Drag the tab to unzip, then pull at what is inside.",
  },
  {
    slug: "tear-calendar",
    title: "Tear-off Calendar",
    description: [
      "a tear-off calendar on a nail, a page a day. pull a page and it tears along its perforation from the corner you pull toward, then hangs from your fingers and flutters off when you let go.",
      "key insight: how fast the hand was moving as the tear passed each hole decides how cleanly that hole tore. a slow pull pops the holes one by one, and a yank outruns them, so the tear wanders and leaves a bite of the page stuck under the header.",
      "the page turns about the tear's front only as far as the untorn part lets it, so the tear runs as far as the turn needs. each page prints its date, its week and that night's moon.",
    ],
    createdAt: "2026-10-25",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/tear-calendar/tear.ts",
    flush: true,
    hint: "Pull a page down to tear it off. Yank it for a ragged tear.",
  },
  {
    slug: "overengineered-button",
    title: "Overengineered Button",
    description: [
      "a publish button that lands green or red, with the result's colour flowing out from the middle of the pill. a failure counts down and retries itself twice before the retry is yours.",
      "key insight: the colour is one radial gradient that fades out over most of its radius and is several times the pill's size, so the part over the pill at any moment spans most of it and the change reads as a flow with no front.",
      "flip the corner to make the next request fail.",
    ],
    createdAt: "2026-10-26",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/overengineered-button/index.tsx",
    flush: true,
    hint: "Press publish. Flip the corner to make it fail.",
  },
  {
    slug: "plucked-strings",
    title: "Plucked Strings",
    description: [
      "six strings in open g. drag across them to pluck, and each one bends round your finger, slips off it and rings, with the sound built from the same 24 modes the drawing is.",
      "key insight: a plucked string starts as a triangle, and its harmonics are that triangle's sine series. a node at the pluck point removes every harmonic that has one there, so a pluck at the middle has no even harmonics and one near the bridge keeps them all. the bars show it.",
      "tuned just rather than equal, so the strings ring each other through the bridge. a touch on a ringing string damps it.",
    ],
    createdAt: "2026-10-27",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/plucked-strings/strings.ts",
    flush: true,
    hint: "Drag across the strings. Where you pluck sets the tone.",
  },
  {
    slug: "bubble-wrap",
    title: "Bubble Wrap",
    description: [
      "a sheet of bubble wrap on a shipping box. press a bubble and it tightens and bulges round your finger, then pops, drawn by one webgl shader with the box bent through every dome.",
      "key insight: a pop is not a timer. the finger takes volume from a sealed dome, the air answers by boyle's law, the film stretches to hold it, and the bubble bursts when the pressure passes what its film can take. so a slow press pops late and a drag at depth pops a row.",
      "one bubble in sixteen has a pinhole and hisses flat instead.",
    ],
    createdAt: "2026-10-28",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/bubble-wrap/sheet.ts",
    reference: "https://x.com/archivess_19/status/2114003008011079780",
    flush: true,
    hint: "Press and hold a bubble to pop it. Drag to pop a row.",
    wide: true,
  },
  {
    slug: "sheet-detents",
    title: "Sheet Detents",
    description: [
      "an ios bottom sheet over a map, with three detents. drag it, flick it past a detent, or scroll its list, and the map behind pushes back as the sheet reaches the top.",
      "key insight: one gesture owns either the sheet or the list and hands over without a seam. drag up and the sheet rises to full, then the same drag scrolls the list. scroll the list back to its top and the same drag pulls the sheet down.",
      "a release goes to the detent nearest where the throw would come to rest. the sheet's position is one value, and the map, the scrim, the corners and the favourites are all read off it.",
    ],
    createdAt: "2026-10-29",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/sheet-detents/sheet.ts",
    flush: true,
    hint: "Drag or flick the sheet, then keep dragging to scroll its list.",
  },
  {
    slug: "haptic-menu",
    title: "Haptic Menu",
    description: [
      "the ios long-press context menu on an album of photos. hold one and it shrinks under the finger, then lifts out over a blurred album while a menu unfolds beside it.",
      "key insight: the press and the menu are one gesture. keep the finger down after the lift and slide onto an action, and letting go chooses it. let go anywhere else and the menu stays open to tap.",
      "one value runs over the half-second hold and drives both the shrink and the start of the blur, so the album is already going soft when the photo lifts.",
    ],
    createdAt: "2026-10-30",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/haptic-menu/index.tsx",
    flush: true,
    hint: "Press and hold a photo, then slide onto an action.",
  },
  {
    slug: "browser-toolbar",
    title: "Browser Toolbar",
    description: [
      "the toolbar of a browser, after dia's. a press flattens each icon, and the back arrow lets go of a copy of itself. reload tilts back on a hover, turns on a click and flips into a stop.",
      "key insight: a press redraws the icon's path rather than scaling it, so a 20px glyph flattens with no resampling and every stroke stays crisp.",
    ],
    createdAt: "2026-10-31",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/browser-toolbar/index.tsx",
    flush: true,
    hint: "Hover reload, then press it. Press back quickly a few times.",
  },
  {
    slug: "tab-strip",
    title: "Tab Strip",
    description: [
      "a browser's tab strip. close a few tabs in a row and the next close button slides under the pointer each time, so the hand never moves.",
      "key insight: the tabs hold their width while a pointer is closing them, and only grow to fill the strip once it leaves, the way chrome does it.",
    ],
    createdAt: "2026-11-02",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/tab-strip/index.tsx",
    flush: true,
    hint: "Drag a tab, or close a few in a row without moving.",
  },
  {
    slug: "omnibox",
    title: "Omnibox",
    description: [
      "a browser's address bar over this site's pages, posts and labs. type and the rest of the best match appears selected after the caret, with suggestions and your history under the bar.",
      "key insight: the completion is a selection, not drawn text. typing its next letter replaces the selection with that letter, so the completion is eaten one letter at a time, and backspace removes only the completion.",
    ],
    createdAt: "2026-11-03",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/omnibox/index.tsx",
    flush: true,
    hint: "Click the address, type lab/t, then press Tab or an arrow.",
  },
  {
    slug: "find-bar",
    title: "Find Bar",
    description: [
      "a browser's find in page over a short page of prose. type and every match lights up, enter steps through them, and the scrollbar marks where each one is.",
      "key insight: the matches are painted with the css custom highlight api, so no text is wrapped in a span. a match can cross an element, and the current one is the only drawn box, gliding from match to match.",
      "matching ignores case and accents, so `cafe` finds café and `zoe` finds zoë. a match in the shut notebook at the foot opens it, the way a browser opens a `<details>`.",
    ],
    createdAt: "2026-11-04",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/find-bar/index.tsx",
    flush: true,
    hint: "Type a word and press Enter to step. ⌘E finds a selection.",
  },
  {
    slug: "reader-mode",
    title: "Reader Mode",
    description: [
      "a browser's reader mode over a cluttered news page. press the reader button and the nav, the sidebar and the adverts leave while the article settles into one clean column.",
      "key insight: the line you were reading does not move. the toggle finds the paragraph on the reading line and how far down it the line falls, makes the change, and scrolls so that same point is back on the line. text size, width and theme keep it too.",
    ],
    createdAt: "2026-11-05",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/reader-mode/index.tsx",
    flush: true,
    hint: "Scroll down a little, then press the reader button.",
    wide: true,
  },
  {
    slug: "swipe-back",
    title: "Swipe Back",
    description: [
      "a browser's swipe to go back, three ways: safari slides the page, chrome holds it still behind an arrow, and android shrinks it into a card. hold back for the whole history, and follow a different link to fork it.",
      "key insight: one number is the position in history, and each gesture is a different reading of it. the release only has to send that number to a whole page.",
    ],
    createdAt: "2026-11-06",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/swipe-back/index.tsx",
    flush: true,
    hint: "Swipe sideways, or hold Back for your history.",
  },
  {
    slug: "condensation",
    title: "Condensation",
    description: [
      "a fogged window over a snowy street at night: drag across the glass to wipe the condensation off, and it fogs back over at the rate the humidity sets.",
      "key insight: the fog is a texture the gpu keeps between frames, red for fog and green for the wet film a wipe leaves. a stroke is a list of segments stamped into it, so the glass remembers every wipe and the composite only has to read it.",
      "the street is one photograph, blurred once at load for the fogged side, and every bead and running drop is a lens sampled from the sharp copy.",
    ],
    createdAt: "2026-11-08",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/condensation/shader.ts",
    flush: true,
    wide: true,
    hint: "Drag to wipe. Shift for a palm, Space to breathe.",
  },
  {
    slug: "morphing-toolbar",
    title: "Morphing Toolbar",
    description: [
      "a drawing toolbar that becomes each tool's options: pick the pen and the bar morphs into its colours and width, and its glyph flies over to become back.",
      "key insight: every view is mounted the whole time and only the top of a stack shows. a change of view springs the bar to the new view's width, slides the two views a few pixels, and flies whatever they share across as a clone.",
      "escape steps back, v, p, s, t and e pick a tool, and shift squares a shape or snaps a line.",
    ],
    createdAt: "2026-11-09",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/morphing-toolbar/toolbar.tsx",
    flush: true,
    wide: true,
    hint: "Pick a tool and draw. Esc steps back.",
  },
  {
    slug: "specimen-stack",
    title: "Specimen Stack",
    description: [
      "a fan of mineral specimen cards: drag, scroll sideways or use the arrows to browse, and press the card in front to lift it out and turn it over to its data sheet.",
      "key insight: every card's pose is a function of one position, the index under the centre, so a drag, a throw, a key and a press all move one number and the fan follows it on a spring.",
      "the card in front leans toward the pointer with a glare that follows it, and the card is drawn once at a fixed size and scaled, so its back never reflows.",
    ],
    createdAt: "2026-11-10",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/specimen-stack/index.tsx",
    flush: true,
    wide: true,
    hint: "Drag or use the arrows. Press the front card to inspect.",
  },
  {
    slug: "live-activities",
    title: "Live Activities",
    description: [
      "a phone's dynamic island running live activities: a timer, a song, a call, a charger and the silent switch, each as its own shape on springs.",
      "key insight: the island is two black shapes under one gooey svg filter, so a second running activity pinches off the first into a bubble rather than appearing beside it.",
      "press the island to expand it, the bubble to swap the two, and escape to close. the number keys start each activity.",
    ],
    createdAt: "2026-11-11",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/live-activities/index.tsx",
    flush: true,
    wide: true,
    hint: "Start an activity, then press the island.",
  },
  {
    slug: "notification-stack",
    title: "Notification Stack",
    description: [
      "a group of phone notifications that behaves the way ios's does: a stack with two cards peeking, a tap to open it, and a swipe left to clear a card.",
      "key insight: every card's pose is a function of its index, whether the group is open and how far it has been pulled, so a tap, a swipe and a clear all change one input and a spring per property carries the rest.",
      "a card fades as it is pulled, and clearing the group sinks every card back from the bottom up and waits for the last before the list closes.",
    ],
    createdAt: "2026-11-13",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/notification-stack/index.tsx",
    flush: true,
    hint: "Tap the stack to open it. Swipe a card left to clear it.",
  },
  {
    slug: "squash-sphere",
    title: "Squash Sphere",
    description: [
      "a ball of dots you spin by dragging or scrolling sideways, which flattens at the poles the faster it turns and springs back round as it slows.",
      "key insight: the squash reads how far the ball actually turned each frame rather than which input turned it, so a drag, a throw, a swipe and a key all squash it the same way, on a spring that overshoots a little on the way back.",
      "after the post ring on the cruitical landing page, moved onto a sphere, where a spinning body really does widen at its equator.",
    ],
    createdAt: "2026-11-14",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/squash-sphere/index.tsx",
    flush: true,
    hint: "Drag the ball or scroll sideways. Spin it fast.",
  },
  {
    slug: "scrub-chart",
    title: "Scrub Chart",
    description: [
      "a month of balances as a line you scrub: a crosshair that snaps to each day, a big number that morphs to its value, a dithered fill under the line that stops at the crosshair, and five colour themes.",
      "key insight: the crosshair's place is one number eased toward the snapped day, and the clip, the dot and the date chip all read it, so the fill and the dot glide between days while the number morphs once per day crossed.",
      "the fill is an emerald ordered bayer dither, and moving the crosshair stirs it a little: the dots thicken round the crosshair by how fast it moves and settle when it stops.",
    ],
    createdAt: "2026-11-15",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/scrub-chart/index.tsx",
    flush: true,
    wide: true,
    hint: "Point at the chart, or press and drag. The arrows step a day.",
  },
  {
    slug: "history-scrub",
    title: "History Scrub",
    description: [
      "a two-finger swipe back, after dia: swipe and the arrow takes you back a page, hold at the threshold and it opens your history to scrub through.",
      "key insight: a web page gets no lift event, so the armed arrow tells a swipe from a hold by the trackpad's momentum tail. the highlight never moves, the panel does, and a row passes only after a 44px push.",
    ],
    createdAt: "2026-11-16",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/history-scrub/index.tsx",
    bare: true,
    hint: "Two-finger swipe or drag sideways, then slide up or down.",
  },
  {
    slug: "card-pack",
    title: "Card Pack",
    description: [
      "a sealed pack of five cards. drag across the top to tear the strip off, the cards rise out and fan face down, and a tap turns one over.",
      "key insight: the strip is a webgl mesh peeled round a cylinder standing on the tear's front, so it bends off the seam, shows its silver underside as it turns, and is lit from the pointer.",
      "the tear only runs one way, throws foil flecks at each tooth, and a let-go past most of the way finishes on a gsap timeline. one card in each pack is holo.",
    ],
    createdAt: "2026-11-18",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/card-pack/index.tsx",
    flush: true,
    wide: true,
    hint: "Drag across the top to tear it open. Tap a card to flip it.",
  },
  {
    slug: "scroll-disintegrate",
    title: "Scroll Disintegrate",
    description: [
      "a headline that breaks into grains as it scrolls out at the top, and comes back together as it scrolls in from the bottom.",
      "key insight: the text is drawn once to an atlas and every inked 2px cell becomes a webgl point that samples its own cell through `gl_PointCoord`, so at rest the grains tile the atlas exactly and are the text, with no crisp copy to swap out.",
      "each grain leaves after a delay that runs along its line, so a line goes from its first letter to its last. the canvas draws an eased copy of the native scroll, so a wheel notch is a glide.",
    ],
    createdAt: "2026-11-20",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/scroll-disintegrate/index.tsx",
    flush: true,
    wide: true,
    hint: "Scroll the passage down, then back up.",
  },
  {
    slug: "dither-input",
    title: "Dither Input",
    description: [
      "a text field whose glow is a dithered gradient. the light gathers at the caret and follows it as you type, each keystroke sends a small pulse out, and enter sends a large one.",
      "key insight: the bayer threshold is read from each cell's place on the screen, never from the light, so the glow slides through a still grid of pixels instead of the pattern crawling with it.",
      "each pixel dithers between the two nearest stops of a five-stop ramp that runs warm to cool across the field, so every soft edge is flat colours stepping and never a blend.",
    ],
    createdAt: "2026-11-21",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/dither-input/glow.ts",
    flush: true,
    wide: true,
    hint: "Click the field and type. Press Enter to send a pulse.",
  },
  {
    slug: "paint-mixer",
    title: "Paint Mixer",
    description: [
      "a colour picker that works like a paint well. drop pigments in, stir with the pointer, and the mixture under the ring at the centre is the colour picked.",
      "key insight: paint mixes by kubelka-munk, so each channel is mixed as absorption over scattering and turned back into reflectance. blue and yellow make green, where averaging rgb makes grey.",
      "the well is a real fluid simulation on the gpu, and each texel carries the mixture's `k/s` times its weight, so advection does the mixing and streaks marble before they blend.",
    ],
    createdAt: "2026-11-23",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/paint-mixer/fluid.ts",
    flush: true,
    wide: true,
    hint: "Tap or drag a pigment into the well, then stir it.",
  },
  {
    slug: "dither-morph",
    title: "Dither Morph",
    description: [
      "a fixed set of dithered pixels that rests as a rounded square and takes on any shape you pick. the pixels leave one after another and stream into the new shape.",
      "key insight: every shape is lit, dithered and ranked onto one grid, and each takes the same number of top cells, so a morph moves the same pixels and never adds or drops one.",
      "pixels and cells are paired in clockwise order and set off in that order, so the stream starts at the top and runs round. the pointer pushes pixels aside.",
    ],
    createdAt: "2026-11-24",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/dither-morph/shapes.ts",
    flush: true,
    wide: true,
    hint: "Pick a shape. Move the pointer through the pixels.",
  },
  {
    slug: "ink-hop",
    title: "Ink Hop",
    description: [
      "a row of outline icons where one holds the fill. pick another and the filled shape lifts out, morphs into the new icon on an arc and lands in its outline.",
      "key insight: both shapes are sampled into the same number of points at equal arc length and paired at the least total travel, so the morph is a straight lerp that does not twist.",
    ],
    createdAt: "2026-11-27",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/ink-hop/index.tsx",
    hint: "Pick an icon. Pick another while the drop is in the air.",
  },
  {
    slug: "print-check",
    title: "Print Check",
    description: [
      "the print on a purchase sheet. touch it and the ridges are read red, shrink to dots and leave the ring round them, a gap runs round the ring while it processes, and a check draws in as it turns blue. touch it again and it all runs back.",
      "key insight: every beat is timed off a frame-by-frame study of a recording of the real sheet, and the sequence is one function of the time since the touch, so each ridge, the ring's gap and the check are dash patterns set from that one number.",
    ],
    createdAt: "2026-11-29",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/print-check/index.tsx",
    hint: "Touch the print. Touch it again to start over.",
  },
  {
    slug: "knit-envelope",
    title: "Knit Envelope",
    description: [
      "a knitted envelope with a gift card inside. click it and the felt seal peels off, the flap turns over to show its lining, the card slides out to the front and two patches press onto it.",
      "key insight: every surface is knitted stitch by stitch into a canvas once, at load, from a chart, so the motion is one gsap timeline over transforms that never repaints, and a click part way reverses it from where it is.",
      "the stitches are two shaded legs with twisting plies, the rib hem is purl bumps between them, and the words are satin stitch laid over a mask of the script.",
    ],
    createdAt: "2026-12-08",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/knit-envelope/textiles.ts",
    flush: true,
    wide: true,
    hint: "Click the envelope, or pick a state below. Either way can be caught.",
  },
  {
    slug: "string-button",
    title: "String Button",
    description: [
      "a button drawn as one thin string. grab its edge and pull and it stretches out to the hand, let go and it snaps back and wobbles, press the middle and it gives, then pops.",
      "key insight: the outline is a closed loop of 144 points under tension, the discrete laplacian pulling each toward its neighbours, on a weak spring to the pill, so one pulled point draws a tent and a release sends a wave round the loop.",
      "the string thins as it stretches, pulled too far it slips off the hand, and the label is stuck to the face by mean value coordinates, so it bends with the edge.",
    ],
    createdAt: "2026-12-11",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/string-button/rope.ts",
    flush: true,
    hint: "Grab the button's edge and pull. Pull too far and it slips.",
  },
  {
    slug: "stick-figure",
    title: "Stick Figure",
    description: [
      "a stick figure drawn in pen that watches the pointer. it turns its head and reaches a hand or a foot toward it, and grabbed by any part, the rest of it hangs and swings.",
      "key insight: one number is the share of the standing pose. a damped spring pulls each joint to that pose and gravity takes the rest, so letting go is that number falling to 0 and getting up is it climbing back.",
      "the pose is rebuilt every frame with two-bone `ik` for the elbows and knees, and the pen redraws seven times a second, so the lines wobble like an animated sketch.",
    ],
    createdAt: "2026-12-14",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/stick-figure/ragdoll.ts",
    flush: true,
    hint: "Point near it, then grab any part and drop it.",
  },
  {
    slug: "pr-status",
    title: "PR Status",
    description: [
      "a pull request's status pill on a dark stage that walks the lifecycle on each click: draft, open, closed, reopened and merged, each in its own dithered glow.",
      "key insight: the glow is never blended. a click sends the new hue out from the pointer in uneven patches, from seeded noise, and the glow takes it cell by cell behind a bayer-dithered front.",
      "the glyph is one drawing in every state, so its parts move rather than swap, and the label morphs letter by letter.",
    ],
    createdAt: "2026-12-15",
    live: true,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/pr-status/glyph.ts",
    flush: true,
    hint: "Click the pill to move the pull request to its next state.",
  },
  {
    slug: "thread-toc",
    title: "Thread Contents",
    description: [
      "a table of contents drawn as one thread running down the stage, bowed out into a single crest beside the current section.",
      "key insight: the thread is a damped string chasing a goal shape, and picking a section moves a crest through that shape with a trough behind it, so the lift travels like a wave and overshoots on its own.",
      "a long jump sags mid-trip, and the dot at the crest can be dragged along the thread to any section.",
    ],
    createdAt: "2026-12-21",
    live: false,
    source:
      "https://github.com/SanyamPunia/www/blob/main/components/labs/thread-toc/thread.ts",
    flush: true,
    hint: "Click a section, or drag the dot up and down the thread.",
  },
];

/**
 * Every lab the site may show. The gate is applied here, once, rather than at
 * each caller: the index, the routes and their static params, the sitemap, the
 * markdown variants, the cards and `MoreLabs` all read this list, so a draft
 * is gone from all of them in a production build and none of them has to
 * remember to filter. A draft's route then 404s, since `getLabBySlug` reads
 * the same list.
 */
export const labsRegistry: LabMetadata[] = ALL_LABS.filter(
  (lab) => lab.live || !HIDE_DRAFTS,
);

export function getLabBySlug(slug: string): LabMetadata | undefined {
  return labsRegistry.find((lab) => lab.slug === slug);
}

/**
 * A lab's `description[0]` doubles as its meta description, but it is written as
 * body prose, so three of them run past 160 characters and get cut mid-word in a
 * search result. This clamps at a boundary instead: the last sentence that fits,
 * or failing that the last whole word.
 *
 * Metadata only. The page still renders the full paragraph, so nothing is lost
 * from what a reader sees, and no entry needs a second hand-written copy of its
 * own opening line to drift from.
 */
export function metaDescription(text: string, limit = 155): string {
  if (text.length <= limit) return text;

  const head = text.slice(0, limit);

  // prefer a sentence end, but only if it is not so early that the description
  // becomes a fragment of the real one
  const sentence = head.lastIndexOf(". ");
  if (sentence > limit * 0.6) return head.slice(0, sentence + 1);

  return `${head.slice(0, head.lastIndexOf(" "))}...`;
}

/** "2025-08-23" to "Aug 23, 2025". The stylesheet lowercases it on screen. */
/**
 * The view transition name shared by a lab's card on the index and its demo
 * frame on its own page. One function, so the two ends cannot drift apart and
 * break the pair without an error.
 */
export function labMorphName(slug: string): string {
  return `lab-${slug}`;
}

export function formatLabDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Slugs whose component has been ported. The rest are still in the registry,
 * so they keep their entry and their date, but their page 404s until the
 * component lands rather than rendering an empty frame.
 *
 * `components/lab/experiment.tsx` types its map against this, so adding a slug
 * here without adding the component is a compile error, not a runtime blank.
 */
export const IMPLEMENTED_LABS = [
  "cursor-origin-button",
  "phrase-transition",
  "split-to-edit",
  "spring-image",
  "discount-code-input",
  "file-tree-explorer",
  "sonner-extended-toast",
  "number-counter",
  "multi-step-form",
  "morphing-icons",
  "animated-dashed-border",
  "tab-overview",
  "tether-button",
  "document-pocket",
  "event-stacking",
  "stamp-collection",
  "book-opening",
  "folder-stack",
  "window-shade",
  "rain-splatter",
  "sticker-peel",
  "halftone-ripple",
  "notch-drop",
  "island-menu",
  "custom-cursor",
  "radial-menu",
  "flip-clock",
  "wrapped-pattern",
  "book-shelf",
  "shelf-drop",
  "crack-button",
  "stem-picker",
  "pixel-reveal",
  "ember-burst",
  "gooey-chips",
  "notice-stack",
  "tide-card",
  "cube-orbit",
  "foil-card",
  "heart-flipbook",
  "arc-menu",
  "venetian-blind",
  "gust-flag",
  "region-comment",
  "forecast-list",
  "photo-stack",
  "invite-flap",
  "point-cloud",
  "fingerprint-ink",
  "weather-morph",
  "bento-focus",
  "sketch-book",
  "ambient-card",
  "highlight-wave",
  "abacus",
  "scratch-card",
  "scribble-type",
  "smooth-caret",
  "voice-orb",
  "scrub-number",
  "dot-island",
  "home-hub",
  "text-reveal",
  "loupe",
  "drop-zone",
  "hold-confirm",
  "swipe-row",
  "pull-refresh",
  "reading-depth",
  "wheel-picker",
  "volume-slider",
  "zoom-dial",
  "zipper-pouch",
  "tear-calendar",
  "overengineered-button",
  "plucked-strings",
  "bubble-wrap",
  "sheet-detents",
  "haptic-menu",
  "browser-toolbar",
  "tab-strip",
  "omnibox",
  "find-bar",
  "reader-mode",
  "swipe-back",
  "condensation",
  "morphing-toolbar",
  "live-activities",
  "specimen-stack",
  "notification-stack",
  "squash-sphere",
  "scrub-chart",
  "history-scrub",
  "card-pack",
  "scroll-disintegrate",
  "dither-input",
  "paint-mixer",
  "dither-morph",
  "ink-hop",
  "print-check",
  "knit-envelope",
  "string-button",
  "stick-figure",
  "pr-status",
  "thread-toc",
] as const;

export type ImplementedLab = (typeof IMPLEMENTED_LABS)[number];

export function isImplemented(slug: string): slug is ImplementedLab {
  return (IMPLEMENTED_LABS as readonly string[]).includes(slug);
}
