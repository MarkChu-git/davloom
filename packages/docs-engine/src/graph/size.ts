// The size of the map. The placeholder the page's HTML holds (GraphView.tsx) is as tall as the
// chart that replaces it, so nothing below the map moves when the chart arrives; StyleX reads only
// literal values, so it writes these out, with the line under the map (`STATUS_ROOM`) added.

/** The window width below which the map is laid out taller than it is wide, and drawn taller. */
export const NARROW_QUERY = "(max-width: 40rem)";

/** The height of the map in a wide window, in pixels, and the width over the height it is laid out for. */
export const WIDE_HEIGHT = 440;
export const WIDE_ASPECT = 2;

/** The height of the map in a narrow window, in pixels, and the width over the height it is laid out for. */
export const NARROW_HEIGHT = 600;
export const NARROW_ASPECT = 0.55;

/** The room the line under the map takes: two lines of small text and the gap above them. */
export const STATUS_ROOM = "3.25rem";
