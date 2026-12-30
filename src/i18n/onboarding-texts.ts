import type { ResolvedLanguage } from './languages';

/**
 * Texts of the first launch, the hints and the web app's start: English, Russian, Georgian. They are a file of their own
 * because they come and go together. What the rest of the app says as well is in translations.ts.
 */
export const onboardingTexts = {
  // A look at one line, without a trip
  nearbyBuses: ['Buses nearby', 'Автобусы рядом', 'ავტობუსები ახლოს'],
  nextRides: ['Next departures', 'Ближайшие рейсы', 'უახლოესი რეისები'],
  saveRide: ['Save trip', 'Сохранить поездку', 'მგზავრობის შენახვა'],
  unknownTime: ['Time unavailable', 'Время неизвестно', 'დრო უცნობია'],
  mayStillCome: ['That doesn’t mean there are no buses. We’ll keep asking TTC.', 'Это не значит, что автобусов нет. Мы продолжаем спрашивать TTC.', 'ეს არ ნიშნავს, რომ ავტობუსები არ დადის. TTC-ს ისევ ვკითხავთ.'],
  previousEstimate: ['Earlier TTC estimate', 'Прежний прогноз TTC', 'TTC-ის წინა პროგნოზი'],
  // First screen
  firstTitle: ['Let’s find your bus', 'Найдём ваш автобус', 'ვიპოვოთ თქვენი ავტობუსი'],
  firstNote: ['Or metro, minibus, cable car. You’ll see when it comes and where it is now.', 'Или метро, маршрутку, канатку. Видно, когда придёт и где он сейчас.', 'ან მეტრო, მიკროავტობუსი, საბაგირო. ნახავთ, როდის მოვა და სად არის ახლა.'],
  showNear: ['Show buses near me', 'Показать автобусы рядом', 'ახლომდებარე ავტობუსები'],
  whyPhone: ['The phone will ask for your location. It stays on the phone.', 'Телефон спросит про геолокацию. Она останется в телефоне.', 'ტელეფონი მდებარეობას გკითხავთ. ის ტელეფონშივე დარჩება.'],
  whyBrowser: ['The browser will ask for your location. It stays on this device.', 'Браузер спросит про геолокацию. Она останется на устройстве.', 'ბრაუზერი მდებარეობას გკითხავთ. ის მოწყობილობაშივე დარჩება.'],
  field: ['Number, stop or place', 'Номер, остановка, место', 'ნომერი, გაჩერება, ადგილი'],
  toKojori: ['To Kojori', 'В Коджори', 'კოჯორში'],
  toTbilisi: ['To Tbilisi', 'В Тбилиси', 'თბილისში'],
  justMap: ['Just look at the map', 'Просто посмотреть карту', 'უბრალოდ რუკის ნახვა'],
  // Near you
  tapYours: ['Tap the one you take', 'Нажмите на свой', 'შეეხეთ თქვენსას'],
  findNumber: ['Find a number', 'Найти номер', 'ნომრის ძებნა'],
  notHere: ['{q} does not stop here. Search all of Tbilisi', '{q} здесь не ходит. Искать по всему Тбилиси', '{q} აქ არ ჩერდება. ძებნა მთელ თბილისში'],
  searchAll: ['Not here? Search all of Tbilisi', 'Нет вашего? Искать по всему Тбилиси', 'არ ჩანს? ძებნა მთელ თბილისში'],
  walk: ['{n} min walk', '{n} мин пешком', '{n} წთ ფეხით'],
  whichYours: ['Which one is yours?', 'Какой автобус ваш?', 'რომელია თქვენი ავტობუსი?'],
  typeIt: ['Type a number, a stop or a place. No location needed.', 'Введите номер, остановку или место. Геолокация не нужна.', 'ჩაწერეთ ნომერი, გაჩერება ან ადგილი. მდებარეობა საჭირო არ არის.'],
  knownPlaces: ['Or start from a place you know', 'Или начните со знакомого места', 'ან დაიწყეთ ნაცნობი ადგილიდან'],
  whichStop: ['Which stop is yours?', 'Какая остановка ваша?', 'რომელია თქვენი გაჩერება?'],
  onlyArea: ['The phone gave only the area. Tap your stop.', 'Телефон знает только район. Нажмите на свою остановку.', 'ტელეფონმა მხოლოდ უბანი იცის. შეეხეთ თქვენს გაჩერებას.'],
  nothingNear: ['Nothing near you yet', 'Рядом пока ничего', 'ახლოს ჯერ არაფერია'],
  outside: ['You seem to be outside Tbilisi. Type where you’ll go, or look at the map.', 'Похоже, вы не в Тбилиси. Введите, куда поедете, или посмотрите карту.', 'როგორც ჩანს, თბილისში არ ხართ. ჩაწერეთ, სად წახვალთ, ან ნახეთ რუკა.'],
  finding: ['Finding you…', 'Ищем, где вы…', 'გეძებთ…'],
  typeInstead: ['I’ll type it instead', 'Лучше введу сам', 'თვითონ ჩავწერ'],
  nearest: ['nearest to you', 'ближайшая к вам', 'თქვენთან უახლოესი'],
  // Search and places
  lines: ['Lines', 'Маршруты', 'მარშრუტები'],
  getOnHere: ['I get on here', 'Сажусь здесь', 'აქ ჩავჯდები'],
  goingThere: ['I’m going there', 'Еду туда', 'იქ მივდივარ'],
  findOnMap: ['Find it on the map', 'Найти на карте', 'რუკაზე პოვნა'],
  lineCount: ['{n} lines', 'Маршрутов: {n}', 'მარშრუტები: {n}'],
  tapStop: ['Tap a stop in the list or on the map', 'Нажмите на остановку в списке или на карте', 'შეეხეთ გაჩერებას სიაში ან რუკაზე'],
  direct: ['Goes there without a change', 'Едет туда без пересадки', 'მიდის გადაჯდომის გარეშე'],
  getOff: ['get off at {s}', 'выйти: {s}', 'ჩამოსვლა: {s}'],
  noDirect: ['No direct line from right here', 'Прямо отсюда без пересадки не доехать', 'აქედან იქ პირდაპირ არაფერი მიდის'],
  fartherAway: ['These go there from a stop farther away', 'Идут туда с остановки подальше', 'უფრო შორი გაჩერებიდან მიდის'],
  withChanges: ['With changes: Google Maps', 'С пересадкой: Google Карты', 'გადაჯდომით: Google Maps'],
  tapYourStop: ['Tap your stop', 'Нажмите на остановку', 'შეეხეთ გაჩერებას'],
  whatLeaves: ['You’ll see what leaves from it', 'Покажем, что от неё идёт', 'ნახავთ, რა გადის იქიდან'],
  whereBack: ['Where do you board on the way back?', 'Где садитесь на обратном пути?', 'სად ჯდებით უკან?'],
  // After the first bus
  saved: ['Saved. Gzaap will open here', 'Сохранено. Gzaap откроется здесь', 'შენახულია. Gzaap აქ გაიხსნება'],
  goesToo: ['{n} goes there too', '{n} тоже туда', '{n}-იც იქ მიდის'],
  goingBack: ['Going back too?', 'Поедете и обратно?', 'უკანაც ბრუნდებით?'],
  addBack: ['Add the way back, and this arrow will turn the trip around.', 'Добавьте обратную дорогу, и эта стрелка развернёт поездку.', 'დაამატეთ უკანა გზა და ეს ისარი მგზავრობას შეაბრუნებს.'],
  add: ['Add', 'Добавить', 'დამატება'],
  turnsAround: ['This arrow turns the trip around', 'Эта стрелка разворачивает поездку', 'ეს ისარი მგზავრობას აბრუნებს'],
  tapAnyStop: ['Tap any stop to see its buses', 'Нажмите на любую остановку: покажем её автобусы', 'შეეხეთ ნებისმიერ გაჩერებას და ნახავთ მის ავტობუსებს'],
  usualTime: ['When it usually comes. Tap to compare with TTC', 'Так он приходит обычно. Нажмите и сравните с TTC', 'ასე მოდის ჩვეულებრივ. შეეხეთ და შეადარეთ TTC-ს'],
  widgetTitle: ['Put it on the home screen', 'На главный экран', 'მთავარ ეკრანზე'],
  widgetNote: ['Next bus without opening the app', 'Ближайший автобус без открытия приложения', 'შემდეგი ავტობუსი აპის გაუხსნელად'],
  followStays: ['It stays on your lock screen until it comes.', 'Он останется на экране блокировки, пока не придёт.', 'დაბლოკილ ეკრანზე დარჩება, სანამ მოვა.'],
  followAsks: ['The phone will ask to allow notifications.', 'Телефон спросит про уведомления.', 'ტელეფონი შეტყობინებებზე გკითხავთ.'],
  follow: ['Follow', 'Следить', 'დაწყება'],
  alsoAdded: ['Added. Any of them will do now', 'Добавлено. Теперь подойдёт любой', 'დაემატა. ახლა ნებისმიერი გამოდგება'],
  backAdded: ['The way back is there', 'Обратная дорога добавлена', 'უკანა გზა დაემატა'],
  // Something is missing
  offline: ['No internet', 'Нет интернета', 'ინტერნეტი არ არის'],
  offlineNote: ['Lines and stops are here already. Minutes will come with the connection.', 'Маршруты и остановки уже здесь. Минуты появятся со связью.', 'მარშრუტები და გაჩერებები უკვე აქაა. წუთები კავშირთან ერთად გამოჩნდება.'],
  silent: ['TTC isn’t answering', 'TTC не отвечает', 'TTC არ პასუხობს'],
  silentNote: ['Pick your bus anyway. Minutes will come by themselves.', 'Выбрать автобус можно и так. Минуты появятся сами.', 'ავტობუსი მაინც აირჩიეთ. წუთები თავისით გამოჩნდება.'],
  tripSaved: ['Your trip is saved', 'Поездка сохранена', 'მგზავრობა შენახულია'],
  timesOnline: ['Its times will come once you’re online.', 'Время появится, когда будет интернет.', 'დრო გამოჩნდება, როცა ინტერნეტი იქნება.'],
  timesTtc: ['Its times will come as soon as TTC answers.', 'Время появится, как только TTC ответит.', 'დრო გამოჩნდება, როგორც კი TTC გვიპასუხებს.'],
  // After the update
  newsTitle: ['Kojoring Time is now Gzaap', 'Kojoring Time теперь Gzaap', 'Kojoring Time ახლა Gzaap-ია'],
  newsNote: ['Your trips, stops and settings are all here.', 'Ваши поездки, остановки и настройки на месте.', 'თქვენი მგზავრობები, გაჩერებები და პარამეტრები ადგილზეა.'],
  newsMap: ['Map and buses on one screen', 'Карта и автобусы вместе', 'რუკა და ავტობუსები ერთად'],
  newsMapNote: ['Pull the sheet up or down.', 'Потяните лист вверх или вниз.', 'ფურცელი აწიეთ ან ჩამოწიეთ.'],
  newsTimes: ['380 and 316 as they really come', '380 и 316, как они ходят на деле', '380 და 316 რეალური დროით'],
  newsTimesNote: ['We watched them for a month.', 'Мы наблюдали за ними месяц.', 'ერთი თვე ვაკვირდებოდით.'],
  newsAny: ['Any bus, metro or cable car', 'Любой автобус, метро, канатка', 'ნებისმიერი ავტობუსი და მეტრო'],
  newsAnyNote: ['Add it below your trips.', 'Добавьте под своими поездками.', 'დაამატეთ თქვენს მგზავრობებთან.'],
  newsGo: ['Show my trips', 'К моим поездкам', 'ჩემი მგზავრობები'],
  // Web
  keepTrip: ['Keep this trip', 'Сохраните эту поездку', 'შეინახეთ ეს მგზავრობა'],
  putHome: ['Put Gzaap on the Home Screen', 'Добавьте Gzaap на экран «Домой»', 'დაამატეთ Gzaap მთავარ ეკრანზე'],
  safariForgets: ['Safari may forget a site after a week. The icon keeps your trip and works offline.', 'Safari может забыть сайт через неделю. Значок хранит поездку и работает без сети.', 'Safari-მ საიტი შეიძლება ერთ კვირაში დაივიწყოს. ხატულა მგზავრობას ინახავს და უინტერნეტოდაც მუშაობს.'],
  tapShare: ['Tap Share in Safari', 'Нажмите «Поделиться» в Safari', 'Safari-ში შეეხეთ „გაზიარებას“'],
  chooseAdd: ['Choose “Add to Home Screen”', 'Выберите «На экран „Домой“»', 'აირჩიეთ „მთავარ ეკრანზე დამატება“'],
  showHow: ['Show how', 'Показать как', 'როგორ?'],
  gotIt: ['Got it', 'Понятно', 'გასაგებია'],
  takeAlong: ['Take it with you', 'Возьмите с собой', 'თან წაიღეთ'],
  scan: ['Scan with your phone: it opens with this trip.', 'Наведите камеру телефона: он откроется с этой поездкой.', 'დაასკანერეთ ტელეფონით: ეს მგზავრობა გაიხსნება.'],
} satisfies Record<string, [en: string, ru: string, ka: string]>;

export type OnboardingText = keyof typeof onboardingTexts;
const COLUMN: Record<ResolvedLanguage, 0 | 1 | 2> = { en: 0, ru: 1, ka: 2 };

export function onboardingText(key: OnboardingText, language: ResolvedLanguage, params: Record<string, string | number> = {}) {
  // English has a word of its own for one line; the other two languages count without one.
  if (key === 'lineCount' && language === 'en' && params.n === 1) return '1 line';
  return onboardingTexts[key][COLUMN[language]].replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? ''));
}
