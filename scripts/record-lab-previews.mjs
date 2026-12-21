/**
 * Records the preview clip each lab index card plays, one per experiment.
 *
 * The index needs a moving picture of each interaction, and every experiment
 * answers to a gesture rather than sitting still, so there is nothing to
 * screenshot. This drives the real page in a real browser, performs that
 * gesture, and crops the recording to the demo's own box.
 *
 * A lab whose component changes is re-recorded with `pnpm previews <slug>`.
 * Nothing else reproduces these files, and a lab with no clip in
 * `public/assets/labs` simply has no preview, so a missing one is a quiet
 * degradation rather than a build error.
 *
 *   pnpm previews              every implemented lab
 *   pnpm previews book-opening one lab
 *
 * It drives the dev server already listening on `BASE`, so start `pnpm dev`
 * first. Two Next servers cannot share one `.next`. It also needs
 * `agent-browser` on the path, `npm i -g agent-browser`, which does the
 * capture, and `ffmpeg` and `cwebp`, which cut and encode.
 */
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { chromium } from "playwright-core";

const run = promisify(execFile);

const BASE = process.env.PREVIEW_BASE ?? "http://localhost:3100";
const OUT = "public/assets/labs";

/**
 * The capture is agent-browser's, not Playwright's. Playwright's own recorder
 * hands over about 25 frames a second whatever the page does. agent-browser's
 * `record` runs Chrome's screencast into ffmpeg at the rate it is asked for
 * and holds a frame only when Chrome produced none, and Chrome produces one
 * per compositor frame: measured on the custom cursor lab, 298 distinct frames
 * in 5.0s at `--fps 60`. Playwright still drives the gesture, connected over
 * the daemon's own CDP socket, so nothing in the gesture table changed. It
 * drives the installed Chrome, so it downloads nothing.
 */
const CHROME =
  process.env.AGENT_BROWSER_EXECUTABLE_PATH ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const FPS = 60;
const ab = async (...args) => (await run("agent-browser", args)).stdout.trim();

/**
 * 8:5, about twice the grid card's own 324x202 so it stays sharp on a 2x
 * display. The card's `aspect-8/5` lives in `lab-grid.tsx` and this is the
 * same ratio: a clip that does not match it is cropped by the card.
 */
const CARD = { w: 640, h: 400 };
const ASPECT = CARD.w / CARD.h;

/**
 * The viewport is a wide desktop, so the page renders at its `lg` layout and the
 * column is the same 537px a reader sees.
 *
 * The recording is one video pixel per CSS pixel, and asking for more does not
 * work: Chrome's screencast returns frames at the viewport's CSS size whatever
 * the device scale factor, measured 1280x1000 with the page at a factor of 2,
 * and Playwright's recorder before it only ever scaled a page down. So the
 * crop is upscaled to the card at encode time. The card is about 324px wide,
 * so a 537px crop is already 1.66x what it paints.
 */
const VIEWPORT = { width: 1280, height: 800 };

/**
 * A small subject is recorded pinch-zoomed, so its crop has real pixels rather
 * than enlarged ones.
 *
 * The screencast hands over one frame pixel per CSS pixel and nothing raises
 * that: measured, a page at device scale 2 and a screencast asked for 2560 wide
 * both return 1280. So a lab whose crop is a 130px box round a counter came out
 * enlarged five times and visibly soft.
 *
 * `zoom` on a lab's entry pinches the page in by that factor round the crop's
 * centre, the way a trackpad does. A pinch magnifies what is painted and
 * changes nothing the page can measure: layout, `getBoundingClientRect` and
 * `innerWidth` read as they do unzoomed, so a lab that measures itself, `torph`
 * or a Motion `layout` animation, is drawn exactly as it is on the site.
 *
 * CSS `zoom` on `<html>` was the first build, and it broke every lab that
 * measures: `getBoundingClientRect` returns zoomed pixels and a style written
 * back from it is zoomed again, so `halftone-ripple`'s count was laid out three
 * times too wide and its digits flew apart. Do not go back to it.
 *
 * Under a pinch, Playwright's element boxes and mouse events are both in the
 * zoomed view's own CSS pixels, so gestures written against `box` and against
 * locators run unchanged. A crop measured off `getBoundingClientRect` is in the
 * page's pixels and is shifted by the view's offset. The pinch resets on
 * navigation, so a lab with no `zoom` is recorded as it always was.
 *
 * **3 is the most there is.** Chrome holds a desktop page's scale at 3 whether
 * it is pinched to 4 or set to 4 through `Emulation.setPageScaleFactor`.
 */

/** Long enough for the page's own reveal stagger to finish before a gesture. */
const SETTLE = 2200;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * A gesture per lab, in coordinates relative to the demo's own box, plus the
 * part of that box the clip is cropped to.
 *
 * `focus` is a rect inside the demo, not a window on the page: cropping past
 * the demo's edge pulls in the heading and the description, which is page
 * chrome and not the experiment. A rect that is not 8:5 is padded to the card's
 * aspect in white, so what the card shows is the demo frame floating on the
 * page's own ground.
 *
 * The numbers come from `scripts/probe` runs against each page, so a component
 * that moves its own controls needs its entry re-measured.
 */
