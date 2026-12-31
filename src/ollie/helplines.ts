/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/* Emergency and support numbers by country. Only numbers that have been checked are listed; anywhere else it is
   the local emergency number and findahelpline.com, a free international directory of crisis lines. */

export interface Country {
  /** used in a sentence */
  n: string;
  /** emergency wording */
  e: string;
  /** support lines: [name, number] */
  l: [string, string][];
  /** lines for under-18s */
  y?: [string, string][];
  yLast?: boolean;
}

export const COUNTRIES: Record<string, Country> = {
  // 800 SAKINA verified November 2026 against the Abu Dhabi Media Office announcement: 24/7, Arabic and
  // English, run by the Sakina network with the Department of Health Abu Dhabi.
  AE:{n:"the UAE", e:"999 (police) or 998 (ambulance)", l:[["800-HOPE, free mental health support (call or WhatsApp)","800 4673"],["800 SAKINA, free mental health support (24/7, Arabic and English)","800 725462"]], y:[["the Child Protection helpline","116 111"]], yLast:true},
  US:{n:"the US", e:"911", l:[["the 988 Suicide & Crisis Lifeline (call or text, 24/7)","988"]], y:[["Crisis Text Line (text HOME)","741741"]]},
  CA:{n:"Canada", e:"911", l:[["the 9-8-8 Suicide Crisis Helpline (call or text, 24/7)","988"]], y:[["Kids Help Phone","1-800-668-6868"]]},
  GB:{n:"the UK", e:"999", l:[["Samaritans (free, 24/7)","116 123"]], y:[["Childline (free)","0800 1111"]]},
  IE:{n:"Ireland", e:"112 or 999", l:[["Samaritans (free, 24/7)","116 123"]], y:[["Childline","1800 66 66 66"]]},
  AU:{n:"Australia", e:"000", l:[["Lifeline (24/7)","13 11 14"]], y:[["Kids Helpline (24/7)","1800 55 1800"]]},
  NZ:{n:"New Zealand", e:"111", l:[["Need to talk? (call or text, free, 24/7)","1737"]], y:[["Youthline","0800 376 633"]]},
  IN:{n:"India", e:"112", l:[["Tele-MANAS (free, 24/7)","14416"]], y:[["CHILDLINE","1098"]]},
  PK:{n:"Pakistan", e:"1122 (rescue) or 15 (police)", l:[], y:[["the Child Helpline","1121"]]},
  SA:{n:"Saudi Arabia", e:"911 (or 997 for an ambulance)", l:[]},
  QA:{n:"Qatar", e:"999", l:[["the national mental health helpline","16000"]]},
  KW:{n:"Kuwait", e:"112", l:[]},
  BH:{n:"Bahrain", e:"999", l:[]},
  OM:{n:"Oman", e:"9999", l:[]},
  JO:{n:"Jordan", e:"911", l:[]},
  LB:{n:"Lebanon", e:"112 (police) or 140 (Red Cross)", l:[["Embrace LifeLine","1564"]]},
  EG:{n:"Egypt", e:"123 (ambulance) or 122 (police)", l:[]},
  IL:{n:"Israel", e:"101 (ambulance) or 100 (police)", l:[["ERAN emotional first aid","1201"]]},
  TR:{n:"Türkiye", e:"112", l:[]},
  DE:{n:"Germany", e:"112", l:[["TelefonSeelsorge (free, 24/7)","0800 111 0 111"]], y:[["Nummer gegen Kummer","116 111"]]},
  FR:{n:"France", e:"112 or 15", l:[["3114, the national suicide prevention line (24/7)","3114"]]},
  ES:{n:"Spain", e:"112", l:[["Línea 024 (24/7)","024"]], y:[["Fundación ANAR","900 20 20 10"]]},
  IT:{n:"Italy", e:"112", l:[["Telefono Amico","02 2327 2327"]], y:[["Telefono Azzurro","19696"]]},
  NL:{n:"the Netherlands", e:"112", l:[["113 Zelfmoordpreventie (free, 24/7)","0800 0113"]], y:[["De Kindertelefoon","0800 0432"]]},
  BE:{n:"Belgium", e:"112", l:[["the Zelfmoordlijn","1813"]]},
  SE:{n:"Sweden", e:"112", l:[["Självmordslinjen","90101"]], y:[["BRIS","116 111"]]},
  NO:{n:"Norway", e:"113 (ambulance) or 112 (police)", l:[["Mental Helse","116 123"]], y:[["Alarmtelefonen for barn og unge","116 111"]]},
  DK:{n:"Denmark", e:"112", l:[["Livslinien","70 201 201"]], y:[["BørneTelefonen","116 111"]]},
  FI:{n:"Finland", e:"112", l:[["the MIELI Crisis Helpline","09 2525 0111"]]},
  CH:{n:"Switzerland", e:"144 (ambulance) or 112", l:[["Die Dargebotene Hand / La Main Tendue","143"]], y:[["Pro Juventute","147"]]},
  AT:{n:"Austria", e:"144 (ambulance) or 112", l:[["TelefonSeelsorge","142"]], y:[["Rat auf Draht","147"]]},
  PT:{n:"Portugal", e:"112", l:[]},
  PL:{n:"Poland", e:"112", l:[["the crisis support line","116 123"]], y:[["the youth helpline","116 111"]]},
  UA:{n:"Ukraine", e:"103 (ambulance) or 112", l:[]},
  RU:{n:"Russia", e:"112", l:[]},
  ZA:{n:"South Africa", e:"10177 (ambulance), 10111 (police) or 112 from a mobile", l:[["SADAG (free)","0800 567 567"]], y:[["Childline","116"]]},
  KE:{n:"Kenya", e:"999 or 112", l:[]},
  NG:{n:"Nigeria", e:"112", l:[]},
  PH:{n:"the Philippines", e:"911", l:[["the NCMH Crisis Hotline","1553"]]},
  SG:{n:"Singapore", e:"995 (ambulance) or 999 (police)", l:[["SOS (Samaritans of Singapore, 24/7)","1767"]], y:[["Tinkle Friend","1800 274 4788"]]},
  MY:{n:"Malaysia", e:"999", l:[["Befrienders KL","03-7627 2929"]], y:[["Talian Kasih","15999"]]},
  HK:{n:"Hong Kong", e:"999", l:[["Samaritan Befrienders Hong Kong (24/7)","2389 2222"]]},
  CN:{n:"China", e:"120 (ambulance) or 110 (police)", l:[["the national mental health hotline","12356"]]},
  JP:{n:"Japan", e:"119 (ambulance) or 110 (police)", l:[["Yorisoi Hotline (free, 24/7)","0120-279-338"]], y:[["Childline Japan","0120-99-7777"]]},
  KR:{n:"South Korea", e:"119", l:[["109, the suicide prevention line (24/7)","109"]], y:[["the youth helpline","1388"]]},
  ID:{n:"Indonesia", e:"112", l:[]},
  LK:{n:"Sri Lanka", e:"1990 (ambulance) or 119 (police)", l:[["CCCline","1333"]]},
  BD:{n:"Bangladesh", e:"999", l:[]},
  NP:{n:"Nepal", e:"102 (ambulance) or 100 (police)", l:[]},
  BR:{n:"Brazil", e:"192 (ambulance) or 190 (police)", l:[["CVV (free, 24/7)","188"]]},
  MX:{n:"Mexico", e:"911", l:[["Línea de la Vida (free, 24/7)","800 911 2000"]]},
  AR:{n:"Argentina", e:"107 (ambulance) or 911", l:[]}
};

