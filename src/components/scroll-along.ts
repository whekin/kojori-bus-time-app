/** What the rider tapped, and what is about to change around it. All in dp, the row from the top of what can be seen. */
export type Movement = {
  /** How far the list is scrolled. */
  scrolled: number;
  /** How far it can be, once everything has moved. */
  most: number;
  /** How much of the list can be seen, down to the tab bar. */
  seen: number;
  top: number;
  bottom: number;
  /** How much what stands above the row grows, less than zero when it closes. */
  above: number;
  /** How much the row itself grows downwards. */
  own: number;
};

/**
 * Where the list has to scroll while things in it open and close, so that the tapped row stays under the finger. Only
 * what the row opens to may push it: when that would end below the edge, the row goes up as far as is needed.
 */
export function scrollAlong({ scrolled, most, seen, top, bottom, above, own }: Movement) {
  const within = (y: number) => Math.min(Math.max(y, 0), Math.max(most, 0));
  const held = within(scrolled + above);
  const moved = above - (held - scrolled);
  const hidden = Math.min(bottom + moved + own - seen, top + moved);
  return within(held + Math.max(hidden, 0));
}
