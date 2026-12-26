/**
 * TTC writes one metro station five ways: M/S "Isani", M/S Isani, "Isani" M/S, Isani M/S, Metro Station Isani.
 * The app says it as people do.
 */
const TYPOS: Record<string, string> = {
  Sarajisvhili: 'Sarajishvili', Techinacal: 'Technical', Grmaghele: 'Ghrmaghele', Ghrmagele: 'Ghrmaghele',
};
const METRO = /(?:M\/S|Metro Station)\s+"?([^"()]+?)"?(?=$|\s*\(|,)|"?([^"()]+?)"?\s+M\/S(?=$|\s*\(|,)/;
const GEORGIAN_METRO = /მ\/ს\s*[„"]?([^"“”„()]+?)["“”]?(?=$|\s*\(|\s+-\s)/;

/** Each end of a line by itself: "M/S Didube - Zahesi" names two places. */
function eachEnd(name: string, tidy: (end: string) => string) {
  return name.split(/\s+-\s+/).map(tidy).join(' – ');
}

/** The station in a name, spelled right, and what is around it; null for a name without one. */
export function metroIn(name: string) {
  const found = METRO.exec(name);
  if (!found) return null;
  const station = (found[1] ?? found[2])!.trim().replace(/\S+/g, word => TYPOS[word] ?? word);
  return { before: name.slice(0, found.index), station, after: name.slice(found.index + found[0].length) };
}

export function tidyEnglish(name: string) {
  return eachEnd(name.replace(/\s*✈/, '').replace(/\s+H\/B$/, '').replace(/\s+/g, ' ').trim(), end => {
    const metro = metroIn(end);
    if (!metro) return end;
    // Two stations are numbered: "Station Square 1".
    const [, station, number = ''] = /^(.*?)( \d+)?$/.exec(metro.station)!;
    return `${metro.before}${station} Metro${number}${metro.after}`;
  });
}

export function tidyGeorgian(name: string) {
  return name.replace(/\s*✈/, '').replace(/\s+/g, ' ').trim().replace(GEORGIAN_METRO, 'მეტრო $1');
}