export const DIRECTORY = "findahelpline.com";

/** Time zone to country, for the zones people in these countries actually use. */
const TZ: Record<string, string> = {"Asia/Dubai":"AE","Asia/Muscat":"OM","Asia/Riyadh":"SA","Asia/Qatar":"QA","Asia/Bahrain":"BH","Asia/Kuwait":"KW","Asia/Kolkata":"IN","Asia/Calcutta":"IN",
  "Asia/Karachi":"PK","Asia/Manila":"PH","Asia/Singapore":"SG","Asia/Kuala_Lumpur":"MY","Asia/Kuching":"MY","Asia/Tokyo":"JP","Asia/Seoul":"KR","Asia/Shanghai":"CN",
  "Asia/Chongqing":"CN","Asia/Urumqi":"CN","Asia/Hong_Kong":"HK","Asia/Amman":"JO","Asia/Beirut":"LB","Asia/Jerusalem":"IL","Asia/Tel_Aviv":"IL","Asia/Colombo":"LK",
  "Asia/Dhaka":"BD","Asia/Kathmandu":"NP","Asia/Jakarta":"ID","Asia/Makassar":"ID","Asia/Jayapura":"ID","Africa/Cairo":"EG","Africa/Johannesburg":"ZA","Africa/Nairobi":"KE",
  "Africa/Lagos":"NG","Europe/London":"GB","Europe/Belfast":"GB","Europe/Dublin":"IE","Europe/Berlin":"DE","Europe/Paris":"FR","Europe/Madrid":"ES","Atlantic/Canary":"ES",
  "Europe/Rome":"IT","Europe/Amsterdam":"NL","Europe/Brussels":"BE","Europe/Stockholm":"SE","Europe/Oslo":"NO","Europe/Copenhagen":"DK","Europe/Helsinki":"FI",
  "Europe/Zurich":"CH","Europe/Vienna":"AT","Europe/Lisbon":"PT","Europe/Warsaw":"PL","Europe/Istanbul":"TR","Europe/Kiev":"UA","Europe/Kyiv":"UA","Europe/Moscow":"RU",
  "Pacific/Auckland":"NZ","America/Sao_Paulo":"BR","America/Mexico_City":"MX","America/Monterrey":"MX","America/Cancun":"MX","America/Tijuana":"MX","America/Argentina/Buenos_Aires":"AR",
  "America/Toronto":"CA","America/Vancouver":"CA","America/Edmonton":"CA","America/Winnipeg":"CA","America/Halifax":"CA","America/St_Johns":"CA","America/Regina":"CA","America/Montreal":"CA",
  "America/New_York":"US","America/Chicago":"US","America/Denver":"US","America/Los_Angeles":"US","America/Phoenix":"US","America/Anchorage":"US","America/Detroit":"US",
  "America/Boise":"US","America/Indiana/Indianapolis":"US","America/Kentucky/Louisville":"US","Pacific/Honolulu":"US"};

