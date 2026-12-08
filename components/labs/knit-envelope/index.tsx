"use client";

import gsap from "gsap";
import { useReducedMotion } from "motion/react";
import { Yellowtail } from "next/font/google";
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";
import {
  buildBack,
  buildCard,
  buildFlap,
  buildPatch,
  buildPocket,
  buildSeal,
  buildSmallStar,
  CARD_X,
  CARD_Y,
  CH,
  CW,
  FLAP_H,
  H,
  SEAL,
  W,
} from "./pieces";

/*
 * A knitted envelope with a gift card inside. Click it and the felt seal
 * peels off, the flap turns over to show its lining, the card slides out and
 * comes to the front, and two stickers press onto it. Click again and the
 * same timeline runs back. Either way can be caught part way and turned round.
 *
 * `textiles.ts` knits, felts and sews every surface into a canvas once, at
 * load, and `pieces.ts` cuts the pieces from them. This file only places them
 * and runs one gsap timeline over their transforms, so nothing repaints while
 * it moves.
 */

/** the card's words are satin-stitched in a script, loaded for this lab only */
const script = Yellowtail({ subsets: ["latin"], weight: "400" });

/** the scene's own size, scaled to fit the stage */
const SCENE_W = 560;
const SCENE_H = 700;
/** the envelope's box, centred in the scene while it is shut */
const ENV_X = (SCENE_W - W) / 2;
// a little above centre, since the pill takes the foot of the stage
const ENV_Y = (SCENE_H - H) / 2 - 18;

/** how far a pointer over the stage tilts the scene, in degrees */
const TILT_X = 5;
const TILT_Y = 7;
/** the angle it rests at, as a product shot is lit and turned */
const REST_X = 9;
const REST_Y = -7;
const REST_Z = -2;
/** the idle float: how high it rises and how long one breath takes */
const BOB = 7;
const BREATH = 2.8;

/** the pill under the stage, a second way in for anyone who does not click the envelope */
const STATES = [
  { name: "Sealed", open: false },
  { name: "Opened", open: true },
] as const;

const SEGMENT =
  "block cursor-pointer rounded-full px-3 py-1 text-meta text-text-secondary transition-all duration-150 hover:text-text-primary active:scale-[0.98] aria-pressed:bg-bg aria-pressed:text-text-primary aria-pressed:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/15";

