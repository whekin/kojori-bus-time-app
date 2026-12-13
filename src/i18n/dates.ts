/**
 * Dates in the app language. Chrome ships without Georgian date names and some
 * Android builds lack them too, so `toLocaleDateString('ka-GE')` quietly falls
 * back to English ("December 2026"). Georgian is written here by hand, in the
 * CLDR patterns ("13 დეკ., 2026", "კვი, 13 დეკ.", "დეკემბერი, 2026"); English
 * and Russian go through Intl as before.
 */

export type DateLanguage = 'en' | 'ka' | 'ru';

export type DateOptions = {
  weekday?: 'short' | 'long';
  day?: 'numeric' | '2-digit';
  month?: 'short' | 'long';
  year?: 'numeric';
  hour?: '2-digit';
  minute?: '2-digit';
  /** Only UTC or the device's own zone. */
  timeZone?: 'UTC';
};

const KA_MONTHS = [
  'იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი',
  'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი',
];
const KA_MONTHS_SHORT = [
  'იან.', 'თებ.', 'მარ.', 'აპრ.', 'მაი.', 'ივნ.',
  'ივლ.', 'აგვ.', 'სექ.', 'ოქტ.', 'ნოე.', 'დეკ.',
];
/** Sunday first, as Date.getDay(). */
const KA_WEEKDAYS = ['კვირა', 'ორშაბათი', 'სამშაბათი', 'ოთხშაბათი', 'ხუთშაბათი', 'პარასკევი', 'შაბათი'];
const KA_WEEKDAYS_SHORT = ['კვი', 'ორშ', 'სამ', 'ოთხ', 'ხუთ', 'პარ', 'შაბ'];

export function dateLocale(language: string) {
  return language === 'ka' ? 'ka-GE' : language === 'ru' ? 'ru-RU' : 'en-GB';
}

const pad = (n: number) => String(n).padStart(2, '0');

function formatGeorgian(date: Date, options: DateOptions) {
  const utc = options.timeZone === 'UTC';
  const day = utc ? date.getUTCDate() : date.getDate();
  const month = utc ? date.getUTCMonth() : date.getMonth();
  const year = utc ? date.getUTCFullYear() : date.getFullYear();
  const weekday = utc ? date.getUTCDay() : date.getDay();
  const hours = utc ? date.getUTCHours() : date.getHours();
  const minutes = utc ? date.getUTCMinutes() : date.getMinutes();

  const monthName = options.month === 'long' ? KA_MONTHS[month] : options.month === 'short' ? KA_MONTHS_SHORT[month] : null;
  const dayText = options.day === '2-digit' ? pad(day) : options.day ? String(day) : null;

  let text = '';
  if (dayText && monthName) text = `${dayText} ${monthName}`;
  else if (monthName) text = monthName;
  else if (dayText) text = dayText;
  if (options.year) text = text ? `${text}, ${year}` : String(year);
  if (options.weekday) {
    const name = (options.weekday === 'long' ? KA_WEEKDAYS : KA_WEEKDAYS_SHORT)[weekday];
    text = text ? `${name}, ${text}` : name;
  }
  if (options.hour || options.minute) {
    const time = `${pad(hours)}:${pad(minutes)}`;
    text = text ? `${text}, ${time}` : time;
  }
  return text;
}

/** `date.toLocaleString` in the app language, Georgian included. */
export function formatDate(date: Date, language: DateLanguage, options: DateOptions) {
  if (language === 'ka') return formatGeorgian(date, options);
  return date.toLocaleString(dateLocale(language), options);
}