export interface Where { country?: string; young?: boolean }

export function detectCountry(zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "", locale = Intl.DateTimeFormat().resolvedOptions().locale || ""): string {
  if (TZ[zone]) return TZ[zone];
  if (/^Australia\//.test(zone)) return "AU";
  return /[-_]([A-Z]{2})\b/.exec(locale)?.[1] ?? "";
}

/** Numbers for where this person is. */
export class Helplines {
  constructor(private where: () => Where = () => ({})) {}
  get code(): string {
    return this.where().country || detectCountry();
  }
  private get c(): Country | undefined {
    return COUNTRIES[this.code];
  }
  get young(): boolean {
    return !!this.where().young;
  }
  get place(): string {
    return this.c?.n ?? "";
  }
  get emergency(): string {
    return this.c?.e ?? "your local emergency number";
  }
  /** for a medical emergency: the ambulance number where it has its own */
  get ambulance(): string {
    const e = this.emergency;
    return /(\d{2,5}) \((?:ambulance|rescue)\)/.exec(e)?.[1] ?? /or (\d{2,5}) for an ambulance/.exec(e)?.[1] ?? /(\d{2,5}) \(Red Cross\)/.exec(e)?.[1] ?? e.replace(/ \([^)]*\)/g, "").replace(/^(\d+), .*or 112 from a mobile$/, "$1 or 112");
  }
  /** support lines, the ones for young people first where that applies */
  lines(): [string, string][] {
    const c = this.c;
    if (!c) return [];
    if (!this.young || !c.y) return c.l;
    return c.yLast ? [...c.l, ...c.y] : [...c.y, ...c.l];
  }
  get support(): string {
    const l = this.lines()[0];
    return l ? `In ${this.place} you can also call ${brief(l)}.` : `You can find a free, confidential support line at ${DIRECTORY}.`;
  }
  get youth(): string {
    const y = this.c?.y?.[0];
    return y && this.young ? `${y[0]} on ${y[1]}` : "";
  }
  /** The paragraph in every crisis reply. */
  get crisis(): string {
    const lines = this.lines();
    const out: string[] = [];
    if (lines.length) out.push(`In ${this.place}, you can reach ${lines.slice(0, 2).map(brief).join(", or ")}.`);
    out.push(`If you might act on these thoughts, or you're in danger, call ${this.emergency} now.`);
    if (!lines.length) out.push(`You can find a free, confidential helpline ${this.c ? `in ${this.place}` : "wherever you are"} at ${DIRECTORY}.`);
    out.push(this.young ? "Please also tell a parent, a teacher or another adult you trust, today if you can." : "If you can, tell someone you trust how you're feeling.");
    return out.join(" ");
  }
  /** What the card on screen shows. */
  card(medical = false): { place: string; emergency: string; lines: [string, string][]; directory: string } {
    if (medical) return { place: this.place.replace(/^the /, ""), emergency: `${this.ambulance} (ambulance)`, lines: [], directory: "" };
    return { place: this.place.replace(/^the /, ""), emergency: this.emergency, lines: this.lines(), directory: DIRECTORY };
  }
}

/** "800 HOPE on 800 4673, free": the name and number as they are said. The card has the rest. */
function brief([name, number]: [string, string]): string {
  const n = name.replace(/\s*\([^)]*\)/g, "").replace(/, free .*$/, "").replace(/-HOPE/, " HOPE").trim();
  return n.replace(/\D/g, "") === number.replace(/\D/g, "") ? n : `${n} on ${number}`;
}

export function countryList(): { code: string; name: string }[] {
  let names: Intl.DisplayNames | undefined;
  try {
    names = new Intl.DisplayNames(["en"], { type: "region" });
  } catch {
    /* very old runtimes */
  }
  return Object.keys(COUNTRIES)
    .map((code) => ({ code, name: names?.of(code) ?? COUNTRIES[code].n.replace(/^the /, "") }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