const LABS = {
  "cursor-origin-button": {
    zoom: 3,
    focus: [199, 79, 139, 87],
    // the hover origin is the point the pointer entered at, so the button is
    // entered twice from opposite sides
    async run({ m }) {
      await m.move(180, 175);
      await wait(300);
      await m.move(232, 122, 12);
      await wait(700);
      await m.click(232, 122);
      await wait(600);
      await m.move(420, 190, 10);
      await wait(500);
      await m.move(305, 118, 12);
      await wait(900);
      await m.move(430, 60, 10);
      await wait(600);
    },
  },

  "phrase-transition": {
    zoom: 2,
    focus: [128, 15, 280, 175],
    // it cycles on its own, so the clip is a dwell
    async run() {
      await wait(5200);
    },
  },

  "split-to-edit": {
    // at 3 its spread is wider than the zoomed view, so it is clamped and cut
    zoom: 2,
    // the three segments spread wider than the pill they came from, so the crop
    // is measured while they are apart
    async run({ page, m }) {
      const pencil = () =>
        page.locator("[data-lab-demo] svg[aria-label]").first();
      await wait(500);
      await m.at(pencil());
      await wait(400);
      await m.press(pencil());
      await wait(2200);
      // `ink` reads the segments' text and icons, not the pills behind them,
      // so both end pills were cut off at the edges. A margin of a fifth of
      // the spread either side takes them in.
      const [x, y, w, h] = await m.ink();
      await m.press(pencil());
      await wait(1800);
      return [x - w * 0.2, y, w * 1.4, h];
    },
  },

  "spring-image": {
    focus: [0, 0, 538, 205],
    // The constraints pin it to the origin, so a hard drag is all elastic and
    // the release is the spring.
    //
    // A drag that crosses the copy beside the photo selects it, and the site
    // paints a selection in `#34d399` with a caret at each end, so a clip about
    // a spring ends up being a clip about the selection colour. Suppressing
    // `selectstart` for the recording is the narrowest fix: the gesture is
    // unchanged and so is everything the demo itself does.
    async run({ page, m }) {
      await page.evaluate(() => {
        document
          .querySelector("[data-lab-demo]")
          .addEventListener("selectstart", (event) => event.preventDefault());
      });
      await m.move(60, 69, 8);
      await wait(500);
      await m.down();
      await m.move(150, 30, 20);
      await wait(300);
      await m.move(60, 40, 14);
      await wait(200);
      await m.up();
      await wait(1200);
      await m.down();
      await m.move(30, 120, 18);
      await wait(300);
      await m.up();
      await wait(1400);
    },
  },

  "discount-code-input": {
    zoom: 3,
    focus: [149, 68, 240, 150],
    async run({ page, m }) {
      await wait(500);
      await m.click(269, 121);
      await wait(600);
      await page.keyboard.type("SANYAM10", { delay: 110 });
      await wait(400);
      await page.keyboard.press("Enter");
      await wait(3000);
    },
  },

  "file-tree-explorer": {
    // the tree grows a row per folder opened, so the crop is measured at its
    // tallest rather than written down
    async run({ pick, m }) {
      await m.move(269, 190, 8);
      await wait(400);
      await m.press(pick("app"));
      await wait(1100);
      await m.press(pick("lib"));
      await wait(1500);
      const rect = await m.ink();
      await m.press(pick("Collapse all"));
      await wait(1300);
      return rect;
    },
  },

  // the toasts are the subject and they stack at the viewport's own corner, so
  // this is the one clip cropped to the page rather than to the demo
  "sonner-extended-toast": {
    zoom: 2,
    // the toasts stack at the viewport's corner, so the pinch is anchored there
    zoomAt: "corner",
    async run({ page, pick, m }) {
      await wait(300);
      await m.press(pick("With footer").first());
      await wait(1100);
      await m.press(pick("No footer").first());
      await wait(1100);
      await m.press(pick("With footer").last());
      await wait(2200);
      // The toaster is mounted in the root layout, so the toasts stack at the
      // viewport's own corner rather than inside the demo. They are the subject
      // here, so this is the one clip cropped to where they landed.
      // Anchored on the stack's bottom right corner and already 8:5, since a
      // rect corrected to that aspect afterwards grows leftward into the
      // column and catches a slice of the post's own date line.
      const rect = await page.evaluate((aspect) => {
        const boxes = [...document.querySelectorAll("[data-sonner-toast]")].map(
          (toast) => toast.getBoundingClientRect(),
        );
        const pad = 14;
        const right = Math.max(...boxes.map((b) => b.right)) + pad;
        const bottom = Math.max(...boxes.map((b) => b.bottom)) + pad;
        const w = right - Math.min(...boxes.map((b) => b.x)) + pad;
        return [right - w, bottom - w / aspect, w, w / aspect];
      }, ASPECT);
      await wait(500);
      return rect;
    },
  },

  "number-counter": {
    zoom: 3,
    focus: [204, 84, 130, 81],
    async run({ pick, m }) {
      await m.move(269, 160, 8);
      await wait(400);
      for (let i = 0; i < 4; i += 1) {
        await m.press(pick("Increment"));
        await wait(620);
      }
      for (let i = 0; i < 2; i += 1) {
        await m.press(pick("Decrement"));
        await wait(680);
      }
      await wait(600);
    },
  },

  "multi-step-form": {
    zoom: 2,
    // the card is a step taller on step two, so the crop is measured there
    async run({ page, pick, m }) {
      await wait(400);
      await m.click(269, 168);
      await page.keyboard.type("Sanyam Punia", { delay: 70 });
      await wait(300);
      await m.click(269, 236);
      await page.keyboard.type("24", { delay: 110 });
      await wait(500);
      await m.press(pick("Next"));
      await wait(1900);
      // Anchored at the card's top rather than around all of it. The card is
      // shorter on step one, so a crop as tall as step two shows the hint row
      // under the demo for half the clip, and a line of page chrome in a
      // preview reads as a mistake where a cropped edge reads as a crop.
      const [x, y, w] = await m.ink();
      await m.press(pick("Back"));
      await wait(1500);
      return [x, y, w, w / ASPECT];
    },
  },

  "morphing-icons": {
    zoom: 3,
    focus: [155, 20, 230, 144],
    async run({ pick, m }) {
      await m.move(269, 240, 8);
      await wait(400);
      for (const name of [
        "menu to cross",
        "menu to plus",
        "menu to asterisk",
        "menu to more",
      ]) {
        await m.press(pick(name).last());
        await wait(900);
      }
      await wait(500);
    },
  },

  "animated-dashed-border": {
    zoom: 3,
    focus: [144, 69, 249, 156],
    async run({ pick, m }) {
      await m.move(269, 250, 8);
      await wait(1800);
      await m.press(pick("rounded-xl"));
      await wait(2000);
      await m.press(pick("rounded-md"));
      await wait(1600);
    },
  },

  "tab-overview": {
    focus: [0, 0, 538, 282],
    async run({ page, m }) {
      await m.move(22, 22, 10);
      await wait(1000);
      await page.mouse.click(...m.abs(22, 22));
      await wait(1900);
      await m.move(150, 150, 10);
      await wait(500);
      await page.mouse.click(...m.abs(150, 150));
      await wait(1900);
    },
  },

  "tether-button": {
    focus: [0, 0, 538, 256],
    async run({ m }) {
      await m.move(60, 210, 10);
      await wait(500);
      await m.down();
      await wait(400);
      await m.move(110, 60, 18);
      await wait(250);
      await m.up();
      await wait(900);
      await m.move(468, 214, 14);
      await m.down();
      await wait(450);
      await m.move(430, 52, 16);
      await wait(200);
      await m.up();
      await wait(1100);
    },
  },

  "document-pocket": {
    focus: [0, 8, 538, 356],
    async run({ m }) {
      await m.move(269, 330, 10);
      await wait(300);
      await m.move(269, 272, 8);
      await wait(1200);
      await m.move(269, 196, 8);
      await wait(800);
      await m.click(269, 196);
      await wait(2000);
      await m.click(269, 196);
      await wait(1000);
      await m.move(525, 366, 10);
      await wait(900);
    },
  },

  "event-stacking": {
    // a `wide` lab whose calendar keeps its height, so only x scales
    focus: [0, 0, 864, 363],
    design: [538, 363],
    // a drop onto an occupied cell is the interaction, so the card is carried
    // onto the pile at Thu 9:00
    async run({ m }) {
      await m.move(111, 91, 10);
      await wait(500);
      await m.down();
      await m.move(180, 110, 8);
      await m.move(320, 105, 12);
      await m.move(471, 95, 12);
      await wait(400);
      await m.up();
      await wait(1800);
    },
  },

  "stamp-collection": {
    focus: [26, 16, 486, 326],
    async run({ m }) {
      await m.move(155, 300, 10);
      await wait(300);
      await m.move(155, 171, 8);
      await wait(900);
      await m.click(155, 171);
      await wait(2200);
      await m.move(210, 130, 12);
      await wait(500);
      await m.move(120, 210, 12);
      await wait(700);
      await m.click(269, 179);
      await wait(1900);
    },
  },

  "book-opening": {
    focus: [0, 12, 538, 336],
    async run({ m }) {
      await m.move(269, 340, 10);
      await wait(400);
      await m.move(269, 185, 10);
      await wait(1600);
      await m.move(240, 200, 8);
      await wait(700);
      await m.move(520, 350, 12);
      await wait(1400);
    },
  },

  "folder-stack": {
    focus: [0, 150, 538, 336],
    async run({ m }) {
      await m.move(269, 240, 10);
      await wait(1000);
      await m.move(269, 300, 8);
      await wait(1000);
      await m.move(269, 360, 8);
      await wait(1000);
      await m.move(269, 420, 8);
      await wait(1000);
      await m.move(520, 560, 10);
      await wait(800);
    },
  },

  "window-shade": {
    focus: [0, 27, 538, 336],
    async run({ m }) {
      await m.move(199, 90, 10);
      await wait(500);
      await m.down();
      await m.move(199, 160, 10);
      await m.move(199, 250, 12);
      await m.move(199, 306, 10);
      await wait(300);
      await m.up();
      await wait(1200);
      await m.down();
      await m.move(199, 210, 12);
      await m.move(199, 95, 12);
      await wait(200);
      await m.up();
      await wait(1000);
    },
  },

  "rain-splatter": {
    // a `wide` lab, so the stage is 864 by 540, the card's own 8:5
    focus: [0, 0, 864, 540],
    design: 538,
    async run({ m }) {
      await wait(2000);
      await m.click(150, 280);
      await wait(900);
      await m.click(380, 210);
      await wait(900);
      await m.click(262, 320);
      await wait(1600);
    },
  },

  "sticker-peel": {
    focus: [0, 0, 538, 336],
    // the peel is slow and the carry is quick, which is what the gesture is: a
    // sticker gives way gradually and then all at once
    async run({ m }) {
      await m.move(108, 104, 8);
      await wait(500);
      await m.down();
      await wait(160);
      await m.move(138, 126, 10);
      await wait(300);
      await m.move(172, 152, 10);
      await wait(360);
      await m.move(272, 214, 12);
      await wait(180);
      await m.move(352, 248, 10);
      await wait(220);
      await m.up();
      await wait(1300);
    },
  },
  "halftone-ripple": {
    zoom: 3,
    focus: [169, 59, 200, 125],
    // hover first, so the label's step shows, then a press at each end of the
    // pill: one in the hue turning it on, one in grey turning it off, one more
    // on. Each ripple is a second long and the gesture waits for it.
    async run({ m }) {
      await m.move(269, 60, 6);
      await wait(300);
      await m.move(269, 121, 8);
      await wait(600);
      await m.click(252, 121);
      await wait(1250);
      await m.click(300, 124);
      await wait(1250);
      await m.click(240, 118);
      await wait(1400);
    },
  },
  "notch-drop": {
    focus: [0, 0, 538, 307],
    // lift the first card, wander so the notch is seen opening, then carry it
    // up to the notch, hold there so the shrink and the plus show, and let go
    async run({ m }) {
      await m.move(180, 100, 6);
      await wait(300);
      await m.down();
      await wait(120);
      await m.move(230, 150, 10);
      await wait(500);
      await m.move(269, 40, 14);
      await wait(700);
      await m.up();
      await wait(1600);
    },
  },
  "custom-cursor": {
    // the cards sit centred in a 448px stage, so the crop takes the middle
    // 336px and keeps 56px of bare ground above and below them
    focus: [0, 56, 538, 336],
    // come in from the left so the dot appears under the hand, visit the four
    // cards so the pill morphs between their names, then leave
    async run({ m }) {
      await m.move(-40, 224);
      await wait(300);
      await m.move(50, 224, 8);
      await wait(500);
      await m.move(173, 158, 10);
      await wait(700);
      await m.move(365, 158, 14);
      await wait(700);
      await m.move(365, 290, 12);
      await wait(700);
      await m.move(173, 290, 14);
      await wait(700);
      await m.move(269, 224, 8);
      await wait(400);
      await m.move(600, 224, 10);
      await wait(600);
    },
  },
  "flip-clock": {
    // the stage is the card's own 8:5, 538 by 336, so the clip is the whole
    // stage with nothing padded or cut
    focus: [0, 0, 538, 336],
    // let a few seconds flip, then set the minutes and the hours forward so
    // all three flaps are seen
    async run({ m, pick }) {
      await wait(1800);
      await m.press(pick(/^minutes/));
      await wait(1400);
      await m.press(pick(/^hours/));
      await wait(1400);
      await m.press(pick(/^minutes/));
      await wait(1400);
    },
  },
  "book-shelf": {
    // the stage is 538 by 500, and the crop is the card's own 8:5 centred on
    // the band the shelf and a picked cover both live in
    focus: [0, 66, 538, 336],
    // run along the spines so they tip out, take one book, put it back, take
    // another and leave it out
    async run({ page, m, pick }) {
      await wait(400);
      await m.move(180, 250, 10);
      await m.move(330, 250, 14);
      await wait(200);
      await m.press(pick(/^Open Cold Type/));
      await wait(1500);
      await page.keyboard.press("Escape");
      await wait(1100);
      await m.press(pick(/^Open Slow Light/));
      await wait(1500);
    },
  },
  "crack-button": {
    // the stage is 538 by 360, and the crop is the card's own 8:5 centred on it,
    // which holds the button and the room the shards fly into
    focus: [0, 12, 538, 336],
    /*
     * Eleven presses, walked round five points and nudged each time round, since
     * a crack leaves the place it was hit and eleven in one spot reads as a
     * single star growing. Then the break plays out and the glass is repaired,
     * because putting it back is the other half of the experiment.
     */
    async run({ m }) {
      const at = [
        [232, 170],
        [305, 192],
        [266, 160],
        [330, 178],
        [210, 188],
      ];
      await wait(400);
      for (let i = 0; i < 11; i++) {
        const [x, y] = at[i % at.length];
        await m.click(x + (i % 3) * 7, y - (i % 2) * 6);
        await wait(300);
      }
      await wait(1100);
      await m.click(269, 328);
      await wait(600);
    },
  },
  "shelf-drop": {
    // the stage is 538 by 400, and the crop is the card's own 8:5 taken from
    // just above the prints down to the foot of the frame, so the ledge and the
    // whole visible fall are both in it
    focus: [0, 64, 538, 336],
    /*
     * Knock four off. Which side a print falls on comes from a bag holding
     * three of each, so four presses cannot all land on the same side and the
     * clip is guaranteed to show one going forward and one going back, which is
     * the thing the experiment is about. Then put them back, since the refill
     * staggering across the row is the other half of it.
     */
    async run({ m, pick }) {
      await wait(400);
      await m.press(pick(/^Knock Dune/));
      await wait(430);
      await m.press(pick(/^Knock Pine/));
      await wait(430);
      await m.press(pick(/^Knock Kiln/));
      await wait(430);
      await m.press(pick(/^Knock Meadow/));
      await wait(1600);
      await m.press(pick(/^Put them back/));
      await wait(1300);
    },
  },
  "wrapped-pattern": {
    // the sheet is centred in a 525px stage, so the crop is centred on it
    focus: [0, 62, 538, 336],
    // roll the sheet, let the column start its idle turn, then grab it and
    // throw it the other way
    async run({ m, pick }) {
      await wait(500);
      await m.press(pick(/^Roll/));
      await wait(2200);
      await m.move(269, 190, 4);
      await m.down();
      await m.move(120, 190, 16);
      await m.up();
      await wait(1800);
    },
  },
  "radial-menu": {
    // the file sits at the centre of a 448px stage, so the crop takes the
    // middle 336px, which holds the whole wheel
    focus: [0, 56, 538, 336],
    // press the file, pull it up into the top wedge, sweep to the next one and
    // let go, then pull it down to the left and let go again
    async run({ m }) {
      await wait(300);
      await m.move(269, 224, 4);
      await m.down();
      await wait(150);
      await m.move(269, 118, 12);
      await wait(600);
      await m.move(370, 191, 12);
      await wait(600);
      await m.up();
      await wait(1000);
      await m.move(269, 224, 6);
      await m.down();
      await wait(150);
      await m.move(207, 310, 12);
      await wait(600);
      await m.up();
      await wait(1000);
    },
  },
  "island-menu": {
    // the bar sits at the foot of a fixed stage, so the crop starts 34px down
    // to hold the open menu's top and the bar's bottom with equal margins
    focus: [0, 34, 538, 336],
    // open, let the menu settle, hover a link, then close and let the pill
    // land, so the clip holds both unfoldings
    async run({ m, pick }) {
      await wait(300);
      await m.press(pick("Menu"));
      await wait(1400);
      await m.move(150, 120, 8);
      await wait(500);
      await m.press(pick("Close"));
      await wait(1300);
    },
  },
  "stem-picker": {
    // the stage is the card's own 8:5, 538 by 336, so the clip is the whole
    // stage with nothing padded or cut
    focus: [0, 0, 538, 336],
    // the pull is the gesture the lab is about, so the clip leads with it: grip
    // the tie, draw the bunch open, let go, then mix it so the blooms change
    async run({ page }) {
      const grip = await page
        .locator('[data-lab-demo] [role="slider"]')
        .boundingBox();
      const x = grip.x + grip.width / 2;
      const y = grip.y + grip.height / 2;

      await wait(420);
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let pulled = 12; pulled <= 200; pulled += 12) {
        await page.mouse.move(x, y - pulled);
        await wait(34);
      }
      await wait(420);
      await page.mouse.up();
      await wait(560);
      await page.mouse.click(
        ...(await page
          .locator('[data-lab-demo] button[aria-label="Mix the bunch again"]')
          .boundingBox()
          .then((b) => [b.x + b.width / 2, b.y + b.height / 2])),
      );
      await wait(900);
    },
  },
  "pixel-reveal": {
    // the whole stage with the knobs closed, which is what the demo rests at.
    // The card is 8:5 and this is 1.22, so the crop widens into the page either
    // side and picks up its white, which is the stage's own colour
    focus: [0, 0, 538, 440],
    // a pattern and then the whole run, which is the demo. Picking one first is
    // what says the five swatches are a choice rather than a caption, and the
    // hold at the end lets the finished picture read before the clip loops
    async run({ m, page, pick }) {
      await wait(500);
      await m.press(page.locator("[data-lab-demo] fieldset label").nth(2));
      await wait(800);
      await m.press(pick("generate"));
      await wait(4600);
    },
  },
  "ember-burst": {
    // the dark stage inside the frame's own padding, which is the card's 8:5
    // exactly, so the clip is that box with nothing padded or cut. The demo is
    // taller than it, since the knobs sit underneath on the frame's white.
    // a `wide` lab, so the stage is 864 by 540, the card's own 8:5
    focus: [0, 0, 864, 540],
    design: 538,
    // all four gestures, in the order they build on each other: a tap off
    // centre so the burst leans and the disc takes its knock, a tap back so the
    // snuff's smoke is in the clip, a hold so the blaze ramps, and a drag so
    // the shower streaks behind the hand. It ends lit and moving, which is the
    // frame worth looping back from.
    async run({ m }) {
      const cx = 269;
      const cy = 175;
      // an instant press, since `m.click` approaches over six steps and can sit
      // on the wick long enough to arm its tooltip over the demo
      const tap = async (x, y) => {
        await m.move(x, y);
        await m.down();
        await wait(50);
        await m.up();
        await m.move(70, 300);
      };

      await wait(420);
      await tap(cx - 26, cy + 8);
      await wait(1500);
      await tap(cx, cy);
      await wait(1500);

      // hold, then carry it straight into a drag without letting go
      await m.move(cx, cy);
      await m.down();
      await wait(1100);
      for (let i = 0; i <= 30; i++) {
        const t = i / 30;
        await m.move(cx + Math.sin(t * Math.PI * 1.6) * 150, cy - t * 58);
        await wait(34);
      }
      await m.up();
      await wait(1100);
    },
  },
  "gooey-chips": {
    // the demo is 538 by 336, which is the card's own 8:5, so the clip is the
    // whole demo with nothing padded or cut. The stage's height is picked for
    // that as well as for the room a drag needs, see `STAGE_H`.
    focus: [0, 0, 538, 336],
    // A chip carried in by hand and held at the neck, which is the one thing
    // in this lab a spring cannot show: the goo is a function of the gap, so a
    // hand on a chip holds the neck open for as long as it likes. Then two more
    // by press, then clear all, which is the gesture that sends six back at
    // once and the only way to see them web to each other on the way out.
    async run({ m, page }) {
      // by accessible name, not by text: a chip carries its label twice, once
      // in each of the two tones it steps between, and the second copy is
      // `aria-hidden` so only the name is singular.
      const chip = (label) =>
        page.getByRole("button", { name: label, exact: true });

      await wait(600);
      // Carry `macro` up to the tray's mouth, sit in the neck, then push it
      // in. The tray's foot is at y 150 and a chip is 30 tall, so a centre at
      // 182 is a 17px gap with no neck, 168 is a 3px one with the neck at its
      // thickest, and 158 has the two overlapping, which is what the release
      // needs: a drop is committed on the gap, so letting go on an overlap
      // cannot miss the way letting go inside the neck can.
      await m.at(chip("macro"));
      await m.down();
      await m.move(300, 182, 18);
      await wait(300);
      await m.move(300, 168, 6);
      await wait(560);
      await m.move(300, 158, 4);
      await wait(200);
      await m.up();
      await wait(1300);
      await m.press(chip("fast"));
      await wait(1400);
      await m.press(chip("prime"));
      await wait(1600);
      await m.press(page.getByRole("button", { name: "Clear the picks" }));
      await wait(1800);
    },
  },

  "notice-stack": {
    // the stage is the card's own 8:5, 538 by 336, so the clip is the whole
    // stage with nothing padded or cut
    focus: [0, 0, 538, 336],
    /*
     * The whole of it, in the order each part explains the one after: onto the
     * front card so the second notice lifts over the third, onto that edge so
     * it says what it is, two presses on that same edge so a notice can be
     * watched lifting off and dissolving, then the close control, which
     * collapses the pile into
     * one card before it clears the tray. It ends by putting them back, so the
     * clip loops on a full pile rather than on an empty stage.
     *
     * The press on the close control is inside the tooltip's own 200ms delay
     * rather than after it. The collapse is most of the point of hovering that
     * control and it wants to be seen, and a label opening over the demo for
     * the rest of the clip is what `ember-burst` documents avoiding. The
     * collapse is on the pile's one spring, so 120ms is most of it, and the
     * margin is for the round trips: at 180 the real dwell came out past 200
     * under the screencast's load and the label opened anyway.
     */
    async run({ m, page }) {
      const cx = 269;
      const press = async (locator, dwell) => {
        const b = await locator.boundingBox();
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await wait(dwell);
        await m.down();
        await m.up();
      };

      await wait(700);

      await m.move(cx, 200, 8);
      await wait(800);
      /*
       * 100 is 13px above the front card's own top edge, which is inside the
       * band the second stage opens and inside the strip that stage reveals.
       * Both presses land there without moving again, since that strip is the
       * only thing in this demo that advances the pile.
       */
      await m.move(cx, 100, 4);
      await wait(1000);

      await m.down();
      await m.up();
      await wait(850);
      await m.down();
      await m.up();
      await wait(900);

      await press(
        page.locator(
          '[data-lab-demo] button[tabindex="0"][aria-label="Clear the tray"]',
        ),
        120,
      );
      await wait(900);

      await press(
        page.getByRole("button", { name: "Put the notices back" }),
        60,
      );
      await wait(900);
    },
  },

  "tide-card": {
    // the stage is the card's own 8:5, 538 by 336, so the clip is the whole
    // stage with nothing padded or cut
    focus: [0, 0, 538, 336],
    /*
     * One press each way, which is the whole experiment. Onto the pill first so
     * its hover step is in the clip, then off it at once, since a pointer left
     * where the pill was is a pointer sitting on the card that grows out of it.
     * Three seconds open is the box landing, the three rows sliding in and
     * resolving, the water coming in and three ticks of the countdown, which is
     * every beat there is. It ends back on the pill, so the clip loops from the
     * state the whole thing starts in.
     *
     * The close control is found rather than written down, since it hangs off
     * the card's right edge and the card is sized from the stage. It is pressed
     * by one instant move rather than `m.press`, which approaches over eight
     * steps and can sit on the control long enough to arm its 200ms tooltip
     * under the screencast's load, which is what `ember-burst` documents.
     */
    async run({ m, page }) {
      const cx = 269;

      await wait(700);
      await m.move(cx, 168, 8);
      await wait(420);
      await m.down();
      await m.up();
      // bare stage under the card's foot, so nothing on the card is hovered
      await m.move(cx, 322, 1);
      await wait(3000);

      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const close = await page
        .getByRole("button", { name: "Close" })
        .boundingBox();
      await m.move(
        close.x - demo.x + close.width / 2,
        close.y - demo.y + close.height / 2,
        1,
      );
      await wait(50);
      await m.down();
      await m.up();
      await m.move(cx, 322, 1);
      await wait(900);
    },
  },

  "cube-orbit": {
    // the stage is the drawing's own 8:5, 538 by 336, so the clip is the whole
    // stage and the sentence and controls under it are left out
    // a `wide` lab, so the stage is 864 by 540, the card's own 8:5
    focus: [0, 0, 864, 540],
    design: 538,
    /*
     * A turn of the dial, a coast, a ring lit, and then a lap.
     *
     * The dial is dragged by its rim rather than by a control, so the gesture
     * is the angle walked round the outer ring: two and a half turns, which on
     * the opening sequence is ten repetitions, fast enough to leave a flick
     * behind it. Holding still on a ring afterwards is what the clip is for as
     * much as the spin, since it is the only frame that says which four squares
     * of the cube a ring is holding, and the line it writes under the net says
     * it in words.
     *
     * The demo plays itself once on arrival, and that happens inside `SETTLE`
     * rather than inside the clip, so the recording still opens on a settled
     * cube rather than on one already spinning.
     *
     * The run is pressed by one instant move rather than `m.press`, which
     * approaches over eight steps: the lead pill has no tooltip, but the reset
     * beside it does, and a pointer that drifts is a label over the demo for
     * the length of the clip.
     */
    async run({ m, page }) {
      const cx = 377;
      const cy = 168;
      // the drag is taken outside every ring, since landing on one unfolds the
      // cube and the clip should open on a cube rather than on its net. The
      // bands meet, so there is no quiet radius between two rings: the only
      // ones are past the outermost and inside the innermost.
      const r = 105;
      const at = (deg, rad = r) => [
        cx + rad * Math.cos((deg * Math.PI) / 180),
        cy + rad * Math.sin((deg * Math.PI) / 180),
      ];

      // the demo runs a whole lap on arrival, so the gesture waits that out
      // rather than interrupting it
      await wait(1000);
      await m.move(...at(-90), 8);
      await wait(150);
      await m.down();
      for (let step = 1; step <= 45; step++) {
        await m.move(...at(-90 + step * 15), 1);
        await wait(14);
      }
      await m.up();
      await wait(800);

      // open the cube out into its net, which is a press on the cube itself
      await m.click(133, 168);
      await wait(700);

      // then hold on the outer ring, which lights that cycle across all six
      // faces and names it
      await m.move(...at(-90, 93), 6);
      await wait(1200);

      const lead = await page
        .getByRole("button", { name: "Run" })
        .boundingBox();
      // a measured box is in real pixels already, so it skips `m`'s scale
      await page.mouse.move(lead.x + lead.width / 2, lead.y + lead.height / 2);
      await wait(60);
      await m.down();
      await m.up();
      await wait(1900);
    },
  },

  "foil-card": {
    // the stage is the card's own 8:5, 538 by 336, so the clip is the whole
    // stage and nothing is padded or cut
    focus: [0, 0, 538, 336],
    /*
     * A hand crossing the card, twice, with a press at each end.
     *
     * The light is the pointer, so what the clip has to show is the bloom
     * tracking it and the card tipping under it, and neither reads from a
     * pointer that teleports. `m.move`'s own steps all land in one tick, so
     * the two crossings are walked by hand at about a frame apart instead,
     * which is the rate a real hand generates events at.
     *
     * It opens outside the card, so the first thing the clip shows is the
     * foil unlit, and it finishes outside it, so the last thing is the foil
     * going out. Both are the claim: no pointer, no light.
     */
    async run({ m }) {
      const walk = async (from, to, ms) => {
        const steps = Math.max(2, Math.round(ms / 16));
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          await m.move(
            from[0] + (to[0] - from[0]) * t,
            from[1] + (to[1] - from[1]) * t,
            1,
          );
          await wait(14);
        }
      };

      await m.move(24, 300, 1);
      await wait(600);

      await walk([24, 300], [130, 96], 420);
      await wait(260);
      await walk([130, 96], [404, 244], 900);
      await wait(200);

      await m.down();
      await wait(70);
      await m.up();
      await wait(820);

      await walk([404, 244], [176, 118], 760);
      await wait(180);
      await m.down();
      await wait(70);
      await m.up();
      await wait(900);

      // off the card, where the light goes out and the card comes level
      await walk([176, 118], [508, 318], 320);
      await wait(900);
    },
  },
  "heart-flipbook": {
    /*
     * The sheet is what this lab is, so the window runs from just above the
     * burst's envelope to just below the sheet's lane: the heart sits at 168,
     * the pill at 360 and the lane at 384 to 414. 538 by 336 is the card's own
     * 8:5, so nothing is padded or cut.
     *
     * It only fits because `prep` opens the sheet before the box is measured.
     * Shut, the demo is 390px tall and this runs 34px past it onto the page's
     * hint line.
     */
    focus: [0, 88, 538, 336],
    prep: async ({ page }) => {
      await page.getByRole("button", { name: /Show the sheet/i }).click();
    },
    /*
     * Like, unlike, like, with the filmstrip running underneath.
     *
     * It opens with the pointer off the button, so the first frames are the
     * demo at rest and the hover step is something the clip shows happening
     * rather than something it starts inside.
     *
     * The hover is short on purpose. The tooltip arms at 200ms and would sit
     * under the heart for most of the clip, which is `ember-burst`'s note, and
     * Radix closes it on a click and will not reopen without a fresh
     * `pointerenter`, so the one press at the start keeps it shut for the rest.
     *
     * The middle press is the unlike, which throws no burst: that is what the
     * real button does, and a clip that only ever likes never shows the fill
     * leaving.
     */
    async run({ m }) {
      const press = async () => {
        await m.down();
        await wait(60);
        await m.up();
      };

      await m.move(70, 120, 2);
      await wait(600);

      await m.move(227, 168, 4);
      await wait(170);
      await press();
      await wait(1650);

      await press();
      await wait(800);

      await press();
      await wait(1700);
    },
  },

  "arc-menu": {
    // the stage is the card's own 8:5, 538 by 336, so the clip is the whole
    // demo and nothing is padded or cut
    focus: [0, 0, 538, 336],
    /*
     * `prep` fans the strand out before the box is measured, which is what
     * makes the still worth having: the clip's first frame is what the card
     * paints as a poster and what a reduced-motion reader is left with, and
     * this demo's resting state is an empty stage with a plus on it.
     */
    prep: async ({ page }) => {
      await page.getByRole("button", { name: /Fan the marbles out/i }).click();
      await wait(1200);
    },
    /*
     * A marble named by its own tooltip, that marble picked, and the strand
     * cranked back out by hand.
     *
     * The crank finishes at its own stop, which is the settled pose, so the
     * clip ends on the frame it opened with apart from the ring the pick left
     * on the plus. It is also why the crank comes last: from the settled pose
     * the strand is already against that stop and a hand has nowhere to take
     * it.
     *
     * Every press arrives on the plus and leaves it at once, since dwelling
     * there peeks the strand back out and opens the trigger's own label.
     */
    async run({ m }) {
      // the track, which `track.ts` derives from the stage's own height
      const CX = 269;
      const CY = 170.6;
      const R = 85.8;
      const BUTTON_Y = 256.4;
      const at = (deg) => {
        const d = (deg * Math.PI) / 180;
        return [CX - R * Math.sin(d), CY + R * Math.cos(d)];
      };

      await m.move(60, 60, 1);
      await wait(450);

      // the leader, which names itself and is then taken
      await m.move(353, 187, 8);
      await wait(750);
      await m.down();
      await wait(60);
      await m.up();
      await m.move(60, 60, 1);
      await wait(900);

      await m.move(CX, BUTTON_Y, 1);
      await m.down();
      for (let deg = 5; deg <= 290; deg += 5) {
        await m.move(...at(deg), 1);
        await wait(11);
      }
      await m.up();
      await m.move(60, 60, 1);
      await wait(800);
    },
  },
  "venetian-blind": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * The open cord pulled down slowly and held, so the slats turn and the page
     * arrives in bands, then a tap on the shut cord, which is a tug all the way
     * and shows the tilt running down the blind, then half a pull on the open
     * cord again so the clip ends on a half-open blind rather than a blank one.
     *
     * The cords are found by their hit regions, which the component moves with
     * each acorn, so every press lands on the acorn wherever it now hangs.
     */
    async run({ page }) {
      const hit = (i) =>
        page.locator("[data-lab-demo] [role=slider] > span").nth(i);
      const centre = async (i) => {
        const b = await hit(i).boundingBox();
        return [b.x + b.width / 2, b.y + b.height / 2];
      };

      await wait(700);
      let [x, y] = await centre(0);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 4, y + 70, { steps: 60 });
      await wait(700);
      await page.mouse.up();
      await wait(900);

      [x, y] = await centre(1);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await wait(50);
      await page.mouse.up();
      await page.mouse.move(4, 4);
      await wait(1100);

      [x, y] = await centre(0);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - 3, y + 40, { steps: 40 });
      await page.mouse.up();
      await page.mouse.move(4, 4);
      await wait(1400);
    },
  },
  "gust-flag": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * Raise, then a pointer swept past the raised flag so the wind shows on
     * top of its flutter, then lower and raise again, so the clip shows the
     * gust and the splashes twice and the halftone draining back to the pole
     * in between, and ends on a raised flag that is still moving.
     *
     * The pointer comes in from the corner and presses on the cloth, so the
     * clip opens on the flag at rest and the hover step shows first.
     */
    async run({ m }) {
      const press = async () => {
        await m.down();
        await wait(60);
        await m.up();
      };

      await m.move(60, 300, 2);
      await wait(600);

      await m.move(265, 151, 4);
      await wait(250);
      await press();
      await wait(1700);

      await m.move(470, 70, 5);
      await m.move(110, 240, 6);
      await m.move(430, 110, 5);
      await wait(900);

      await m.move(265, 151, 4);
      await wait(200);
      await press();
      await wait(900);

      await press();
      await wait(2100);
    },
  },
  "region-comment": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    // a `wide` lab, so the stage is 864 by 540, the card's own 8:5
    focus: [0, 0, 864, 540],
    design: 538,
    /*
     * Two regions marked and commented, the ring and then the dot grid, so
     * the clip shows the box being drawn, the composer coming up under it and
     * the pill it leaves behind, twice. It opens on the bare poster.
     */
    async run({ m, page }) {
      const mark = async (x0, y0, x1, y1, words) => {
        await m.move(x0, y0, 5);
        await wait(200);
        await m.down();
        await m.move(x1, y1, 14);
        await m.up();
        await wait(450);
        await page.keyboard.type(words, { delay: 45 });
        await wait(350);
        await page.keyboard.press("Enter");
        await wait(900);
      };

      await m.move(500, 300, 2);
      await wait(500);
      await mark(248, 228, 318, 298, "Thicken the ring");
      await mark(460, 30, 512, 82, "Fewer dots");
      await wait(600);
    },
  },
  "forecast-list": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * In on the first row and down the list, holding on the snow long enough
     * for it to settle on the letters, then out, so the clip shows the card
     * riding and changing, the snow building and the word shaking it off.
     */
    async run({ m }) {
      const rows = [46, 86, 126, 166, 206];
      const hold = [900, 900, 1000, 1900, 1100];
      await m.move(470, 300, 2);
      await wait(500);
      for (const [i, y] of rows.entries()) {
        await m.move(260, y, i === 0 ? 8 : 6);
        await wait(hold[i]);
      }
      await m.move(260, rows[3], 6);
      await wait(1400);
      await m.move(470, 300, 8);
      await wait(900);
    },
  },
  "photo-stack": {
    // the stage is 538 by 416, and the crop is the card's own 8:5 taken over
    // the open photo and its caption, with the pile sitting a little high in it
    focus: [0, 60, 538, 336],
    /*
     * Two throws off the pile, one each way, then a press on the sliver of the
     * card leaking out on the right, one swipe through the carousel, and Escape,
     * so the clip ends on the pile with the photo last looked at on top.
     */
    async run({ page, m }) {
      const [cx, cy] = [269, 216];
      const fling = async (dir) => {
        await m.move(cx, cy, 4);
        await m.down();
        for (let i = 1; i <= 10; i++) {
          await m.move(cx + dir * i * 16, cy + i, 1);
          await wait(16);
        }
        await m.up();
      };
      await wait(500);
      await fling(-1);
      await wait(900);
      await fling(1);
      await wait(900);
      await m.click(cx + 84, cy + 20);
      await wait(1200);
      await fling(-1);
      await wait(1100);
      await page.keyboard.press("Escape");
      await wait(1100);
    },
  },
  "invite-flap": {
    // the stage is the card's own 8:5, so the clip is the whole stage
    focus: [0, 0, 538, 336],
    /*
     * Onto the pill first, so the peek lifts its foot off the dots, then the
     * press that flips it open, the copy, and a press on the flap that puts it
     * back. It ends where it starts, so the clip loops. The pointer leaves the
     * slot after the close, or the clip's last frame is the peek.
     */
    async run({ page, m }) {
      const [cx, cy] = [269, 168];
      await wait(500);
      await m.move(cx - 60, cy, 6);
      await wait(700);
      await m.down();
      await m.up();
      await wait(1300);
      await m.press(page.getByRole("button", { name: "Copy the code" }));
      await wait(1200);
      await m.press(page.getByRole("button", { name: "Hide the invite code" }));
      await wait(300);
      await m.move(cx, 300, 6);
      await wait(1100);
    },
  },
  "point-cloud": {
    // the stage is the card's own 8:5, so the clip is the whole stage
    // a `wide` lab, so the stage is 864 by 540, the card's own 8:5
    focus: [0, 0, 864, 540],
    design: 538,
    /*
     * A sweep across the sphere so it leans and scatters, then four presses
     * that walk it through the ring, the helix and the word and back to the
     * sphere, so the clip loops. Each press jumps onto the button and off the
     * stage in the same breath, or the pointer parked on it scatters the foot
     * of every shape for the length of the clip.
     */
    async run({ m, page }) {
      // the button sits a fixed distance from the stage's foot, so it is
      // measured rather than scaled
      const b = await page
        .locator("[data-lab-demo] button")
        .last()
        .boundingBox();
      const press = async () => {
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await m.down();
        await m.up();
        await m.move(269, 360, 1);
      };
      await wait(400);
      await m.move(150, 120, 1);
      await m.move(390, 160, 24);
      await m.move(269, 360, 6);
      await wait(300);
      for (let i = 0; i < 4; i++) {
        await press();
        await wait(1750);
      }
    },
  },
  "fingerprint-ink": {
    // the stage is the card's own 8:5, so the clip is the whole stage
    focus: [0, 0, 538, 336],
    /*
     * A glide across two patches so the hover crossfades, three presses, then
     * one drag through the four patches left, which fills the print and runs
     * the light, the ring and the badge. It ends on Start over so the clip
     * loops. Points are in the print's own units and placed off the canvas's
     * measured box, so a change to the print's size moves them with it. Every
     * press jumps on and off in one step, since a pointer resting on Start over
     * opens its tooltip over the demo.
     */
    async run({ page, m, box }) {
      const c = await page.locator("[data-lab-demo] canvas").boundingBox();
      const k = c.width / 74.5371;
      const at = (u, v) => [c.x - box.x + u * k, c.y - box.y + v * k];
      const tap = async (u, v) => {
        await m.move(...at(u, v), 1);
        await m.down();
        await m.up();
      };
      await wait(400);
      await m.move(...at(10, 30), 1);
      await m.move(...at(58, 22), 16);
      await wait(300);
      await tap(58, 22);
      await wait(750);
      await m.move(...at(37, 40), 8);
      await wait(250);
      await tap(37, 40);
      await wait(750);
      await m.move(...at(16, 56), 8);
      await wait(250);
      await tap(16, 56);
      await wait(800);
      await m.move(...at(12, 28), 6);
      await m.down();
      await m.move(...at(35, 10), 10);
      await m.move(...at(63, 50), 14);
      await m.move(...at(42, 67), 10);
      await m.up();
      await m.move(269, 330, 6);
      await wait(2400);
      await m.move(515, 22, 1);
      await m.down();
      await m.up();
      await m.move(269, 330, 1);
      await wait(900);
    },
  },
  "weather-morph": {
    // the stage is the card's own 8:5, so the clip is the whole stage
    focus: [0, 0, 538, 336],
    /*
     * Five presses walk the whole cycle, cloudy through night, sun, rain and
     * snow and back to cloudy, so the clip loops. Each press lands on the icon
     * and leaves the tile in the same breath, so the tile's hover and press
     * show for a moment and the morph plays on a clear ground.
     */
    async run({ m }) {
      const [cx, cy] = [269, 168];
      await wait(500);
      for (let i = 0; i < 5; i++) {
        await m.move(cx, cy, 1);
        await m.down();
        await wait(70);
        await m.up();
        await m.move(cx, 320, 1);
        await wait(1100);
      }
    },
  },
  "bento-focus": {
    // the stage is the card's own 8:5, so the clip is the whole stage
    focus: [0, 0, 538, 336],
    /*
     * Precision in by a press, then Focus carried back into the slot by hand,
     * slowly enough that the grid is seen making room, then Arc pressed and
     * Focus pressed while Arc is still in the air, which turns the grid round
     * mid-flight and leaves every tile where it started, so the clip loops.
     * Each press leaves the tile in the same breath, or the hover veil sits on
     * it for the rest of the clip.
     */
    async run({ m }) {
      const press = async (x, y) => {
        await m.move(x, y, 4);
        await m.down();
        await m.up();
        await m.move(269, 330, 1);
      };
      await wait(600);
      await press(458, 100);
      await wait(1000);
      await m.move(330, 100, 4);
      await m.down();
      for (let i = 1; i <= 24; i++) {
        const k = i / 24;
        await m.move(330 - 190 * k, 100 + 75 * k, 1);
        await wait(16);
      }
      await wait(250);
      await m.up();
      await m.move(269, 330, 1);
      await wait(1000);
      await press(458, 100);
      await wait(180);
      await press(319, 99);
      await wait(1400);
    },
  },
  "sketch-book": {
    // the stage is the card's own 8:5, so the clip is the whole stage
    focus: [0, 0, 538, 336],
    // the first inking runs 2.5s from the moment the stage is in view, so the
    // clip waits it out and opens on the finished cover rather than half of it
    async prep({ page }) {
      await page.waitForTimeout(600);
    },
    /*
     * The pointer comes in from below, which turns the cover into the cuboid,
     * and drifts so the camera leans. A press opens the board and the page
     * writes itself, a second press shuts it, and leaving the stage turns the
     * book back to its cover, so the clip loops.
     */
    async run({ m }) {
      await wait(500);
      await m.move(300, 330, 1);
      await m.move(290, 230, 8);
      await wait(900);
      await m.move(220, 150, 14);
      await wait(500);
      await m.click(240, 170);
      await wait(3500);
      await m.click(240, 170);
      await wait(1000);
      await m.move(300, 360, 8);
      await wait(1300);
    },
  },
  "ambient-card": {
    // the stage follows its content, so the crop is an 8:5 window from the top
    // of the shadow to just under the dots
    focus: [0, 30, 538, 336],
    /*
     * The pointer comes in from below and the picture tips toward it. It turns
     * the picture one full turn, so the shadow's colours run round the edge,
     * and holds still before letting go so nothing coasts. Then three presses
     * on the dots sweep the colours round from each one and end on the first
     * picture at the angle it started at, so the clip loops.
     */
    async run({ m }) {
      const [cx, cy] = [269, 178];
      await wait(500);
      await m.move(cx, 300, 1);
      await m.move(cx + 40, cy + 30, 8);
      await wait(500);
      await m.move(cx + 130, cy, 6);
      await m.down();
      for (let i = 1; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        await m.move(cx + 130 * Math.cos(a), cy + 80 * Math.sin(a), 1);
        await wait(22);
      }
      await wait(140);
      await m.up();
      await m.move(cx, 318, 6);
      await wait(700);
      for (const x of [283, 311, 225]) {
        await m.move(x, 352, 1);
        await m.down();
        await wait(60);
        await m.up();
        await m.move(cx, 318, 1);
        await wait(1300);
      }
    },
  },
  "highlight-wave": {
    // the stage is about the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * A drag across the middle note brings the palette up, cyan sends the wave
     * along it, pink sends it again from cyan, and the eraser runs it back to
     * the page's own tone, so the clip ends on the page it opened on.
     */
    async run({ page, m }) {
      const swatch = (name) =>
        page.locator(`[data-lab-demo] button[aria-label="${name}"]`);
      const away = async () => m.move(470, 312, 6);
      await wait(500);
      await m.move(224, 156, 6);
      await wait(250);
      await m.down();
      await m.move(426, 156, 16);
      await m.up();
      await wait(700);
      await m.press(swatch("cyan"));
      await wait(1500);
      await m.press(swatch("pink"));
      await wait(1500);
      await m.press(swatch("Remove highlight"));
      await away();
      // the eraser's wave plus the render that drops the mark, with room over
      // the screencast's own lag
      await wait(2200);
    },
  },
  abacus: {
    // an 8:5 window over the figure, above the stagger slider
    focus: [0, 58, 538, 336],
    /*
     * The pointer runs along the rod from the left post to the right one, so
     * the count climbs from 0 to 10 with the beads following in a train, comes
     * back to the middle, and leaves, which puts the rest pose back, so the
     * clip ends on the frame it opened on. The points are the rod projected
     * through the figure's own camera.
     */
    async run({ m }) {
      await wait(600);
      await m.move(115, 118, 6);
      await wait(500);
      await m.move(423, 272, 60);
      await wait(700);
      await m.move(269, 195, 16);
      await wait(800);
      await m.move(530, 40, 8);
      await wait(1300);
    },
  },
  "scratch-card": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * The pointer comes onto the card, which leans toward it, then scratches
     * along the three rows of symbols, back and forth, so every symbol comes
     * up and the card finishes as the hand lets go, which blows the shavings
     * off. A new card is drawn, so the clip ends on a fresh card and loops. The panel is measured rather than written
     * down, since its place comes off the card's width.
     */
    async run({ page, m }) {
      const p = await page.evaluate(() => {
        const demo = document
          .querySelector("[data-lab-demo]")
          .getBoundingClientRect();
        const b = document
          .querySelector("[data-lab-demo] .aspect-16\\/13")
          .getBoundingClientRect();
        return {
          x: b.x - demo.x,
          y: b.y - demo.y,
          w: b.width,
          h: b.height,
        };
      });
      const at = (u, v) => [p.x + u * p.w, p.y + v * p.h];
      await wait(500);
      await m.move(...at(0.85, 0.15), 10);
      await m.move(...at(0.2, 0.7), 14);
      await wait(200);
      await m.move(...at(0.06, 0.13), 8);
      await m.down();
      const rows = [0.13, 0.385, 0.64];
      for (let r = 0; r < rows.length; r++) {
        const right = r % 2 === 0;
        await m.move(...at(right ? 0.94 : 0.06, rows[r]), 24);
        if (r < rows.length - 1) {
          await m.move(...at(right ? 0.94 : 0.06, rows[r + 1]), 5);
        }
      }
      await m.up();
      await m.move(470, 320, 6);
      await wait(2600);
      // jump on and off, so the button's tooltip never opens over the card
      await m.move(515, 22, 1);
      await m.down();
      await wait(50);
      await m.up();
      await m.move(470, 320, 1);
      await wait(1400);
    },
  },
  "scribble-type": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    // the note writes itself once it is in view and dries about 12s later, so
    // the clip opens on the finished page, which is also the card's poster
    async prep({ page }) {
      await page.waitForTimeout(10500);
    },
    /*
     * One press on rewrite clears the page and the hand writes the same note
     * again, marks and all, so the clip ends on the page it opened on and
     * loops. The press jumps on and off, so the button's tooltip never opens.
     */
    async run({ m }) {
      await wait(500);
      await m.move(488, 315, 1);
      await m.down();
      await wait(50);
      await m.up();
      await m.move(300, 400, 1);
      await wait(12400);
    },
  },
  "smooth-caret": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * A click puts the caret in the second line, and then the keys walk it: to
     * the line's end, down a line, back by words, and to the end of the note,
     * where it types a few words and takes them back out. A click on the bare
     * stage blurs the field, so the clip ends on the unfocused note it opened
     * on and loops.
     */
    async run({ page, m }) {
      const key = async (k, ms = 550) => {
        await page.keyboard.press(k);
        await wait(ms);
      };
      await wait(500);
      await m.click(240, 152);
      await m.move(300, 300, 4);
      await wait(700);
      await key("Meta+ArrowRight", 700);
      await key("ArrowDown");
      await key("Alt+ArrowLeft", 380);
      await key("Alt+ArrowLeft", 380);
      await key("Alt+ArrowLeft", 600);
      await key("Meta+ArrowDown", 600);
      await page.keyboard.type(" Like this.", { delay: 90 });
      await wait(700);
      for (let i = 0; i < 11; i++) await key("Backspace", 55);
      await wait(600);
      await m.click(269, 300);
      await wait(900);
    },
  },
  "voice-orb": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * The pointer comes in from the right, which drags the fluid toward it,
     * and a quick pass over the orb stirs its surface. A tap pokes it. Then a
     * hold that moves listens and talks louder, and the release sends it, so
     * it thinks and answers. The pointer leaves and the clip ends on the idle
     * orb it opened on, so it loops.
     */
    async run({ m }) {
      await wait(600);
      await m.move(470, 150, 10);
      await wait(500);
      await m.move(330, 120, 4);
      await m.move(200, 170, 4);
      await wait(400);
      await m.move(290, 130, 3);
      await m.down();
      await wait(50);
      await m.up();
      await wait(700);
      await m.move(269, 141, 3);
      await m.down();
      await wait(500);
      for (let i = 0; i < 14; i++) {
        await m.move(269 + Math.sin(i * 1.3) * 40, 141 + Math.cos(i) * 26, 2);
        await wait(45);
      }
      await wait(300);
      await m.up();
      await m.move(500, 300, 8);
      await wait(6400);
    },
  },
  "dot-island": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * A press opens the island, and the pointer runs down the menu and back,
     * so each row's icon plays as the pointer crosses it. Record sends the
     * record icon into the red dot and the timer runs to three. A press stops
     * it, delete carries the bin into the pill, and the island folds back to
     * the loader it opened on, so the clip loops. The rows are found by their
     * names, since their place is worked out from the stage.
     */
    async run({ page }) {
      const at = async (name) => {
        const b = await page
          .locator(`[data-lab-demo] button[aria-label="${name}"]`)
          .boundingBox();
        return [b.x + b.width / 2, b.y + b.height / 2];
      };
      const press = async (name) => {
        const [x, y] = await at(name);
        await page.mouse.move(x, y, { steps: 6 });
        await page.mouse.down();
        await wait(50);
        await page.mouse.up();
      };
      await wait(700);
      await press("Open the recorder");
      await wait(900);
      let [x, y] = await at("Screenshot");
      await page.mouse.move(x - 40, y, { steps: 8 });
      await wait(900);
      [x, y] = await at("Record");
      await page.mouse.move(x - 40, y, { steps: 8 });
      await wait(800);
      await press("Record");
      await wait(3300);
      await press("Stop recording");
      await wait(900);
      [x, y] = await at("Delete recording");
      await page.mouse.move(x - 40, y, { steps: 8 });
      await wait(700);
      await press("Delete recording");
      await page.mouse.move(x - 40, y + 120, { steps: 6 });
      await wait(2600);
    },
  },
  "home-hub": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    // a `wide` lab, and the gesture is written in shares of the demo
    focus: [0, 0, 864, 540],
    /*
     * The clip opens on the arc, which is the card's poster, then replays
     * the reveal: one hub in profile turns to face the reader while the view
     * closes in, and the others fan out from behind it. A drag turns the
     * table one seat to the call, and a press on the hub right of the front
     * brings the clock back, so the clip ends where it began and loops. The
     * replay press jumps on and off, so its tooltip never opens over the demo.
     *
     * `prep` waits out the first opening, which plays when the demo comes
     * into view, so the poster is the arc and not a frame of the reveal.
     */
    async prep() {
      await wait(5600);
    },
    async run({ page }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const at = (fx, fy) => [
        demo.x + demo.width * fx,
        demo.y + demo.height * fy,
      ];
      const replay = await page
        .locator('[data-lab-demo] button[aria-label="Replay the reveal"]')
        .boundingBox();
      await wait(600);
      await page.mouse.move(replay.x + 16, replay.y + 16);
      await page.mouse.down();
      await wait(40);
      await page.mouse.up();
      await page.mouse.move(...at(0.5, 0.95));
      await wait(5400);
      await page.mouse.move(...at(0.35, 0.45), { steps: 4 });
      await page.mouse.down();
      await page.mouse.move(...at(0.62, 0.45), { steps: 30 });
      // held still before the release, so the drag lands where it stopped
      // rather than throwing on a seat further
      await wait(250);
      await page.mouse.up();
      await page.mouse.move(...at(0.5, 0.95), { steps: 6 });
      await wait(1300);
      await page.mouse.move(...at(0.72, 0.45), { steps: 8 });
      await page.mouse.down();
      await wait(50);
      await page.mouse.up();
      await page.mouse.move(...at(0.5, 0.95), { steps: 6 });
      await wait(1600);
    },
  },
  "text-reveal": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * The reference plays first, then the shutter, the decode, the weight
     * wave and the dot cloud, each from the picker under the copy. The clip
     * ends on the dot cloud's finished type, which is the frame it opens on,
     * so it loops. Every press jumps on and off its pill, so no tooltip opens
     * over the copy.
     *
     * `prep` waits out the first reveal, which plays when the demo comes
     * into view, so the poster is the finished type.
     */
    async prep() {
      await wait(2000);
    },
    async run({ page }) {
      const press = async (name) => {
        const box = await page
          .locator(`[data-lab-demo] button[aria-label="${name}"]`)
          .boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await wait(40);
        await page.mouse.up();
        await page.mouse.move(box.x + box.width / 2, box.y - 400);
      };
      await wait(500);
      await press("Replay the reveal");
      await wait(1900);
      await press("Next pattern");
      await wait(2400);
      await press("Next pattern");
      await wait(60);
      await press("Next pattern");
      await wait(2200);
      await press("Next pattern");
      await wait(2700);
      await press("Next pattern");
      await wait(2900);
    },
  },
  "drop-zone": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * A file the card refuses is dragged over it first, so the folder shakes
     * and the edge goes red. Three files it takes are then dragged in from the
     * stage's corner with a real `DataTransfer`: the edge marches, the flap
     * falls open, the sheets fall in, rise out as the edge traces round the
     * card, and a check draws. The card resets itself after that, so the clip
     * ends on the empty card it opens on and loops.
     */
    async run({ page }) {
      await page.evaluate(async () => {
        const c = document.createElement("canvas");
        c.width = 480;
        c.height = 320;
        const ctx = c.getContext("2d");
        const g = ctx.createLinearGradient(0, 0, 0, 320);
        g.addColorStop(0, "#2b2f6b");
        g.addColorStop(1, "#f6c28b");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 480, 320);
        const png = await new Promise((r) => c.toBlob(r, "image/png"));
        const good = new DataTransfer();
        good.items.add(
          new File([png], "evening-swim.png", {
            type: "image/png",
            lastModified: 3,
          }),
        );
        good.items.add(
          new File([new Uint8Array(1_900_000)], "lease-signed.pdf", {
            type: "application/pdf",
            lastModified: 3,
          }),
        );
        good.items.add(
          new File([new Uint8Array(240_000)], "payroll-oct.csv", {
            type: "text/csv",
            lastModified: 3,
          }),
        );
        const bad = new DataTransfer();
        bad.items.add(
          new File([new Uint8Array(4000)], "installer.dmg", {
            type: "application/x-apple-diskimage",
            lastModified: 3,
          }),
        );
        window.__good = good;
        window.__bad = bad;
      });
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const card = await page
        .locator("[data-lab-demo] button[aria-describedby]")
        .boundingBox();
      const fire = (type, x, y, which) =>
        page.evaluate(
          ([type, x, y, which]) => {
            const el = document.elementFromPoint(x, y) ?? document.body;
            el.dispatchEvent(
              new DragEvent(type, {
                bubbles: true,
                cancelable: true,
                clientX: x,
                clientY: y,
                dataTransfer: window[which],
              }),
            );
          },
          [type, x, y, which],
        );
      const glide = async (from, to, which, steps) => {
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const e = 1 - (1 - t) ** 2;
          await fire(
            "dragover",
            from[0] + (to[0] - from[0]) * e,
            from[1] + (to[1] - from[1]) * e - Math.sin(t * Math.PI) * 30,
            which,
          );
          await wait(30);
        }
      };
      const corner = [demo.x + 24, demo.y + demo.height - 30];
      const middle = [card.x + card.width / 2, card.y + card.height * 0.45];
      await wait(500);
      await fire("dragenter", ...corner, "__bad");
      await glide(corner, middle, "__bad", 24);
      for (let i = 0; i < 18; i++) {
        await fire("dragover", middle[0] + i * 0.3, middle[1], "__bad");
        await wait(40);
      }
      await glide(middle, corner, "__bad", 16);
      await wait(200);
      await glide(corner, middle, "__good", 28);
      for (let i = 0; i < 14; i++) {
        await fire("dragover", middle[0] + i * 0.3, middle[1], "__good");
        await wait(40);
      }
      await fire("drop", middle[0] + 4, middle[1], "__good");
      // the upload, the check, and the card resetting itself
      await wait(8600);
    },
  },
  "hold-confirm": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * A tap first, which shakes the button and asks for a hold. Then a hold
     * from the left that is let go early, so the ink drains back, and a full
     * hold from the right, so the button swells, the lid flies off to the left
     * and lands, and the ink drains back into the press. The button puts
     * itself back, so the clip ends on the frame it opens on and loops. Every press jumps on and off, since the screencast captures no
     * cursor and an approach costs nothing.
     */
    async run({ page, m }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const b = await page.locator("[data-lab-demo] button").boundingBox();
      const at = (f) => [
        b.x - demo.x + b.width * f,
        b.y - demo.y + b.height / 2,
      ];
      const hold = async (f, ms) => {
        await m.move(...at(f));
        await m.down();
        await wait(ms);
        await m.up();
      };
      await wait(600);
      await hold(0.5, 70);
      await wait(1500);
      await hold(0.22, 640);
      await wait(800);
      await hold(0.72, 1350);
      await m.move(at(0.5)[0], 320);
      await wait(2400);
    },
  },
  "swipe-row": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * A short swipe opens the second row and a tap closes it. A long swipe
     * deletes the first, and the undo brings it back from the side it left
     * by. A full swipe right marks the third unread, and a tap opens it, which
     * reads it again. So every row ends as it began and the clip loops.
     */
    async run({ page, m }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const at = async (id, f) => {
        const r = await page.locator(`[data-row="${id}"]`).boundingBox();
        return [r.x - demo.x + r.width * f, r.y - demo.y + r.height / 2];
      };
      const swipe = async (id, from, by, ms) => {
        const [x, y] = await at(id, from);
        await m.move(x, y);
        await m.down();
        const steps = Math.round(ms / 16);
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          await m.move(x + by * (1 - (1 - t) ** 2), y);
          await wait(16);
        }
        await m.up();
      };
      const tap = async (id, f) => {
        const [x, y] = await at(id, f);
        await m.move(x, y);
        await m.down();
        await wait(60);
        await m.up();
      };
      await wait(600);
      await swipe("studio", 0.8, -110, 260);
      await wait(900);
      await tap("studio", 0.3);
      await wait(700);
      await swipe("maya", 0.9, -330, 420);
      await wait(1100);
      await page.getByRole("button", { name: "Undo" }).dispatchEvent("click");
      await wait(900);
      await swipe("jonah", 0.1, 290, 380);
      await wait(900);
      await tap("jonah", 0.5);
      await wait(900);
    },
  },
  "pull-refresh": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * A short pull that stops under the line, so the ticks draw part way and
     * the list springs back. Then a full pull past it, so the spinner turns,
     * the list rests open while it spins, and the new prices land in a wave
     * down the watchlist. Then a scrub along the first sparkline and back,
     * and three taps on a pill, which run every pill through price change and
     * market cap and back to percent, so the clip ends in the mode it began.
     */
    async run({ page, m }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const list = await page.locator("[data-lab-demo] ul").boundingBox();
      const x = list.x - demo.x + list.width / 2;
      const y = list.y - demo.y + 40;
      const pull = async (by, ms) => {
        await m.move(x, y);
        await m.down();
        const steps = Math.round(ms / 16);
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          await m.move(x, y + by * (1 - (1 - t) ** 2));
          await wait(16);
        }
        await m.up();
      };
      await wait(600);
      await pull(70, 420);
      await wait(900);
      await pull(170, 520);
      await wait(2600);
      const spark = await page
        .locator('[data-lab-demo] [role="slider"]')
        .first()
        .boundingBox();
      const sy = spark.y - demo.y + spark.height / 2;
      const sx0 = spark.x - demo.x + spark.width - 8;
      await m.move(sx0, sy);
      await m.down();
      for (let i = 1; i <= 30; i++) {
        const t = i / 30;
        await m.move(sx0 - Math.sin(t * Math.PI) * (spark.width - 16), sy);
        await wait(28);
      }
      await m.up();
      await wait(600);
      const pillBox = await page
        .locator("[data-lab-demo] li button")
        .first()
        .boundingBox();
      const px = pillBox.x - demo.x + pillBox.width / 2;
      const py = pillBox.y - demo.y + pillBox.height / 2;
      for (let i = 0; i < 3; i++) {
        await m.move(px, py);
        await m.down();
        await wait(50);
        await m.up();
        await m.move(px, py + 60);
        await wait(900);
      }
    },
  },
  "wheel-picker": {
    // the card and its readout at the card's 8:5, since the stage is taller
    focus: [0, 32, 538, 336],
    /*
     * A flick of the minutes that coasts and lands with a click, then the
     * hour turned slowly up past 11 and 12, so AM turns to PM on its own.
     * Both are taken back to 7:30 AM by drags that stop before they let go,
     * so they land exactly and the clip ends on the frame it opens on.
     */
    async run({ page, m }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const cols = page.locator("[data-lab-demo] [role=spinbutton]");
      const centre = async (i) => {
        const b = await cols.nth(i).boundingBox();
        return [b.x - demo.x + b.width / 2, b.y - demo.y + b.height / 2];
      };
      const value = async (i) =>
        Number(await cols.nth(i).getAttribute("aria-valuenow"));
      // a drag of `rows`, up when positive, that holds still before the lift
      const drag = async (i, rows, steps) => {
        const [x, y] = await centre(i);
        const half = (rows * 44) / 2;
        await m.move(x, y + half);
        await m.down();
        for (let k = 1; k <= steps; k++) {
          await m.move(x, y + half - (rows * 44 * k) / steps);
          await wait(16);
        }
        await wait(140);
        await m.up();
      };
      await wait(600);
      // the flick: fast, and let go while still moving
      const [mx, my] = await centre(1);
      await m.move(mx, my + 80);
      await m.down();
      for (let k = 1; k <= 8; k++) {
        await m.move(mx, my + 80 - k * 22);
        await wait(12);
      }
      await m.up();
      await wait(1500);
      await drag(0, 5, 34);
      await wait(900);
      // back to 30 minutes, five rows at a time
      let left = (await value(1)) - 30;
      while (left !== 0) {
        const step = Math.max(-5, Math.min(5, left));
        await drag(1, -step, 18);
        left -= step;
        await wait(250);
      }
      await wait(400);
      await drag(0, -5, 34);
      await wait(1000);
    },
  },
  "volume-slider": {
    // the slab and its stretch room at the card's 8:5
    focus: [0, 32, 538, 336],
    /*
     * The slider dragged up past the top, held so the slab stretches, and let
     * go so it springs back. Then down to silence, where the slash draws on,
     * and past the bottom. Last, up by exactly nine sixteenths of the slab,
     * which is the 56% it opens on, so the clip loops.
     */
    async run({ page, m }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const b = await page
        .getByRole("slider", { name: "Volume" })
        .boundingBox();
      const x = b.x - demo.x + b.width / 2;
      const y = b.y - demo.y + b.height / 2;
      const pull = async (dy, steps, hold) => {
        await m.move(x, y);
        await m.down();
        for (let k = 1; k <= steps; k++) {
          await m.move(x, y + (dy * k) / steps);
          await wait(16);
        }
        await wait(hold);
        await m.up();
      };
      await wait(600);
      await pull(-180, 40, 500);
      await wait(900);
      await pull(320, 60, 500);
      await wait(1000);
      // from silence, nine sixteenths of the 216px slab, held still
      await pull(-121.5, 40, 200);
      await wait(1000);
    },
  },
  "zoom-dial": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * A tap on the wide lens and one on 2x, then a hold on the pill that opens
     * the ruler and a slow scrub out to the moon, through the catch at 5x.
     * The ruler folds back on its own, and a tap on 1x ends the clip on the
     * frame it opens on, so it loops. Taps jump on and off, since the
     * screencast captures no cursor.
     */
    async run({ page, m }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const chips = page.locator("[data-lab-demo] [data-active]");
      const at = async (i) => {
        const b = await chips.nth(i).boundingBox();
        return [b.x - demo.x + b.width / 2, b.y - demo.y + b.height / 2];
      };
      const tap = async (i) => {
        const [x, y] = await at(i);
        await m.move(x, y);
        await m.down();
        await wait(50);
        await m.up();
      };
      await wait(600);
      await tap(0);
      await wait(1100);
      await tap(2);
      await wait(1100);
      const [x, y] = await at(2);
      await m.move(x, y);
      await m.down();
      await wait(320);
      for (let k = 1; k <= 60; k++) {
        await m.move(x - k * 4, y);
        await wait(22);
      }
      await wait(250);
      await m.up();
      await wait(2400);
      await tap(1);
      await wait(1200);
    },
  },
  "zipper-pouch": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * The tab pulled slowly to the middle, so the ticket peeks through the
     * gap, held, then pulled the rest of the way so the pencil rises too. The
     * release swings the tab. The ticket is taken hold of, pulled and let go,
     * so it springs home. A tap on the tab zips the pouch shut, which is the
     * frame the clip opens on, so it loops. Points are read off the drawing's
     * own transform, so a change to the geometry moves the gesture with it.
     */
    async run({ page, m }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const at = (x, y) =>
        page.evaluate(
          ([x, y, dx, dy]) => {
            const s = document.querySelector("[data-lab-demo] svg");
            const q = new DOMPoint(x, y).matrixTransform(s.getScreenCTM());
            return [q.x - dx, q.y - dy];
          },
          [x, y, demo.x, demo.y],
        );
      // the tab hangs 27 units under the track, which runs 72 to 328
      const [x0, y] = await at(72, 135);
      const [x1] = await at(328, 135);
      const pull = async (from, to, steps) => {
        for (let k = 1; k <= steps; k++) {
          await m.move(from + ((to - from) * k) / steps, y + 4);
          await wait(18);
        }
      };
      await wait(600);
      await m.move(x0, y);
      await m.down();
      await pull(x0, x0 + (x1 - x0) * 0.5, 50);
      await wait(700);
      await pull(x0 + (x1 - x0) * 0.5, x1 + 16, 40);
      await wait(500);
      await m.up();
      await wait(1300);
      // the ticket taken hold of and pulled up and to the side, then let go
      const [gx, gy] = await at(160, 96);
      await m.move(gx, gy);
      await wait(300);
      await m.down();
      for (let k = 1; k <= 24; k++) {
        await m.move(gx + k * 2, gy - k * 4);
        await wait(18);
      }
      await wait(400);
      await m.up();
      await m.move(gx + 120, gy + 140);
      await wait(1300);
      const [xe, ye] = await at(328, 135);
      await m.move(xe, ye);
      await m.down();
      await wait(50);
      await m.up();
      await wait(1600);
    },
  },
  "tear-calendar": {
    // the stage is taller than the card, and this band holds the nail and the
    // whole pad
    focus: [0, 32, 538, 336],
    /*
     * A careful pull to the right tears the page cleanly from its top left
     * corner, and the page is held up for a moment so it swings from the hand,
     * then let go so it flutters off. The next page is yanked down and to the
     * left, which tears it ragged and leaves a bite of it under the header.
     * Back to today puts the pad as it was, which is the frame the clip opens
     * on, so it loops. The button is pressed in one step so its tooltip never
     * opens over the demo.
     */
    async run({ page, m }) {
      const stage = await page
        .locator("[data-lab-demo] [data-over]")
        .boundingBox();
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const ox = stage.x - demo.x;
      const oy = stage.y - demo.y;
      const cx = ox + stage.width / 2;
      await wait(700);
      let x = cx + 36;
      let y = oy + 318;
      await m.move(x, y);
      await m.down();
      for (let k = 1; k <= 70; k++) {
        x += 2.3;
        y += 1.1;
        await m.move(x, y);
        await wait(20);
      }
      // the page comes away and hangs from the hand, which lifts it up beside
      // the calendar so it dangles in the frame
      const lift = { x: cx + 168 - x, y: oy + 120 - y };
      for (let k = 1; k <= 30; k++) {
        const e = 1 - (1 - k / 30) ** 2;
        await m.move(x + lift.x * e, y + lift.y * e);
        await wait(18);
      }
      x += lift.x;
      y += lift.y;
      await wait(900);
      for (let k = 1; k <= 6; k++) {
        await m.move(x + k * 10, y - k * 4);
        await wait(16);
      }
      await m.up();
      await wait(1900);
      // a yank, released as it goes
      x = cx + 34;
      y = oy + 312;
      await m.move(x, y);
      await m.down();
      for (let k = 1; k <= 7; k++) {
        await m.move(x - k * 26, y + k * 18);
        await wait(16);
      }
      await m.up();
      await m.move(ox + stage.width - 60, oy + 200);
      await wait(2400);
      const back = await page
        .getByRole("button", { name: "Back to today" })
        .boundingBox();
      await page.mouse.move(back.x + back.width / 2, back.y + back.height / 2);
      await m.down();
      await wait(50);
      await m.up();
      await m.move(ox + stage.width - 60, oy + 380);
      await wait(1400);
    },
  },
  "overengineered-button": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * A publish that succeeds. Then the corner is flipped to fails and the
     * next one fails, shakes and counts down to a retry with the line draining
     * round the pill. The corner is flipped back to succeeds during the
     * countdown, so the automatic retry lands green, and the button resets.
     * The clip ends on the frame it opens on and loops. Every press jumps on
     * and off, since the screencast captures no cursor and an approach costs
     * nothing.
     */
    async run({ page, m }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const centre = async (selector) => {
        const b = await page.locator(selector).first().boundingBox();
        return [b.x - demo.x + b.width / 2, b.y - demo.y + b.height / 2];
      };
      const tap = async (selector) => {
        const [x, y] = await centre(selector);
        await m.move(x, y);
        await m.down();
        await wait(50);
        await m.up();
        await m.move(x, 330);
      };
      const main = "[data-lab-demo] button";
      const flip = "[data-lab-demo] button[aria-label^='Next']";
      await wait(600);
      await tap(main);
      await wait(3700);
      await tap(flip);
      await wait(400);
      await tap(main);
      await wait(3300);
      await tap(flip);
      await wait(6800);
    },
  },
  "plucked-strings": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * A slow pull on the G3 string at its middle, held so the string is seen
     * bent round the hand, then let go. A pull on the G2 near the bridge,
     * which lights every harmonic bar. A strum down and a strum back up. Then
     * a finger rests on each string and rolls back off it, which damps it
     * without a sound, so the clip ends on still strings and loops. Each
     * string's height is read off its note label, which the component places
     * on the string, so a change to the layout cannot move the gesture off
     * the strings.
     */
    async run({ page, m }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const c = await page.locator("[data-lab-demo] canvas").boundingBox();
      const ox = c.x - demo.x;
      const oy = c.y - demo.y;
      const ys = [];
      for (let i = 0; i < 6; i++) {
        const b = await page
          .locator(`[data-lab-demo] [data-string="${i}"]`)
          .boundingBox();
        ys.push(b.y - demo.y + b.height / 2);
      }
      const gap = ys[1] - ys[0];
      const x0 = ox + c.width * 0.13;
      const x1 = ox + c.width * 0.89;
      const along = (p) => x0 + (x1 - x0) * p;
      const pull = async (i, p, steps, each) => {
        const x = along(p);
        await m.move(x, ys[i] - gap * 0.45);
        await m.down();
        for (let k = 1; k <= steps; k++) {
          await m.move(x, ys[i] - gap * 0.45 + (k * gap * 1.05) / steps);
          await wait(each);
        }
        await m.up();
      };
      const strum = async (from, to, p) => {
        await m.move(along(p), from);
        await m.down();
        for (let k = 1; k <= 14; k++) {
          await m.move(along(p) + k * 3, from + ((to - from) * k) / 14);
          await wait(16);
        }
        await m.up();
      };
      await wait(600);
      await pull(3, 0.5, 26, 34);
      await wait(1500);
      await pull(1, 0.9, 10, 20);
      await wait(1400);
      await strum(ys[0] - gap, ys[5] + gap, 0.62);
      await wait(1000);
      await strum(ys[5] + gap, ys[0] - gap, 0.66);
      await wait(1600);
      for (let i = 0; i < 6; i++) {
        const x = along(0.4);
        await m.move(x, ys[i] - 1);
        await m.down();
        await m.move(x, ys[i] + 2);
        await wait(30);
        await m.move(x, ys[i] - 3);
        await m.up();
        await wait(40);
      }
      await m.move(along(0.5), oy + c.height - 10);
      await wait(900);
    },
  },
  "bubble-wrap": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    // a `wide` lab, and the presses read the stage's own centres
    focus: [0, 0, 864, 540],
    /*
     * Three bubbles pressed one at a time, each held until it pops, one of
     * them a dud that hisses flat instead. Then a thumb comes down at the
     * start of a row and drags along it, popping the row. A press on the
     * corner control pulls the sheet off and slides a fresh one on, so the
     * clip ends on a full sheet and loops. Every bubble is placed off the
     * centres the component writes to its stage, so a change to the layout
     * cannot move a press off its bubble.
     */
    async run({ page, m }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const stage = page.locator("[data-lab-demo] [data-centres]");
      const sb = await stage.boundingBox();
      const centres = JSON.parse(await stage.getAttribute("data-centres"));
      const at = (i) => [
        sb.x - demo.x + centres[i][0],
        sb.y - demo.y + centres[i][1],
      ];
      const press = async (i, hold) => {
        const [x, y] = at(i);
        await m.move(x, y);
        await m.down();
        await wait(hold);
        await m.up();
      };
      await wait(600);
      await press(31, 260);
      await wait(500);
      await press(46, 320);
      await wait(500);
      await press(28, 600);
      await wait(700);
      const [x0, y0] = at(65);
      const [x1] = at(76);
      await m.move(x0, y0);
      await m.down();
      await wait(220);
      for (let k = 1; k <= 44; k++) {
        await m.move(x0 + ((x1 - x0) * k) / 44, y0);
        await wait(24);
      }
      await m.up();
      await wait(1100);
      const reset = await page
        .locator("[data-lab-demo] button[aria-label='New sheet']")
        .boundingBox();
      await m.move(
        reset.x - demo.x + reset.width / 2,
        reset.y - demo.y + reset.height / 2,
      );
      await m.down();
      await wait(50);
      await m.up();
      await m.move(20, 20);
      await wait(1500);
    },
  },
  "tab-strip": {
    focus: [0, 0, 538, 336],
    /*
     * Three closes in a row with the pointer parked on one close button, so
     * each next tab slides its own under it. The pointer leaves and the tabs
     * grow back to fill the strip, then three reopens put every tab back where
     * it was, each spinning before its icon arrives. A press on Blogs brings it
     * to the front, it is dragged two places right and back, and a rest on
     * Lab opens its hover card, so the clip loops.
     * Presses jump on and off their target, so no tooltip opens.
     */
    async run({ page, m }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const centre = async (sel) => {
        const r = await page.locator(sel).first().boundingBox();
        return [r.x - demo.x + r.width / 2, r.y - demo.y + r.height / 2];
      };
      const tap = async (xy) => {
        await m.move(...xy);
        await m.down();
        await wait(70);
        await m.up();
      };
      await wait(400);
      const tab = await centre("[data-tab]:nth-child(2)");
      await m.move(tab[0] - 20, tab[1]);
      await wait(350);
      const close = await centre("[data-tab]:nth-child(2) [data-close]");
      await m.move(...close);
      await wait(350);
      for (let i = 0; i < 3; i++) {
        await m.down();
        await wait(70);
        await m.up();
        await wait(450);
      }
      await m.move(close[0], close[1] + 200, 12);
      await wait(800);
      const reopen = await centre("[data-reopen]");
      for (let i = 0; i < 3; i++) {
        await tap(reopen);
        await m.move(reopen[0], reopen[1] + 120);
        await wait(450);
      }
      const blogs = await centre('[aria-label="Blogs"]');
      await tap(blogs);
      await wait(300);
      // Blogs is dragged two places right and back, so the order ends as it began
      const w = (await page.locator("[data-tab]").first().boundingBox()).width;
      await m.down();
      await m.move(blogs[0] + w * 2, blogs[1], 24);
      await wait(250);
      await m.up();
      await wait(450);
      await m.down();
      await m.move(blogs[0], blogs[1], 24);
      await wait(250);
      await m.up();
      await wait(400);
      // a rest on Lab opens its hover card
      const lab = await centre('[aria-label="Lab"]');
      await m.move(lab[0], lab[1], 10);
      await wait(1100);
      await m.move(270, 320);
      await wait(600);
    },
  },
  omnibox: {
    // the top of the stage at the card's 8:5, which holds the bar and a full list
    focus: [0, 0, 538, 336],
    /*
     * A click selects the address, and lab/t completes to tab-strip. Two more
     * letters eat the completion, Backspace takes it away and a dash brings it
     * back. The arrows walk the list and return, and Enter loads the page. A
     * second visit types lab and goes back, so the clip loops.
     */
    async run({ page, m }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const r = await page.locator("[data-lab-demo] input").boundingBox();
      const bar = [r.x - demo.x + 60, r.y - demo.y + r.height / 2];
      const key = async (k, after = 170) => {
        await page.keyboard.press(k);
        await wait(after);
      };
      const type = async (text) => {
        for (const c of text) await key(c, 150);
      };
      const click = async () => {
        await m.move(...bar);
        await m.down();
        await wait(60);
        await m.up();
        await m.move(bar[0] + 300, bar[1] + 260);
        await wait(450);
      };
      await wait(400);
      await click();
      await type("lab/t");
      await wait(500);
      await type("ab");
      await wait(400);
      await key("Backspace", 500);
      await type("-");
      await wait(400);
      await key("ArrowDown", 380);
      await key("ArrowDown", 380);
      await key("ArrowUp", 380);
      await key("ArrowUp", 600);
      await key("Enter", 1300);
      await click();
      await type("lab");
      await wait(500);
      await key("Enter", 1300);
    },
  },
  "find-bar": {
    // the top of the stage at the card's 8:5, which holds the bar and the page
    focus: [0, 0, 538, 336],
    /*
     * The bar opens on cafe. Typing light lights every match, Enter walks them
     * down the page and Shift+Enter steps back. Typing cardamom opens the shut
     * notebook at the foot, since its one match is folded inside it. Typing
     * cafe again lands on the first match, a click on the page leaves the
     * field, and the notebook is shut out of view, which is the frame the clip
     * opens on.
     */
    async run({ page, m }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const r = await page.locator("[data-lab-demo] input").boundingBox();
      const field = [r.x - demo.x + 40, r.y - demo.y + r.height / 2];
      const key = async (k, after = 170) => {
        await page.keyboard.press(k);
        await wait(after);
      };
      const status = () =>
        page.locator("[data-lab-demo] [role=status]").textContent();
      await wait(500);
      await m.move(...field);
      await m.down();
      await wait(60);
      await m.up();
      await page.keyboard.press("ControlOrMeta+a");
      await wait(300);
      for (const c of "light") await key(c, 150);
      await wait(600);
      for (let i = 0; i < 4; i++) await key("Enter", 650);
      await key("Shift+Enter", 800);
      await page.keyboard.press("ControlOrMeta+a");
      for (const c of "cardamom") await key(c, 110);
      await wait(1400);
      await page.keyboard.press("ControlOrMeta+a");
      for (const c of "cafe") await key(c, 150);
      await wait(500);
      for (let i = 0; i < 8 && (await status()) !== "Match 1 of 6"; i++) {
        await key("Enter", 650);
      }
      await wait(400);
      await m.move(200, 300);
      await m.down();
      await wait(60);
      await m.up();
      // the notebook is far below the view, so shutting it shows nothing but
      // the rail's thumb, and the clip ends on the page it opens on
      await page.evaluate(() => {
        const d = document.querySelector("[data-lab-demo] details");
        if (d) d.open = false;
      });
      await wait(800);
    },
  },
  "reader-mode": {
    // the top of the stage at the card's 8:5, which holds the bar and the page
    // a `wide` lab, and the presses read their buttons off the page
    focus: [0, 0, 864, 540],
    /*
     * A slow scroll down to the keeper's ledger, then reader mode, so the
     * clutter leaves and the paragraph on the reading line holds still. The
     * text goes a size up and sepia, then reader mode goes off, which closes the panel, and the page
     * scrolls back to the top, which is the frame the clip opens on. Every
     * press jumps on and off its button, so no tooltip opens.
     */
    async run({ page, m }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const at = async (name) => {
        const r = await page.getByRole("button", { name }).boundingBox();
        return [r.x - demo.x + r.width / 2, r.y - demo.y + r.height / 2];
      };
      const press = async (name, after) => {
        const p = await at(name);
        await m.move(...p);
        await m.down();
        await wait(50);
        await m.up();
        await m.move(200, 260);
        await wait(after);
      };
      const area = await page.locator("[data-lab-demo] section").boundingBox();
      const cx = area.x - demo.x + area.width / 2;
      const cy = area.y - demo.y + area.height / 2;
      await wait(500);
      await m.move(cx, cy);
      for (let i = 0; i < 50; i++) {
        await page.mouse.wheel(0, 10);
        await wait(24);
      }
      await wait(600);
      await press("Reader mode", 1500);
      await press("Reader settings", 500);
      await press("Larger text", 900);
      await page.getByLabel("Sepia").check({ force: true });
      await wait(1100);
      // a press outside the panel closes it. Escape would hand focus back to
      // the settings button, and focus opens its tooltip over the clip
      await press("Reader mode", 1300);
      await m.move(cx, cy);
      for (let i = 0; i < 40; i++) {
        await page.mouse.wheel(0, -16);
        await wait(24);
      }
      await wait(800);
    },
  },
  "swipe-back": {
    // the top of the stage at the card's 8:5, which holds the bar and the page
    focus: [0, 0, 538, 336],
    /*
     * One page back in each gesture: a Safari trackpad swipe, then a Chrome
     * drag with its arrow, then an Android drag that shrinks the page into a
     * card. A hold on Forward opens the history and the hand lets go on the
     * last page, so the window slides through every page between. A last
     * press on the mode pill puts it back on Safari, so the clip ends on the
     * frame it opens on and loops. The pill is under the crop and its presses
     * jump on and off, so no tooltip opens.
     */
    async run({ page, m }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const centre = async (locator) => {
        const r = await locator.boundingBox();
        return [r.x - demo.x + r.width / 2, r.y - demo.y + r.height / 2];
      };
      const area = await centre(page.locator("[data-lab-demo] section").last());
      const pill = await centre(page.getByRole("button", { name: /^Gesture/ }));
      const mode = async () => {
        await m.move(...pill);
        await m.down();
        await wait(60);
        await m.up();
        await m.move(area[0], area[1]);
        await wait(500);
      };
      const drag = async (after) => {
        const [x, y] = [area[0] - 170, area[1] + 20];
        await m.move(x, y);
        await m.down();
        for (let i = 1; i <= 24; i++) {
          const t = 1 - (1 - i / 24) ** 2;
          await m.move(x + 240 * t, y - 30 * t);
          await wait(16);
        }
        await wait(260);
        await m.up();
        await wait(after);
      };
      await m.move(area[0], area[1]);
      await wait(500);
      for (let i = 0; i < 22; i++) {
        await page.mouse.wheel(-12, 0);
        await wait(16);
      }
      await wait(1100);
      await mode();
      await drag(1000);
      await mode();
      await drag(1100);
      const fwd = await centre(page.getByRole("button", { name: "Forward" }));
      await m.move(...fwd);
      await m.down();
      await wait(700);
      const last = await centre(page.locator("[role=menuitem]").last());
      for (let i = 1; i <= 14; i++) {
        const t = i / 14;
        await m.move(
          fwd[0] + (last[0] - fwd[0]) * t,
          fwd[1] + (last[1] - fwd[1]) * t,
        );
        await wait(16);
      }
      await wait(240);
      await m.up();
      await m.move(area[0], area[1] + 40);
      await wait(1700);
      await mode();
      await wait(400);
    },
  },
  "browser-toolbar": {
    focus: [0, 0, 538, 336],
    /*
     * Back twice, so the arrows echo, forward twice to the page it opens on,
     * then reload through its stop. A star on and off leaves the frame it
     * opens on, so the clip loops. Hovers stay under the tooltip's 500ms.
     */
    async run({ page, m }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const at = async (name) => {
        const r = await page.locator(`[data-tool="${name}"]`).boundingBox();
        return [r.x - demo.x + r.width / 2, r.y - demo.y + r.height / 2];
      };
      const press = async (name, hold = 130) => {
        await m.move(...(await at(name)));
        await wait(260);
        await m.down();
        await wait(hold);
        await m.up();
        await wait(420);
      };
      await wait(400);
      await press("back");
      await press("back");
      await press("forward");
      await press("forward");
      await press("reload", 200);
      await m.move(500, 300);
      await wait(1300);
      await press("star");
      await press("star");
      await m.move(500, 300);
      await wait(500);
    },
  },
  "haptic-menu": {
    // a band of the stage at the card's 8:5, since the stage is taller
    focus: [0, 32, 538, 336],
    /*
     * A hold on the lemons and a slide onto Favourite, so the photo lifts and
     * the album blurs. A hold on the road and a slide onto Delete, then a tap
     * on the confirmation, so the grid closes up. Restore brings it back, and
     * a last hold takes the lemons out of favourites, so the clip ends on the
     * frame it opens on and loops. Restore is pressed in one step, so its
     * tooltip never opens.
     */
    async run({ page, m }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const centre = async (sel) => {
        const r = await page.locator(`[data-lab-demo] ${sel}`).boundingBox();
        return [r.x - demo.x + r.width / 2, r.y - demo.y + r.height / 2];
      };
      const glide = async ([x0, y0], [x1, y1], ms) => {
        const steps = Math.round(ms / 16);
        for (let i = 1; i <= steps; i++) {
          const t = 1 - (1 - i / steps) ** 2;
          await m.move(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
          await wait(16);
        }
      };
      const holdTo = async (tile, item) => {
        const from = await centre(`[data-tile="${tile}"]`);
        await m.move(...from);
        await m.down();
        await wait(650);
        await glide(from, await centre(`[data-item="${item}"]`), 380);
        await wait(250);
        await m.up();
      };
      const tap = async (sel) => {
        const at = await centre(sel);
        await m.move(...at);
        await m.down();
        await wait(60);
        await m.up();
      };
      await wait(600);
      await holdTo("lemons", 0);
      await m.move(20, 380);
      await wait(1100);
      await holdTo("road", 3);
      await wait(700);
      await tap('[data-item="0"]');
      await m.move(20, 380);
      await wait(1200);
      await tap('[aria-label="Restore photos"]');
      await m.move(20, 380);
      await wait(1000);
      await holdTo("lemons", 0);
      await m.move(20, 380);
      await wait(1200);
    },
  },
  "sheet-detents": {
    // a band of the stage at the card's 8:5, from just above the full sheet's
    // top to just past the peek, since the stage is taller than that
    focus: [0, 44, 538, 336],
    /*
     * One drag from the list at half: the sheet rises to full, then the same
     * drag scrolls the list. A slow drag back down scrolls the list to its top
     * and then pulls the sheet down to the peek. A tap on the grabber brings it
     * back to half, a favourite pans the map to its pin, and the location
     * button pans it home, so the clip ends on the frame it opens on and loops.
     * The location button is pressed in one step so its tooltip never opens.
     */
    async run({ page, m }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const rel = (b, fx, fy) => [
        b.x - demo.x + b.width * fx,
        b.y - demo.y + b.height * fy,
      ];
      const drag = async (x, y, dy, ms) => {
        await m.move(x, y);
        await m.down();
        const steps = Math.round(ms / 16);
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          await m.move(x, y + dy * (0.5 - Math.cos(Math.PI * t) / 2));
          await wait(16);
        }
        await wait(90);
        await m.up();
      };
      const press = async (x, y) => {
        await m.move(x, y);
        await m.down();
        await wait(50);
        await m.up();
      };
      await wait(700);
      const sheet = await page
        .locator("[data-lab-demo] [data-sheet]")
        .boundingBox();
      const [sx, sy] = rel(sheet, 0.5, 0);
      await drag(sx, sy + 150, -380, 1100);
      await wait(900);
      await drag(sx, sy - 30, 470, 1200);
      await wait(900);
      const grab = await page
        .getByRole("slider", { name: "Sheet height" })
        .boundingBox();
      await press(...rel(grab, 0.5, 0.5));
      await wait(1100);
      const fav = await page
        .locator('[data-lab-demo] section[aria-label="Favourites"] button')
        .nth(2)
        .boundingBox();
      await press(...rel(fav, 0.5, 0.4));
      await m.move(sx, sy + 140);
      await wait(1400);
      const home = await page
        .getByRole("button", { name: "Show my location" })
        .boundingBox();
      await press(...rel(home, 0.5, 0.5));
      await m.move(sx, sy + 140);
      await wait(1300);
    },
  },
  "reading-depth": {
    // the page's middle at the card's 8:5, since the stage is taller than
    // that and the text in the band is what the clip is about
    focus: [0, 72, 538, 336],
    /*
     * A slow scroll down the page, so lines arrive faint at the foot and
     * recede at the head. A tap on a tick in the margin jumps ahead, and a
     * scroll back up to the top ends the clip on the frame it opens on, so it
     * loops.
     */
    async run({ page, m }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const area = await page.locator("[data-lab-demo] section").boundingBox();
      const cx = area.x - demo.x + area.width / 2;
      const cy = area.y - demo.y + area.height / 2;
      await wait(600);
      await m.move(cx, cy);
      for (let i = 0; i < 90; i++) {
        await page.mouse.wheel(0, 4);
        await wait(24);
      }
      await wait(700);
      const tick = await page
        .getByRole("button", { name: "Go to paragraph 5" })
        .boundingBox();
      await m.move(
        tick.x - demo.x + tick.width / 2,
        tick.y - demo.y + tick.height / 2,
      );
      await m.down();
      await wait(50);
      await m.up();
      await wait(1400);
      await m.move(cx, cy);
      for (let i = 0; i < 60; i++) {
        await page.mouse.wheel(0, -14);
        await wait(24);
      }
      await wait(900);
    },
  },
  loupe: {
    // the stage is the card's own 8:5, so the clip is the whole demo
    // a `wide` lab, and the gesture already scales off the demo's box
    focus: [0, 0, 864, 540],
    /*
     * The glass is picked up off the note it rests on and carried down
     * across the station and the sound to the title block, where it is
     * raised two steps and lowered again, then carried home. So the clip
     * ends on the frame it opens on and loops. The pill presses jump on and
     * off, so neither tooltip opens over the map.
     *
     * `prep` waits out the glass's first arrival, so the poster is the glass
     * at rest on the map rather than sliding in from the corner.
     */
    async prep() {
      await wait(1800);
    },
    async run({ page }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      // the lab column's stage is the map's own design space, 538 by 336
      const at = (x, y) => [
        demo.x + (x * demo.width) / 538,
        demo.y + (y * demo.height) / 336,
      ];
      const press = async (name) => {
        const b = await page
          .locator(`[data-lab-demo] button[aria-label="${name}"]`)
          .boundingBox();
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await page.mouse.down();
        await wait(40);
        await page.mouse.up();
        await page.mouse.move(...at(470, 330));
      };
      await wait(500);
      await page.mouse.move(...at(401, 136));
      await page.mouse.down();
      await page.mouse.move(...at(330, 200), { steps: 40 });
      await page.mouse.move(...at(240, 220), { steps: 30 });
      await page.mouse.move(...at(98, 278), { steps: 50 });
      await wait(250);
      await page.mouse.up();
      await page.mouse.move(...at(470, 330), { steps: 4 });
      await wait(500);
      await press("Raise the glass");
      await wait(450);
      await press("Raise the glass");
      await wait(1100);
      await press("Lower the glass");
      await wait(450);
      await press("Lower the glass");
      await wait(700);
      await page.mouse.move(...at(98, 278), { steps: 4 });
      await page.mouse.down();
      await page.mouse.move(...at(260, 170), { steps: 50 });
      await page.mouse.move(...at(401, 136), { steps: 40 });
      await wait(250);
      await page.mouse.up();
      await page.mouse.move(...at(470, 330), { steps: 4 });
      await wait(900);
    },
  },
  "scrub-number": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * "this" is picked on its own and scrubbed lighter, holding at semibold
     * and medium on the way down. Both words are then picked, so weight reads
     * mixed, and size is thrown: a quick flick and a release, after which it
     * coasts up on its own. Three undos put everything back, and both words
     * end selected as they began, so the clip loops. Every press lands at
     * once, since a pointer resting on an icon for 500ms opens its tooltip.
     */
    async run({ page }) {
      const at = async (selector) => {
        const b = await page.locator(selector).boundingBox();
        return [b.x + b.width / 2, b.y + b.height / 2];
      };
      const tap = async (selector, modifiers = []) => {
        const [x, y] = await at(selector);
        for (const k of modifiers) await page.keyboard.down(k);
        await page.mouse.move(x, y);
        await page.mouse.down();
        await wait(50);
        await page.mouse.up();
        for (const k of modifiers) await page.keyboard.up(k);
      };
      await wait(600);
      await tap('[data-lab-demo] button:has-text("this")');
      await wait(400);
      let [x, y] = await at('[data-lab-demo] [data-key="weight"] label');
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let i = 1; i <= 120; i++) {
        await page.mouse.move(x - i, y);
        await wait(12);
      }
      await wait(250);
      await page.mouse.up();
      await page.mouse.move(x - 120, y - 140);
      await wait(500);
      await tap('[data-lab-demo] button:has-text("Scrub")', ["Shift"]);
      await wait(600);
      [x, y] = await at('[data-lab-demo] [data-key="size"] label');
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) {
        await page.mouse.move(x + i * 9, y);
        await wait(16);
      }
      await page.mouse.up();
      await page.mouse.move(x + 72, y - 140);
      await wait(1400);
      for (let i = 0; i < 2; i++) {
        await page.keyboard.press("Meta+z");
        await wait(700);
      }
      await wait(700);
    },
  },
  condensation: {
    // a `wide` lab, so the stage is 864 by 540, the card's own 8:5
    focus: [0, 0, 864, 540],
    /*
     * Three wipes across the middle of the glass, then Space held over the
     * stage, which breathes the pane back over, and the pointer leaves so the
     * drawn ring fades. So the clip ends on the fogged pane it opens on and
     * loops, give or take a drop still running.
     *
     * `prep` waits out the glass fogging over the first time it is seen, so
     * the poster is the fogged pane rather than a clear street.
     */
    async prep() {
      await wait(3000);
    },
    async run({ page }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      // the gesture is written against the column's 538 by 336 and scaled
      const at = (x, y) => [
        demo.x + (x * demo.width) / 538,
        demo.y + (y * demo.height) / 336,
      ];
      const wipe = async (path) => {
        await page.mouse.move(...at(...path[0]));
        await page.mouse.down();
        for (const point of path.slice(1)) {
          await page.mouse.move(...at(...point), { steps: 28 });
        }
        await page.mouse.up();
      };
      await page.mouse.move(...at(260, 150), { steps: 10 });
      await wait(400);
      await wipe([
        [140, 110],
        [400, 120],
        [170, 170],
        [390, 190],
      ]);
      await wait(500);
      await wipe([
        [200, 230],
        [340, 240],
      ]);
      await wait(1400);
      await page.mouse.move(...at(270, 170), { steps: 12 });
      await page.keyboard.down("Space");
      await wait(2600);
      await page.keyboard.up("Space");
      await page.mouse.move(...at(270, 360), { steps: 12 });
      await wait(900);
    },
  },
  "morphing-toolbar": {
    // a `wide` lab, so the stage is 864 by 540, the card's own 8:5
    focus: [0, 0, 864, 540],
    /*
     * A stroke with the pen the board opens on, then Pen to open its options
     * and red for a second stroke, Escape, Shapes for a rectangle, Escape,
     * and the eraser's Clear through its confirm. `P` then Escape puts the pen
     * back in front, so the clip ends on the frame it opens on and loops.
     * Every press jumps on and off its button, so no tooltip opens.
     */
    async run({ page }) {
      const board = await page.locator("[data-board]").boundingBox();
      // the gesture is written against the column's 538 by 336 and scaled
      const at = (x, y) => [
        board.x + (x * board.width) / 538,
        board.y + (y * board.height) / 336,
      ];
      const press = async (label) => {
        const b = await page
          .locator(`[data-on="true"] button[aria-label="${label}"]`)
          .first()
          .boundingBox();
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await page.mouse.down();
        await wait(40);
        await page.mouse.up();
        await page.mouse.move(...at(500, 40));
      };
      const pressText = async (text) => {
        const b = await page
          .locator(`[data-on="true"] button:text-is("${text}")`)
          .first()
          .boundingBox();
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await page.mouse.down();
        await wait(40);
        await page.mouse.up();
        await page.mouse.move(...at(500, 40));
      };
      const stroke = async (points) => {
        await page.mouse.move(...at(...points[0]));
        await page.mouse.down();
        for (const p of points.slice(1)) {
          await page.mouse.move(...at(...p), { steps: 14 });
        }
        await page.mouse.up();
      };
      await wait(500);
      await stroke([
        [70, 90],
        [130, 60],
        [190, 110],
        [250, 70],
      ]);
      await wait(300);
      await press("Pen");
      await wait(700);
      await press("Red");
      await wait(400);
      await stroke([
        [80, 150],
        [180, 140],
        [260, 160],
      ]);
      await wait(300);
      await page.keyboard.press("Escape");
      await wait(600);
      await press("Shapes");
      await wait(700);
      await stroke([
        [320, 60],
        [450, 150],
      ]);
      await wait(300);
      await page.keyboard.press("Escape");
      await wait(600);
      await press("Eraser");
      await wait(700);
      await pressText("Clear");
      await wait(900);
      await pressText("Clear");
      await wait(800);
      await page.keyboard.press("p");
      await wait(600);
      await page.keyboard.press("Escape");
      await wait(800);
    },
  },
  "specimen-stack": {
    // a `wide` lab, so the stage is 864 by 540, the card's own 8:5
    focus: [0, 0, 864, 540],
    /*
     * A drag across the fan, the arrow keys back to the first card, a press on
     * it to lift and turn it over, Escape to put it back, and a press on bare
     * stage. So the clip ends on the frame it opens on and loops. The pointer
     * stays on the stage for the keys, and nothing is pressed that carries a
     * tooltip.
     *
     * `prep` waits out the cards rising in, so the poster is the settled fan.
     */
    async prep() {
      await wait(2400);
    },
    async run({ page }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      // the gesture is written against the column's 538 by 336 and scaled
      const at = (x, y) => [
        demo.x + (x * demo.width) / 538,
        demo.y + (y * demo.height) / 336,
      ];
      await page.mouse.move(...at(300, 150), { steps: 8 });
      await wait(500);
      await page.mouse.move(...at(380, 150));
      await page.mouse.down();
      await page.mouse.move(...at(150, 150), { steps: 30 });
      await page.mouse.up();
      await wait(1300);
      // the throw's length depends on the drag's speed, so the keys walk
      // back past the first card, where the fan stops
      for (let i = 0; i < 6; i++) {
        await page.keyboard.press("ArrowLeft");
        await wait(500);
      }
      await wait(600);
      await page.mouse.move(...at(269, 148));
      await page.mouse.down();
      await wait(40);
      await page.mouse.up();
      await wait(2000);
      await page.keyboard.press("Escape");
      await wait(1200);
      // a press on bare stage takes the keyboard's focus ring off the card
      await page.mouse.move(...at(30, 30));
      await page.mouse.down();
      await wait(40);
      await page.mouse.up();
      await wait(800);
    },
  },
  "live-activities": {
    // a `wide` lab, so the stage is 864 by 540, the card's own 8:5
    focus: [0, 0, 864, 540],
    /*
     * The song the phone opens on, expanded and closed again, then the timer
     * so the song pinches off into the bubble, the bubble pressed to swap
     * back, a call rung and declined, and the timer chip again to cancel it.
     * So the clip ends on the compact song it opens on and loops. Every
     * press jumps on and off its target, and `away` stays inside the demo,
     * since Escape is only heard while the pointer is over it.
     *
     * `prep` waits for the song to start, so the poster is the compact
     * island rather than the idle one.
     */
    async prep() {
      await wait(1600);
    },
    async run({ page }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const away = [demo.x + demo.width - 20, demo.y + 20];
      const tap = async (selector) => {
        const b = await page.locator(selector).first().boundingBox();
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await page.mouse.down();
        await wait(40);
        await page.mouse.up();
        await page.mouse.move(...away);
      };
      await page.mouse.move(...away);
      await wait(500);
      await tap("[data-island] > button");
      await wait(1400);
      await page.keyboard.press("Escape");
      await wait(800);
      await tap('fieldset button:has-text("Timer")');
      await wait(1300);
      await tap('button[aria-label^="Switch to"]');
      await wait(1300);
      await page.keyboard.press("Escape");
      await wait(700);
      await tap('fieldset button:has-text("Incoming call")');
      await wait(1500);
      await tap('[data-view="incoming"] button[aria-label="Decline call"]');
      await wait(900);
      await tap('fieldset button:has-text("Timer")');
      await wait(1200);
    },
  },
  "notification-stack": {
    // the stage is taller than 8:5, since the open list has to fit, so the
    // clip is the whole stage, padded in white either side
    focus: [0, 0, 538, 576],
    /*
     * A tap opens the stack, a card is swiped away, the group is cleared
     * through its × and "Clear", and the reset brings the stack back, so the
     * clip ends on the closed stack it opens on and loops. Every press jumps
     * on and off its target, so the reset's tooltip never opens.
     *
     * `prep` waits out the cards rising in, so the poster is the settled
     * stack.
     */
    async prep() {
      await wait(1400);
    },
    async run({ page }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const away = [demo.x + 20, demo.y + demo.height - 20];
      const press = async (selector) => {
        const b = await page.locator(selector).first().boundingBox();
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await page.mouse.down();
        await wait(40);
        await page.mouse.up();
        await page.mouse.move(...away);
      };
      await page.mouse.move(...away);
      await wait(700);
      await press("[role=option]");
      await wait(1300);
      const card = await page.locator("[role=option]").nth(2).boundingBox();
      const y = card.y + card.height / 2;
      await page.mouse.move(card.x + card.width * 0.65, y);
      await page.mouse.down();
      await page.mouse.move(card.x + card.width * 0.05, y, { steps: 14 });
      await page.mouse.up();
      await page.mouse.move(...away);
      await wait(1300);
      await press('button[aria-label="Clear all notifications"]');
      await wait(700);
      await press('button[aria-label="Confirm clear all"]');
      await wait(1700);
      await press('button[aria-label="Bring the notifications back"]');
      await wait(1500);
    },
  },
  "squash-sphere": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * A slow drag across the ball, which turns it round and leaves it round.
     * Then a run of hard flicks, one after another, which builds the spin up
     * until it squashes, and a wait while it coasts back to its own slow turn
     * and springs back round.
     */
    async run({ m }) {
      const y = 160;
      await wait(500);
      await m.move(200, y);
      await m.down();
      for (let k = 1; k <= 30; k++) {
        await m.move(200 + k * 4, y);
        await wait(16);
      }
      await m.up();
      await wait(700);
      // kept going hard, since the squash only answers a spin that is sustained
      for (let f = 0; f < 30; f++) {
        await m.move(150, y);
        await m.down();
        for (let k = 1; k <= 6; k++) await m.move(150 + k * 50, y);
        await m.up();
        await wait(10);
      }
      await wait(2200);
    },
  },
  "scrub-chart": {
    // a `wide` lab: the clip is the whole 8:5 stage, and the gesture is
    // written against the column's 538 and scaled
    focus: [0, 0, 864, 540],
    design: 538,
    /*
     * The pointer comes in from the right and sweeps the chart to its first
     * day so the number morphs down the month, then leaves so the crosshair
     * glides home. It picks the iris theme and scrubs again, then puts the
     * pine theme back and leaves, so the clip ends on the resting chart it
     * opens on. Each swatch press jumps on and off it.
     */
    async run({ page, m }) {
      const y = 200;
      const pick = async (slug) => {
        const b = await page
          .locator(`label:has(input[value=${slug}])`)
          .boundingBox();
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await page.mouse.down();
        await wait(40);
        await page.mouse.up();
        await m.move(600, y);
      };
      await m.move(600, y);
      await wait(500);
      await m.move(500, y, 6);
      await m.move(40, y, 60);
      await wait(400);
      await m.move(600, y, 6);
      await wait(900);
      await pick("iris");
      await wait(500);
      await m.move(480, y, 6);
      await m.move(180, y, 30);
      await wait(500);
      await m.move(600, y, 6);
      await wait(900);
      await pick("pine");
      await wait(900);
    },
  },
  "history-scrub": {
    // the top of the stage at the card's 8:5: the panel opens round the
    // middle line and rises above it, and only the history dots fall outside
    focus: [0, 0, 538, 336],
    /*
     * A trackpad pull from the left arms the arrow, and a slide up opens it
     * into the panel. One push up the list lands on YouTube, and the rest
     * fills the highlight and commits. A pull from the right opens Forward,
     * one push down lands on X, and it commits, so the clip ends on
     * the page it opens on and loops.
     */
    async run({ page, m }) {
      const swipe = async (dx, dy, n) => {
        for (let i = 0; i < n; i++) await page.mouse.wheel(dx, dy);
      };
      await m.move(269, 280);
      await wait(600);
      await swipe(-12, 0, 14);
      await wait(60);
      await swipe(0, -5, 14);
      await wait(1500);
      await swipe(12, 0, 14);
      await wait(60);
      await swipe(0, 5, 14);
      await wait(1500);
    },
  },
  "card-pack": {
    // a `wide` lab: the clip is the whole 8:5 stage, and the gesture is
    // written against the column's 538 and scaled
    focus: [0, 0, 864, 540],
    design: 538,
    /*
     * The hand takes the strip at the pack's left edge and tears it most of
     * the way across, lifting as it goes, and lets go so the tear finishes on
     * its own. The cards rise and fan, two of them are turned over, the holo
     * last of all wherever it fell, and a new pack is drawn so the clip ends on
     * a sealed pack and loops. The new pack press jumps on and off it.
     */
    async run({ page, m }) {
      const y = 82;
      await wait(500);
      await m.move(200, y + 40, 8);
      await m.move(200, y, 6);
      await m.down();
      for (let k = 1; k <= 40; k++) {
        await m.move(200 + k * 3.2, y - k * 0.6);
        await wait(16);
      }
      await m.up();
      // the reveal is unhurried, and the fan settles about 2.5s after the
      // strip comes off
      await wait(2700);
      const fan = (k) => [269 + k * 73, 172 + k * k * 6];
      for (const k of [-1, 1]) {
        await m.click(...fan(k));
        await wait(500);
      }
      const holo = await page
        .locator('[data-lab-demo] button[aria-pressed="false"]')
        .evaluateAll((cards) =>
          cards.findIndex((c) => c.querySelector(".mix-blend-multiply")),
        );
      if (holo >= 0) {
        await page
          .locator('[data-lab-demo] button[aria-pressed="false"]')
          .nth(holo)
          .evaluate((c) => c.click());
      }
      await wait(1400);
      await m.move(519, 17, 1);
      await m.down();
      await wait(50);
      await m.up();
      await m.move(470, 320, 1);
      await wait(1300);
    },
  },
  "scroll-disintegrate": {
    // a `wide` lab: the clip is the whole 8:5 stage, and the gesture is
    // written against the column's 538 and scaled
    focus: [0, 0, 864, 540],
    design: 538,
    /*
     * A slow wheel down the whole passage, so each line breaks up at the head
     * as the next one assembles at the foot, then a quicker wheel back to the
     * top, so every line comes back together and the clip ends on the frame
     * it opens on and loops. The steps are a share of the scroll, since the
     * passage's length follows the stage's width.
     */
    async run({ page, m }) {
      const max = await page
        .locator("[data-lab-demo] section")
        .evaluate((s) => s.scrollHeight - s.clientHeight);
      await m.move(269, 168);
      await wait(700);
      for (let i = 0; i < 100; i++) {
        await page.mouse.wheel(0, max / 100);
        await wait(24);
      }
      await wait(600);
      for (let i = 0; i < 55; i++) {
        await page.mouse.wheel(0, -max / 55);
        await wait(24);
      }
      await wait(900);
    },
  },
  "dither-input": {
    // a `wide` lab: the clip is the whole 8:5 stage, and the gesture is
    // written against the column's 538 and scaled
    focus: [0, 0, 864, 540],
    design: 538,
    /*
     * A press on the stage focuses the field, so the halo widens and the lamp
     * finds the caret. A line is typed at a reading pace, each key sending a
     * small pulse, and Enter sends a large one. The line is cleared and the
     * field blurred, so the clip ends on the resting field it opens on and
     * loops.
     */
    async run({ page, m }) {
      await wait(700);
      await m.click(269, 60);
      await wait(700);
      await page.keyboard.type("light follows the caret", { delay: 95 });
      await wait(250);
      await page.keyboard.press("Enter");
      await wait(1300);
      await page.keyboard.press("ControlOrMeta+A");
      await page.keyboard.press("Backspace");
      await wait(300);
      await page.evaluate(() => document.activeElement?.blur());
      await wait(1800);
    },
  },
  "paint-mixer": {
    // a `wide` lab: the clip is the whole 8:5 stage
    focus: [0, 0, 864, 540],
    design: 538,
    // the first two drops fall in when the well is first seen, so the poster
    // is paint in the dish rather than an empty one
    prep: async () => {
      await wait(2200);
    },
    /*
     * Magenta is dragged from its dab into the well and let go, the paint is
     * stirred round the centre ring, white is tapped in, and the well is
     * swirled, so the readout walks through the mixes. The boxes are read off
     * the page, so the gesture follows the layout.
     */
    async run({ page }) {
      const well = await page.locator("[data-lab-demo] canvas").boundingBox();
      const dab = (name) =>
        page
          .locator(
            `[data-lab-demo] button[aria-label^="Drop ${name}"] [data-dab]`,
          )
          .boundingBox();
      const at = (u, v) => [well.x + well.width * u, well.y + well.height * v];
      await wait(500);
      const mag = await dab("Quinacridone");
      await page.mouse.move(mag.x + mag.width / 2, mag.y + mag.height / 2, {
        steps: 8,
      });
      await page.mouse.down();
      const [tx, ty] = at(0.62, 0.38);
      await page.mouse.move(tx, ty, { steps: 28 });
      await wait(120);
      await page.mouse.up();
      await wait(800);
      const [sx, sy] = at(0.5, 0.33);
      await page.mouse.move(sx, sy, { steps: 10 });
      await page.mouse.down();
      for (let i = 0; i <= 90; i++) {
        const a = -Math.PI / 2 + (i / 90) * Math.PI * 4;
        const [x, y] = at(0.5 + 0.17 * Math.cos(a), 0.5 + 0.17 * Math.sin(a));
        await page.mouse.move(x, y);
        await wait(16);
      }
      await page.mouse.up();
      await wait(700);
      const white = await dab("Titanium");
      await page.mouse.move(
        white.x + white.width / 2,
        white.y + white.height / 2,
        {
          steps: 10,
        },
      );
      await page.mouse.down();
      await wait(60);
      await page.mouse.up();
      await wait(1100);
      const swirl = await page
        .locator("[data-lab-demo] button", { hasText: "Swirl" })
        .boundingBox();
      await page.mouse.move(
        swirl.x + swirl.width / 2,
        swirl.y + swirl.height / 2,
        {
          steps: 10,
        },
      );
      await page.mouse.down();
      await wait(60);
      await page.mouse.up();
      await page.mouse.move(well.x - 40, well.y + well.height / 2, {
        steps: 8,
      });
      await wait(2600);
    },
  },
  "dither-morph": {
    // a `wide` lab: the clip is the whole 8:5 stage
    focus: [0, 0, 864, 540],
    design: 538,
    // the pixels pour into the square when the stage is first seen, so the
    // poster is the settled square rather than the pour
    prep: async () => {
      await wait(2600);
    },
    /*
     * The pointer drifts through the square, then heart, star and ring are
     * picked in turn and the square last, so the clip ends on the frame it
     * opens on and loops. The pills are read off the page, so the gesture
     * follows the layout.
     */
    async run({ page }) {
      const stage = await page.locator("[data-lab-demo] canvas").boundingBox();
      const pill = (name) =>
        page.locator("[data-lab-demo] label", { hasText: name }).boundingBox();
      const press = async (name) => {
        const b = await pill(name);
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, {
          steps: 8,
        });
        await page.mouse.down();
        await wait(50);
        await page.mouse.up();
      };
      await wait(500);
      for (let i = 0; i <= 40; i++) {
        await page.mouse.move(
          stage.x + stage.width * (0.38 + 0.24 * (i / 40)),
          stage.y + stage.height * (0.3 + 0.06 * Math.sin(i / 6)),
        );
        await wait(16);
      }
      for (const name of ["Heart", "Star", "Ring", "Square"]) {
        await press(name);
        await wait(1500);
      }
      await page.mouse.move(stage.x + 4, stage.y + 4, { steps: 4 });
      await wait(700);
    },
  },
  "ink-hop": {
    // the bar and the air above it, where the longest hop peaks
    focus: [118, 0, 302, 189],
    zoom: 2,
    /*
     * A short hop to the star, a long one to the crown, a hop towards the
     * flame retargeted to the diamond in mid-air, and the heart last, so the
     * clip ends on the frame it opens on and loops. The pointer leaves the bar
     * after each pick, so no hover background is left on a button.
     */
    async run({ page }) {
      const demo = await page.locator("[data-lab-demo]").boundingBox();
      const press = async (name) => {
        const b = await page
          .locator(`[data-lab-demo] button[aria-label="${name}"]`)
          .boundingBox();
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, {
          steps: 8,
        });
        await page.mouse.down();
        await wait(40);
        await page.mouse.up();
      };
      const away = () =>
        page.mouse.move(demo.x + demo.width / 2, demo.y + demo.height - 6, {
          steps: 6,
        });
      await wait(500);
      for (const [name, rest] of [
        ["Star", 1100],
        ["Crown", 1300],
      ]) {
        await press(name);
        await away();
        await wait(rest);
      }
      await press("Flame");
      await wait(160);
      await press("Diamond");
      await away();
      await wait(1300);
      await press("Heart");
      await away();
      await wait(1400);
    },
  },
  "print-check": {
    // the print, its ring and the label under it
    focus: [104, 22, 330, 206],
    zoom: 2,
    /*
     * One touch runs the sheet to Done, it holds, and a second touch runs it
     * back to the print, so the clip ends on the frame it opens on and loops.
     */
    async run({ page, m, box }) {
      const b = await page
        .locator("[data-lab-demo] button[aria-describedby]")
        .boundingBox();
      const print = [b.x - box.x + b.width / 2, b.y - box.y + b.height / 2];
      const tap = async () => {
        await m.move(...print, 1);
        await m.down();
        await wait(60);
        await m.up();
        // off the print, or its hover holds it brighter than the first frame
        await m.move(print[0], box.height - 6, 1);
      };
      await wait(900);
      await tap();
      await wait(3200);
      await tap();
      await wait(1900);
    },
  },
  "string-button": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * The hand takes the button's right edge and pulls it out slowly, so the
     * string draws its tent and thins, and lets go, so it snaps back and
     * wobbles. Then it takes the top edge and pulls it up into a drop, lets
     * go, and presses the middle once so the loop gives and pops. It waits
     * for the string to settle, so the clip ends on the pill it opens on.
     */
    async run({ m }) {
      const pull = async (from, to, frames) => {
        await m.move(...from);
        await wait(120);
        await m.down();
        for (let k = 1; k <= frames; k++) {
          const t = k / frames;
          const e = t * t * (3 - 2 * t);
          await m.move(
            from[0] + (to[0] - from[0]) * e,
            from[1] + (to[1] - from[1]) * e,
          );
          await wait(16);
        }
        await wait(200);
        await m.up();
      };
      await wait(600);
      await pull([364, 168], [462, 212], 50);
      await wait(1500);
      await pull([269, 140], [282, 34], 46);
      await wait(1400);
      await m.click(269, 168);
      await wait(2000);
      await m.move(269, 330);
      await wait(200);
    },
  },
  "stick-figure": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * The figure stands in the middle with its head at about (269, 192). The
     * hand comes near its right side, so it turns and reaches, then takes it by
     * the head and lifts it, so it kicks. It is held still over the middle and
     * let go with no throw, so it rights itself and lands on its feet where it
     * started, and the hand leaves for the far corner, so the clip ends on the
     * figure it opens on.
     */
    async run({ m }) {
      const glide = async (from, to, frames) => {
        for (let k = 1; k <= frames; k++) {
          const t = k / frames;
          const e = t * t * (3 - 2 * t);
          await m.move(
            from[0] + (to[0] - from[0]) * e,
            from[1] + (to[1] - from[1]) * e,
          );
          await wait(16);
        }
      };
      await wait(600);
      await glide([480, 300], [318, 205], 40);
      await wait(900);
      await glide([318, 205], [269, 190], 16);
      await wait(150);
      await m.down();
      await glide([269, 190], [300, 70], 40);
      await glide([300, 70], [240, 80], 14);
      await glide([240, 80], [269, 70], 14);
      await wait(700);
      await m.up();
      await wait(2200);
      await glide([269, 70], [12, 12], 30);
      await wait(900);
    },
  },
  "pr-status": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * The hand comes to the pill and clicks it through the whole lifecycle,
     * draft, open, closed, open and merged, landing on a different spot each
     * time so the hue spreads from a different place, and the fifth click
     * brings it back to draft, so the clip ends on the pill it opens on.
     */
    async run({ m }) {
      await wait(700);
      await m.move(269, 230);
      await wait(200);
      for (const x of [252, 282, 260, 276, 266]) {
        await m.move(x, 168);
        await wait(220);
        await m.click(x, 168);
        await wait(1150);
      }
      await m.move(269, 300);
      await wait(700);
    },
  },
  "knit-envelope": {
    // a `wide` lab: the clip is the whole 8:5 stage
    focus: [0, 0, 864, 540],
    design: 538,
    /*
     * The hand comes onto the envelope, so it tilts and the flap peeks, a
     * click opens it and the card comes out, it holds, a second click tucks
     * the card back, and the hand leaves, so the envelope settles to the
     * resting angle it opened on.
     */
    async run({ page }) {
      const st = await page.locator("[data-lab-demo]").boundingBox();
      const at = (u, v) => [st.x + st.width * u, st.y + st.height * v];
      await wait(700);
      await page.mouse.move(...at(0.58, 0.46), { steps: 18 });
      await wait(700);
      await page.mouse.down();
      await page.mouse.up();
      await wait(1200);
      await page.mouse.move(...at(0.45, 0.4), { steps: 30 });
      await wait(2300);
      await page.mouse.down();
      await page.mouse.up();
      await wait(2300);
      await page.mouse.move(st.x + st.width / 2, st.y + st.height + 60, {
        steps: 14,
      });
      await wait(1100);
    },
  },
  "thread-toc": {
    // the stage is the card's own 8:5, so the clip is the whole demo
    focus: [0, 0, 538, 336],
    /*
     * The thread runs down x 199 with the five sections centred at y 60, 114,
     * 168, 222 and 276, and the titles start at x 257. The hand clicks the
     * wave, then the thread, then takes the dot there and drags it slowly down
     * to the last section and lets go, and clicks the intro, so the crest ends
     * on the section it opens on.
     */
    async run({ m }) {
      await wait(700);
      await m.move(290, 300);
      await wait(200);
      await m.click(290, 222);
      await wait(1300);
      await m.click(300, 114);
      await wait(1300);
      await m.move(239, 114);
      await wait(250);
      await m.down();
      for (let y = 114; y <= 276; y += 3) {
        await m.move(239, y);
        await wait(16);
      }
      await wait(200);
      await m.up();
      await wait(1000);
      await m.click(280, 60);
      await wait(1300);
      await m.move(400, 300);
      await wait(400);
    },
  },
};

