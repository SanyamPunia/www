import { Figure } from "./figure";

/*
 * The lab's stage. The figure, its physics and its pen are shared with the
 * mascot on the home page's rule, so `figure.tsx` holds all of it and this is
 * the lab's variant.
 */
export default function StickFigure() {
  return <Figure variant="lab" />;
}
