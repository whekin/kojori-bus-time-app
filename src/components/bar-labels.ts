/** Between two labels that stand beside each other. */
const APART = 8;

/** Where a label starts so that it stands in the middle of its mark, yet never outside the bar. */
export function labelStart(mark: number, label: number, bar: number) {
  return Math.max(0, Math.min(mark - label / 2, bar - label));
}

/** Whether the labels of two marks have room beside each other. If not, both are told in one. */
export function fitApart([first, second]: readonly [mark: number, mark: number], [one, other]: readonly [label: number, label: number], bar: number) {
  return labelStart(second, other, bar) - labelStart(first, one, bar) >= one + APART;
}