function crop(rect, bounds) {
  // Correct the rect to the card's aspect inside whatever bounds it was
  // measured against, so the clip fills the card rather than being letterboxed.
  // A rect that cannot be corrected without leaving those bounds keeps its own
  // shape and is padded in white at encode time.
  let [x, y, w, h] = rect;
  if (w / h < ASPECT) {
    const want = Math.min(h * ASPECT, bounds.width);
    x = Math.max(
      bounds.x,
      Math.min(x - (want - w) / 2, bounds.x + bounds.width - want),
    );
    w = want;
  } else if (w / h > ASPECT) {
    const want = Math.min(w / ASPECT, bounds.height);
    y = Math.max(
      bounds.y,
      Math.min(y - (want - h) / 2, bounds.y + bounds.height - want),
    );
    h = want;
  }
  return {
    x: Math.round(x),
    y: Math.round(y),
    w: Math.round(w),
    h: Math.round(h),
  };
}

async function record(page, slug, lab, tmp) {
  await page.goto(`${BASE}/lab/${slug}`, { waitUntil: "load" });
  // the placeholder is taller than 80px too, so the lab has to have replaced it,
  // and the frame has to have finished easing from its height to the lab's
  await page.waitForFunction(() => {
    const demo = document.querySelector("[data-lab-demo]");
    return (
      demo !== null &&
      demo.querySelector("[data-lab-placeholder]") === null &&
      demo.offsetHeight > 80
    );
  });
  await page.waitForTimeout(400);

  // centre the demo in the viewport before anything is measured, so a tall one
  // is not half off screen and nothing scrolls mid-gesture
  const centre = () =>
    page.evaluate(() => {
      const demo = document.querySelector("[data-lab-demo]");
      const r = demo.getBoundingClientRect();
      window.scrollBy(0, r.top - (window.innerHeight - r.height) / 2);
    });
  await centre();
  await page.waitForTimeout(SETTLE);

  /*
   * Put the demo into the state the clip is about, before anything is measured
   * and before the recording starts.
   *
   * A gesture cannot do this. Recording opens on the settled demo and the
   * gesture runs inside it, so a demo that has to be opened first spends the
   * clip's first second in the wrong state, and if opening it also makes the
   * demo taller, the crop that fits the open one runs past the shut one onto
   * the page's own hint line. `heart-flipbook` is the case: its sheet lives in
   * a disclosure and the demo is 100px shorter with it shut.
   */
  if (lab.prep) {
    await lab.prep({ page });
    await page.waitForTimeout(500);
    // it may have changed size, so centre it again before it is measured
    await centre();
    await page.waitForTimeout(400);
  }

  /*
   * Pinch in round the crop's centre, after the demo is centred and before it
   * is measured, so `box` is in the zoomed view's coordinates like everything
   * else a gesture reads. As a mouse pinch, a ctrl-wheel, since a touch pinch
   * would hand the page a pointer down.
   */
  const view = { x: 0, y: 0, scale: 1, ...VIEWPORT };
  if (lab.zoom) {
    const flat = await page.locator("[data-lab-demo]").boundingBox();
    const [ax, ay] =
      lab.zoomAt === "corner"
        ? // a pinch exactly on the viewport's edge is refused as out of bounds
          [VIEWPORT.width - 1, VIEWPORT.height - 1]
        : lab.focus
          ? [
              flat.x + lab.focus[0] + lab.focus[2] / 2,
              flat.y + lab.focus[1] + lab.focus[3] / 2,
            ]
          : [flat.x + flat.width / 2, flat.y + flat.height / 2];
    await cdp.send("Input.synthesizePinchGesture", {
      x: ax,
      y: ay,
      scaleFactor: lab.zoom,
      relativeSpeed: 3000,
      gestureSourceType: "mouse",
    });
    await page.waitForTimeout(400);
    Object.assign(
      view,
      await page.evaluate(() => ({
        x: visualViewport.offsetLeft,
        y: visualViewport.offsetTop,
        scale: visualViewport.scale,
        width: visualViewport.width,
        height: visualViewport.height,
      })),
    );
  }

  const box = await page.locator("[data-lab-demo]").boundingBox();

  // Pin the scroll. Nothing on these pages scrolls on its own, but a focused
  // control that grows the page can, and the crop is a fixed rect in viewport
  // coordinates: a page that moves under it lands the clip on the prose below
  // the demo. `locator.click()` is the other way in, since it scrolls its target
  // into view first, so every press below goes through `m.press` instead.
  await page.evaluate(() => {
    const y = window.scrollY;
    window.addEventListener(
      "scroll",
      () => {
        if (window.scrollY !== y) window.scrollTo(0, y);
      },
      true,
    );
  });

  /*
   * `design` is the size a gesture's hand-written coordinates were written
   * against, for a `wide` lab whose gesture predates it: a number scales both
   * axes by the demo's width over it, and `[w, h]` scales each axis on its own,
   * for a demo whose height did not grow with its width. Only what goes through
   * `m` with a literal is scaled. A gesture that measures a box off the page
   * already has real pixels and moves the mouse itself.
   */
  const [kx, ky] =
    typeof lab.design === "number"
      ? [box.width / lab.design, box.width / lab.design]
      : Array.isArray(lab.design)
        ? [box.width / lab.design[0], box.height / lab.design[1]]
        : [1, 1];
  const m = {
    abs: (x, y) => [box.x + x * kx, box.y + y * ky],
    move: (x, y, steps = 1) =>
      page.mouse.move(box.x + x * kx, box.y + y * ky, { steps }),
    down: () => page.mouse.down(),
    up: () => page.mouse.up(),
    click: async (x, y) => {
      await page.mouse.move(box.x + x * kx, box.y + y * ky, { steps: 6 });
      await page.mouse.down();
      await page.waitForTimeout(60);
      await page.mouse.up();
    },
    at: async (locator) => {
      const b = await locator.boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, {
        steps: 8,
      });
    },
    press: async (locator) => {
      await m.at(locator);
      await page.mouse.down();
      await page.waitForTimeout(60);
      await page.mouse.up();
    },
    /**
     * The union of everything the demo currently paints, in viewport
     * coordinates. A demo whose own box grows with the interaction is cropped to
     * what it measures at its largest rather than to a rect written down here.
     */
    ink: async () => {
      const r = await page.evaluate(() => {
        const demo = document.querySelector("[data-lab-demo]");
        const d = demo.getBoundingClientRect();
        let x0 = Infinity;
        let y0 = Infinity;
        let x1 = -Infinity;
        let y1 = -Infinity;
        for (const el of demo.querySelectorAll("*")) {
          const paints = /^(svg|canvas|img|video)$/.test(
            el.tagName.toLowerCase(),
          );
          if (el.children.length > 0 && !paints) continue;
          const b = el.getBoundingClientRect();
          if (b.width < 1 || b.height < 1) continue;
          const cs = getComputedStyle(el);
          if (cs.visibility === "hidden" || Number(cs.opacity) === 0) continue;
          x0 = Math.min(x0, b.x);
          y0 = Math.min(y0, b.y);
          x1 = Math.max(x1, b.right);
          y1 = Math.max(y1, b.bottom);
        }
        return [x0, y0, x1 - x0, y1 - y0, d.x, d.y, d.width, d.height];
      });
      const pad = 12;
      return [r[0] - pad, r[1] - pad, r[2] + pad * 2, r[3] + pad * 2];
    },
  };
  const pick = (name) =>
    page.locator("[data-lab-demo]").getByRole("button", { name });

  // the recording opens on the settled demo and closes on the gesture's end,
  // so there is nothing to trim
  const raw = join(tmp, `${slug}.mp4`);
  await ab("--json", "record", "start", raw, "--fps", String(FPS));
  const clock = Date.now();
  const measured = await lab.run({ page, m, pick, box });
  const seconds = (Date.now() - clock) / 1000;
  await ab("--json", "record", "stop");

  /*
   * Every rect here ends in the zoomed view's CSS pixels. A measured one comes
   * off `getBoundingClientRect`, which is the page's, so it moves by the view's
   * offset. The frame is that view at `view.scale` pixels per CSS pixel.
   */
  const bounds = { x: 0, y: 0, width: view.width, height: view.height };
  const toView = ([x, y, w, h]) => [x - view.x, y - view.y, w, h];
  const fit = measured
    ? crop(toView(measured), bounds)
    : lab.viewport
      ? crop(toView(lab.viewport), bounds)
      : crop(
          [
            box.x + lab.focus[0],
            box.y + lab.focus[1],
            lab.focus[2],
            lab.focus[3],
          ],
          box,
        );
  // and the crop has to lie inside the zoomed view, or ffmpeg cuts off the frame
  fit.w = Math.min(fit.w, bounds.width);
  fit.h = Math.min(fit.h, bounds.height);
  fit.x = Math.max(0, Math.min(fit.x, bounds.width - fit.w));
  fit.y = Math.max(0, Math.min(fit.y, bounds.height - fit.h));
  const region = {
    x: Math.round(fit.x * view.scale),
    y: Math.round(fit.y * view.scale),
    w: Math.round(fit.w * view.scale),
    h: Math.round(fit.h * view.scale),
  };

  const mp4 = join(OUT, `${slug}.mp4`);
  await run("ffmpeg", [
    "-y",
    "-i",
    raw,
    "-vf",
    [
      `crop=${region.w}:${region.h}:${region.x}:${region.y}`,
      `scale=${CARD.w}:${CARD.h}:force_original_aspect_ratio=decrease:flags=lanczos`,
      `pad=${CARD.w}:${CARD.h}:-1:-1:white`,
      `fps=${FPS}`,
    ].join(","),
    "-an",
    "-c:v",
    "libx264",
    "-profile:v",
    "high",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "30",
    "-preset",
    "slow",
    "-movflags",
    "+faststart",
    mp4,
  ]);

  // The poster is what the card paints while the clip loads, and the whole of
  // what it shows under reduced motion.
  //
  // Through `cwebp` rather than ffmpeg, because the ffmpeg on this machine is
  // built without libwebp and fails with "encoder not found".
  const still = join(tmp, `${slug}.png`);
  await run("ffmpeg", ["-y", "-i", mp4, "-frames:v", "1", still]);
  await run("cwebp", [
    "-quiet",
    "-q",
    "72",
    still,
    "-o",
    join(OUT, `${slug}.webp`),
  ]);
  await rm(still, { force: true });

  await rm(raw, { force: true });
  const size = (await readFile(mp4)).byteLength;
  return {
    seconds: seconds.toFixed(1),
    kb: Math.round(size / 1024),
    // how many times the crop was enlarged to fill the card, the number that
    // says whether a clip will be soft
    scale: (CARD.w / region.w).toFixed(2),
  };
}

