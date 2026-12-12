/** Georgian has no letter case; its uppercase form is the Mtavruli display script. */
const GEORGIAN = /[ა-ჿ]/;

export function capitalize(label: string) {
  const first = label.charAt(0);
  return GEORGIAN.test(first) ? label : first.toLocaleUpperCase() + label.slice(1);
}