export default function KnitEnvelope() {
  const reduce = useReducedMotion() ?? false;
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [fit, setFit] = useState(0.7);

  const stage = useRef<HTMLDivElement>(null);
  const tilt = useRef<HTMLSpanElement>(null);
  const back = useRef<HTMLSpanElement>(null);
  const ground = useRef<HTMLSpanElement>(null);
  const groundSpot = useRef<HTMLSpanElement>(null);
  const float = useRef<HTMLSpanElement>(null);
  const pocket = useRef<HTMLSpanElement>(null);
  const flapPart = useRef<HTMLSpanElement>(null);
  const lift = useRef<HTMLSpanElement>(null);
  const flap = useRef<HTMLSpanElement>(null);
  const front = useRef<HTMLSpanElement>(null);
  const inside = useRef<HTMLSpanElement>(null);
  const frontShade = useRef<HTMLSpanElement>(null);
  const insideShade = useRef<HTMLSpanElement>(null);
  const seal = useRef<HTMLSpanElement>(null);
  const sealSpot = useRef<HTMLSpanElement>(null);
  const card = useRef<HTMLSpanElement>(null);
  const cardBody = useRef<HTMLSpanElement>(null);
  const cardShadow = useRef<HTMLSpanElement>(null);
  const patch = useRef<HTMLSpanElement>(null);
  const smallStar = useRef<HTMLSpanElement>(null);
  const timeline = useRef<gsap.core.Timeline | null>(null);
  const openRef = useRef(false);

  // knit everything once the script face is in, since the card is drawn with it
  useEffect(() => {
    let gone = false;
    const family = script.style.fontFamily;
    // the label's type is the site's own face
    const sans = getComputedStyle(document.body).fontFamily;
    Promise.all([
      document.fonts.load(`100px ${family}`),
      document.fonts.load(`700 25px ${sans}`),
      document.fonts.load(`600 8px ${sans}`),
    ])
      .catch(() => undefined)
      .then(() => {
        if (gone) return;
        const put = (el: HTMLElement | null, c: HTMLCanvasElement) => {
          if (!el) return;
          c.className =
            "pointer-events-none absolute top-0 left-0 block select-none";
          el.replaceChildren(c);
        };
        put(back.current, buildBack());
        put(pocket.current, buildPocket());
        put(front.current, buildFlap(false));
        put(inside.current, buildFlap(true));
        put(seal.current, buildSeal());
        put(cardBody.current, buildCard(family, sans));
        put(patch.current, buildPatch());
        put(smallStar.current, buildSmallStar());
        setReady(true);
      });
    return () => {
      gone = true;
    };
  }, []);

  // the scene keeps its proportions and scales to the stage
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setFit(Math.min(width / SCENE_W, height / SCENE_H));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /*
   * One timeline for the whole opening, played forward to open and reversed to
   * close, so a click part way turns it round from wherever it is. The beats
   * overlap: the flap starts while the seal is still lifting, and the card
   * rises while the flap settles.
   */
  useEffect(() => {
    if (!ready) return;
    const env = [
      groundSpot.current,
      back.current,
      pocket.current,
      flapPart.current,
    ];
    const tl = gsap.timeline({ paused: true });
    // the seal peels in one continuous move: it tips up off the flap, then
    // carries on up and away, fading only once it has left
    tl.to(
      seal.current,
      {
        keyframes: {
          "0%": {
            x: 0,
            y: 0,
            scale: 1,
            rotation: 0,
            rotationX: 0,
            rotationY: 0,
            autoAlpha: 1,
          },
          "38%": {
            x: 4,
            y: -8,
            scale: 1.12,
            rotation: -7,
            rotationX: 34,
            rotationY: -18,
            autoAlpha: 1,
          },
          "70%": { autoAlpha: 0.9 },
          "100%": {
            x: 38,
            y: -40,
            scale: 0.6,
            rotation: 26,
            rotationX: 52,
            rotationY: -26,
            autoAlpha: 0,
          },
          easeEach: "sine.inOut",
        },
        transformPerspective: 420,
        duration: 0.56,
        ease: "power1.inOut",
      },
      0,
    )
      // the flap turns in two halves, so it goes behind the card at upright
      .to(
        flap.current,
        { rotationX: 90, duration: 0.3, ease: "power2.in" },
        0.22,
      )
      .to(
        frontShade.current,
        { opacity: 0.5, duration: 0.3, ease: "power2.in" },
        0.22,
      )
      .set(flapPart.current, { zIndex: 0 }, 0.52)
      .to(
        flap.current,
        { rotationX: 180, duration: 0.46, ease: "power2.out" },
        0.52,
      )
      .fromTo(
        insideShade.current,
        { opacity: 0.55 },
        { opacity: 0, duration: 0.46, ease: "power2.out" },
        0.52,
      )
      // the envelope sinks as the card rises, so the card clears the pocket
      // in half the time either would take alone
      .to(card.current, { y: -175, duration: 0.75, ease: "power2.inOut" }, 0.62)
      .to(
        card.current,
        { rotation: 1.5, duration: 0.75, ease: "sine.inOut" },
        0.62,
      )
      .to(env, { y: 95, duration: 0.75, ease: "power2.inOut" }, 0.62)
      // 270px clear of the pocket now, so the card can pass in front of it
      .set(card.current, { zIndex: 6 }, 1.37)
      .to(
        card.current,
        {
          y: -90,
          scale: 1.07,
          rotation: -2.5,
          duration: 0.9,
          ease: "back.out(1.5)",
        },
        1.37,
      )
      .to(
        cardShadow.current,
        {
          opacity: 0.32,
          y: 26,
          scale: 1.04,
          duration: 0.9,
          ease: "power3.out",
        },
        1.37,
      )
      .to(
        env,
        { y: 120, scale: 0.92, duration: 0.9, ease: "back.out(1.15)" },
        1.37,
      )
      // the stickers press on once the card is out
      .fromTo(
        patch.current,
        { autoAlpha: 0, scale: 1.7, rotation: -14 },
        {
          autoAlpha: 1,
          scale: 1,
          rotation: 0,
          duration: 0.38,
          ease: "back.out(2.2)",
        },
        1.86,
      )
      .fromTo(
        smallStar.current,
        { autoAlpha: 0, scale: 1.7, rotation: 20 },
        {
          autoAlpha: 1,
          scale: 1,
          rotation: 0,
          duration: 0.38,
          ease: "back.out(2.2)",
        },
        1.98,
      );

    timeline.current = tl;
    return () => {
      tl.kill();
      timeline.current = null;
    };
  }, [ready]);

  function toggle() {
    setTo(!openRef.current);
  }

  function setTo(next: boolean) {
    const tl = timeline.current;
    if (!tl || next === openRef.current) return;
    openRef.current = next;
    setOpen(next);
    gsap.to(lift.current, { rotationX: 0, duration: 0.2, ease: "power2.out" });
    if (reduce) {
      tl.pause().progress(next ? 1 : 0);
      return;
    }
    // closing runs a little quicker than opening, as tucking away does
    tl.timeScale(next ? 1 : 1.35);
    if (next) tl.play();
    else tl.reverse();
  }

  /* the hand: a tilt that follows the pointer, a peek of the flap, a press */

  const tiltTo = useRef<{
    x: (v: number) => void;
    y: (v: number) => void;
  } | null>(null);
  useEffect(() => {
    if (!ready || reduce) return;
    tiltTo.current = {
      x: gsap.quickTo(tilt.current, "rotationX", {
        duration: 0.7,
        ease: "power3.out",
      }),
      y: gsap.quickTo(tilt.current, "rotationY", {
        duration: 0.7,
        ease: "power3.out",
      }),
    };
    return () => {
      tiltTo.current = null;
    };
  }, [ready, reduce]);

  // it rests turned toward the light, and floats while it waits
  useEffect(() => {
    if (!ready) return;
    gsap.set(tilt.current, {
      rotationX: REST_X,
      rotationY: REST_Y,
      rotationZ: REST_Z,
    });
    if (reduce) return;
    const idle = gsap.timeline({
      repeat: -1,
      yoyo: true,
      defaults: { ease: "sine.inOut", duration: BREATH / 2 },
    });
    idle
      .to(float.current, { y: -BOB, rotationZ: 0.6 }, 0)
      // the shadow tightens and fades as the envelope rises off the floor
      .to(ground.current, { scaleX: 0.9, opacity: 0.17 }, 0);
    // nothing floats off screen
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) idle.play();
      else idle.pause();
    });
    if (stage.current) io.observe(stage.current);
    return () => {
      io.disconnect();
      idle.kill();
    };
  }, [ready, reduce]);

  function onMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "mouse" || !tiltTo.current) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    tiltTo.current.x(REST_X - py * TILT_X * 2);
    tiltTo.current.y(REST_Y + px * TILT_Y * 2);
  }

  function onLeave() {
    tiltTo.current?.x(REST_X);
    tiltTo.current?.y(REST_Y);
    peek(false);
  }

  function peek(on: boolean) {
    if (reduce) return;
    const tl = timeline.current;
    const shut = !openRef.current && (!tl || tl.progress() === 0);
    const up = on && shut;
    const how = {
      duration: on ? 0.45 : 0.3,
      ease: on ? "back.out(2)" : "power2.out",
    };
    gsap.to(lift.current, { rotationX: up ? 20 : 0, ...how });
    // the flap's tip comes 3px up and 5% nearer at 20 degrees, so the seal does too
    gsap.to(sealSpot.current, { y: up ? -3 : 0, scale: up ? 1.05 : 1, ...how });
  }

  function press(down: boolean) {
    if (reduce) return;
    gsap.to(tilt.current, {
      scale: down ? 0.985 : 1,
      duration: down ? 0.12 : 0.3,
      ease: down ? "power2.out" : "back.out(2)",
    });
  }

  const box = { left: ENV_X, top: ENV_Y, width: W, height: H } as const;
  const origin = `${W / 2}px ${H / 2}px`;

  return (
    <div
      ref={stage}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      className="relative isolate aspect-8/5 min-h-112 w-full select-none overflow-hidden rounded-lg bg-fill"
    >
      {/* a studio sweep: the light falls on the middle and fades to the edges */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_55%_60%_at_50%_42%,var(--color-bg),transparent_75%)]"
      />
      <button
        type="button"
        onClick={toggle}
        onPointerEnter={() => peek(true)}
        onPointerDown={() => press(true)}
        onPointerUp={() => press(false)}
        onPointerCancel={() => press(false)}
        aria-label={open ? "Tuck the gift card back" : "Open the envelope"}
        className={cn(
          "absolute inset-0 cursor-pointer rounded-lg transition-opacity duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/15 focus-visible:ring-inset",
          ready ? "opacity-100" : "opacity-0",
        )}
      >
        <span
          className="absolute top-1/2 left-1/2 block [perspective:1600px]"
          style={{
            width: SCENE_W,
            height: SCENE_H,
            transform: `translate(-50%, -50%) scale(${fit})`,
          }}
        >
          <span ref={tilt} className="absolute inset-0 block">
            {/* the shadow on the floor under the floating envelope */}
            <span
              ref={groundSpot}
              aria-hidden="true"
              className="absolute z-0 block"
              style={{
                ...box,
                top: ENV_Y + H + 18,
                height: 34,
                transformOrigin: `${W / 2}px -${H / 2 + 18}px`,
              }}
            >
              <span
                ref={ground}
                className="absolute inset-x-6 inset-y-0 block rounded-[50%] bg-black opacity-25 blur-[16px]"
              />
            </span>
            <span ref={float} className="absolute inset-0 block">
              <span
                ref={back}
                className="absolute z-1 block drop-shadow-[0_12px_18px_rgb(0_0_0/0.14)]"
                style={{ ...box, transformOrigin: origin }}
              />
              <span
                ref={card}
                className="absolute z-2 block"
                style={{
                  ...box,
                  transformOrigin: `${CARD_X + CW / 2}px ${CARD_Y + CH / 2}px`,
                }}
              >
                <span
                  ref={cardShadow}
                  className="absolute block rounded-[14px] bg-black opacity-0 blur-[18px]"
                  style={{
                    left: CARD_X + 10,
                    top: CARD_Y + 14,
                    width: CW - 20,
                    height: CH - 20,
                  }}
                />
                <span
                  ref={cardBody}
                  className="absolute block drop-shadow-[0_3px_4px_rgb(0_0_0/0.22)]"
                  style={{ left: CARD_X, top: CARD_Y, width: CW, height: CH }}
                />
                <span
                  className="absolute block size-[86px] rotate-9 drop-shadow-[0_5px_7px_rgb(0_0_0/0.22)]"
                  style={{ left: CARD_X + CW - 60, top: CARD_Y - 30 }}
                >
                  <span
                    ref={patch}
                    className="invisible absolute inset-0 block opacity-0"
                  />
                </span>
                <span
                  className="absolute block size-[52px] -rotate-14 drop-shadow-[0_4px_6px_rgb(0_0_0/0.22)]"
                  style={{ left: CARD_X - 24, top: CARD_Y + CH - 30 }}
                >
                  <span
                    ref={smallStar}
                    className="invisible absolute inset-0 block opacity-0"
                  />
                </span>
              </span>
              <span
                ref={pocket}
                className="absolute z-3 block drop-shadow-[0_-3px_5px_rgb(0_0_0/0.16)]"
                style={{ ...box, transformOrigin: origin }}
              />
              <span
                ref={flapPart}
                className="absolute z-4 block [perspective:1400px] [perspective-origin:50%_0]"
                style={{ ...box, transformOrigin: origin }}
              >
                <span
                  ref={lift}
                  className="absolute top-0 left-0 block origin-top [transform-style:preserve-3d]"
                  style={{ width: W, height: FLAP_H }}
                >
                  <span
                    ref={flap}
                    className="absolute inset-0 block origin-top [transform-style:preserve-3d]"
                  >
                    <span className="absolute inset-0 block drop-shadow-[0_4px_5px_rgb(0_0_0/0.22)] [backface-visibility:hidden]">
                      <span ref={front} className="absolute inset-0 block" />
                      {/* the face darkens as it turns away from the light */}
                      <span
                        ref={frontShade}
                        className="absolute inset-0 block bg-black opacity-0 [clip-path:polygon(0_0,100%_0,50%_100%)]"
                      />
                    </span>
                    <span className="absolute inset-0 block [backface-visibility:hidden] [transform:rotateX(180deg)]">
                      <span ref={inside} className="absolute inset-0 block" />
                      <span
                        ref={insideShade}
                        className="absolute inset-0 block bg-black opacity-0 [clip-path:polygon(0_100%,100%_100%,50%_0)]"
                      />
                    </span>
                  </span>
                </span>
              </span>
              {/*
              the seal is on its own layer over the flap rather than inside the
              flap's 3D, where its peel tilted half of it behind the flap
            */}
              <span
                ref={sealSpot}
                className="absolute z-5 block"
                style={{
                  left: ENV_X + W / 2 - SEAL / 2,
                  top: ENV_Y + FLAP_H - SEAL / 2,
                  width: SEAL,
                  height: SEAL,
                }}
              >
                <span
                  ref={seal}
                  className="absolute inset-0 block drop-shadow-[0_3px_4px_rgb(0_0_0/0.3)]"
                />
              </span>
            </span>
          </span>
        </span>
      </button>
      <fieldset
        aria-label="Envelope"
        className={cn(
          "absolute bottom-4 left-1/2 z-10 m-0 flex min-w-0 -translate-x-1/2 gap-0.5 rounded-full border-0 bg-bg/80 p-0.5 ring-1 ring-stroke backdrop-blur-md transition-opacity duration-200",
          ready ? "opacity-100" : "opacity-0",
        )}
      >
        {STATES.map((st) => (
          <button
            key={st.name}
            type="button"
            aria-pressed={open === st.open}
            onClick={() => setTo(st.open)}
            className={SEGMENT}
          >
            {st.name}
          </button>
        ))}
      </fieldset>
    </div>
  );
}