const only = process.argv.slice(2);
const slugs = Object.keys(LABS).filter(
  (slug) => only.length === 0 || only.includes(slug),
);
if (slugs.length === 0) {
  console.error(`no such lab. known: ${Object.keys(LABS).join(", ")}`);
  process.exit(1);
}

await mkdir(OUT, { recursive: true });
const tmp = await mkdtemp(join(tmpdir(), "lab-previews-"));

// one daemon, one Chrome, one tab, driven over the daemon's own CDP socket. A
// session left from a crashed run is closed first, and the daemon needs a beat
// to go before it can come back
await ab("close", "--all").catch(() => {});
await wait(1500);
await ab("--executable-path", CHROME, "open", "about:blank");
const browser = await chromium.connectOverCDP(await ab("get", "cdp-url"));
const page = browser.contexts()[0].pages().at(-1);
await page.setViewportSize(VIEWPORT);
const cdp = await page.context().newCDPSession(page);
await cdp.send("Emulation.setEmulatedMedia", {
  features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
});

for (const slug of slugs) {
  process.stdout.write(`${slug.padEnd(24)}`);
  try {
    const { seconds, kb, scale } = await record(page, slug, LABS[slug], tmp);
    console.log(`${seconds}s  ${kb}KB  x${scale}`);
  } catch (error) {
    console.log(`failed: ${error.message.split("\n")[0]}`);
  }
}

await browser.close().catch(() => {});
await ab("close", "--all").catch(() => {});
await rm(tmp, { recursive: true, force: true });
