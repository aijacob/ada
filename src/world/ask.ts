import type { Kind } from "./events.js";

/** World questions and requests, in everyday words. Pure. */
export interface WorldAsk {
  action: "events" | "globe" | "close" | "station" | "passes" | "planes" | "cameras" | "next_camera" | "watch" | "unwatch" | "watching";
  kinds?: Kind[];
  place?: string;
  /** hours back */
  hours?: number;
  biggest?: boolean;
  words?: string;
}

const KINDS: [RegExp, Kind[]][] = [
  [/^(?:earth ?quakes?|quakes?|tremors?|seismic activity)$/, ["earthquake"]],
  [/^tsunamis?(?: (?:warnings?|alerts?|threats?|risk))?$/, ["tsunami"]],
  [/^(?:(?:tropical )?storms?|hurricanes?|typhoons?|cyclones?)$/, ["storm"]],
  [/^(?:(?:wild|forest|bush)[ -]?fires?|fires?)$/, ["wildfire"]],
  [/^(?:volcano(?:e?s)?|volcanic eruptions?|eruptions?|erupting volcano(?:e?s)?|volcanoes erupting)$/, ["volcano"]],
  [/^floods?(?:ing)?$/, ["flood"]],
  [/^droughts?$/, ["drought"]],
  [/^(?:(?:natural )?disasters?|(?:big )?emergenc(?:y|ies)|(?:disaster )?alerts?)$/, []],
];
const kindsOf = (s: string): Kind[] | null => KINDS.find(([re]) => re.test(s.trim()))?.[1] ?? null;
const HAZARD = "((?:tropical )?storms?|hurricanes?|typhoons?|cyclones?|earth ?quakes?|quakes?|tremors?|tsunamis?(?: (?:warnings?|alerts?|threats?|risk))?|(?:(?:wild|forest|bush)[ -]?)?fires?|volcano(?:e?s)?(?: erupting)?|(?:volcanic )?eruptions?|erupting volcano(?:e?s)?|floods?(?:ing)?|droughts?|(?:natural )?disasters?|(?:disaster )?alerts?)";
const WHEN = "(?: (?:right )?now| today| tonight| lately| recently| at the moment| (?:in )?(?:the |this )?(?:last|past) (?:hour|few hours|24 hours|day|few days|week)| this (?:week|morning|afternoon|evening)| yesterday| just now)?";
const hoursOf = (s: string): number | undefined => (/just now|(?:last|past) hour/.test(s) ? 2 : /few hours|this (?:morning|afternoon|evening)|tonight/.test(s) ? 12 : /yesterday/.test(s) ? 48 : /week|few days|lately|recently/.test(s) ? 168 : /today|24 hours|(?:last|past) day/.test(s) ? 24 : undefined);
const HERE = /^(?:me|here|us|home|my (?:place|home|house|area|city))$/;
const spot = (s: string | undefined) => (!s ? undefined : HERE.test(s.trim()) ? "" : s.trim().replace(/^the (?=[a-z]+$)/, ""));

export function worldAsk(raw: string): WorldAsk | null {
  const t = raw.toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "")
    .replace(/^(?:(?:hey |ok |okay )?(?:ada|aida)[,\s]+)?(?:(?:please|can you|could you|would you|will you|i want to|i'd like to) )*/, "").replace(/(?: please| for me| thanks| thank you)+$/, "").trim();
  if (!t || t.length > 160) return null;

  // ---- the globe
  if (/^(?:show(?: me)?|open|bring up|pull up|see|display|spin up)(?: me)? (?:the |a )?(?:globe|(?:live )?world map|map of the world|world|planet|earth|hologram(?: globe)?|marsad)$|^(?:globe|marsad)$/.test(t)) return { action: "globe" };
  if (/^(?:close|hide|put away|dismiss|exit|stop) (?:the )?(?:globe|world map|planet|marsad|(?:traffic |road |public )?cameras?|camera view)$/.test(t)) return { action: "close" };
  let m = /^(?:show(?: me)?|find|fly (?:me )?to|take me to|spin to|go to|zoom (?:in )?(?:to|on)|point to|where(?:'s| is)) (.{2,60}?) on (?:the )?(?:globe|world map|planet|marsad)$|^(?:fly (?:me )?to|spin (?:the globe )?to) (.{2,60})$/.exec(t);
  if (m) return { action: "globe", place: m[1] ?? m[2] };

  // ---- up there
  const ISS = "(?:the )?(?:international )?(?:space station|iss)";
  if (new RegExp(`^(?:where(?:'s| is)|show(?: me)?|find|track|locate|follow) ${ISS}(?: right)?(?: now| at the moment)?$|^what(?:'s| is) ${ISS} (?:over|above|passing over)(?: right)?(?: now)?$`).test(t)) return { action: "station" };
  m = new RegExp(`^(?:when (?:can|will|could) (?:i|we) (?:next )?(?:see|spot) ${ISS}|when (?:is|does|will) ${ISS} (?:next )?(?:pass(?:ing|es)?|be|come|fly|go)(?: over| above| overhead| visible)*|(?:can|will) (?:i|we) see ${ISS}|next (?:pass of ${ISS}|${ISS} pass))(?: (?:over|from|in|above|at) (.{2,40}?))?(?: tonight| tomorrow| this week| today)?$`).exec(t);
  if (m) return { action: "passes", place: spot(m[1]) || undefined };
  m = /^(?:(?:what|which|any|are there any|show me(?: the)?|how many) (?:planes?|flights?|aircraft|aeroplanes?|airplanes?)(?: (?:is|are)(?: there)?)?(?: that)?(?: flying| passing)*|what(?:'s| is) (?:that plane|flying)|what plane is (?:that|this))(?: right now)? ?(?:(?:over|above|near|around) (.{2,40}?)|overhead|over(?: my)? head)?(?: right now| now)?$/.exec(t);
  if (m && /over|above|near|around|that|this|flying/.test(t)) return { action: "planes", place: spot(m[1]?.replace(/^(?:my head|my house)$/, "me")) || undefined };

  // ---- cameras
  if (/^(?:the )?next camera$|^another camera$|^(?:show(?: me)? )?(?:the |another |a different )?(?:next|another|different) (?:one|camera)$/.test(t) && /camera/.test(t)) return { action: "next_camera" };
  m = /^(?:show(?: me)?|open|bring up|find|see|watch|pull up|are there(?: any)?)?(?: me)? ?(?:a |an |the |some |any )?(?:live |public |open )*(?:traffic |road |street |highway |city )?(?:cam|camera|cctv|webcam)s?(?: feeds?| views?)? (?:in|at|near|around|of|from|for|on|over) (.{2,60})$|^(?:traffic|road|street) cameras? (.{2,60})$/.exec(t);
  if (m && !/\b(?:my|this|the) (?:laptop|computer|pc|room|office|house|home)\b/.test(m[1] ?? m[2])) return { action: "cameras", place: (m[1] ?? m[2]).replace(/^the /, "") };
  m = /^(?:show me|let me see|what does) (.{2,40}?) (?:look like )?(?:live|right now)(?: look like)?$|^what does (.{2,40}?) look like (?:right )?now$/.exec(t);
  if (m && !/\b(?:my|screen|weather|time|calendar|email|news|it|that|this|you|i|she|he)\b/.test(m[1] ?? m[2])) return { action: "cameras", place: m[1] ?? m[2] };

  // ---- watching a place
  m = new RegExp(`^(?:watch(?: over)?|monitor|keep (?:an eye|watch) on|look out for|guard) (.{2,40}?)(?: for (?:any )?(?:${HAZARD}|trouble|danger|anything(?: bad| big)?|emergencies))?$`).exec(t);
  if (m && (m[2] || / for (?:any )?(?:trouble|danger|anything|emergencies)/.test(t)) ) return { action: "watch", place: spot(m[1]) ?? "", kinds: m[2] ? kindsOf(m[2]) ?? [] : [] };
  // "watch over Kochi", "keep an eye on Kochi": a place, by its capital letter, and not something to watch on a screen
  m = /^(?:watch(?: over)?|keep (?:an eye|watch) on|monitor) ([a-z][a-z .'-]{2,30})$/.exec(t);
  const named = m && new RegExp(`\\b${m[1].replace(/[.'-]/g, ".").replace(/\b[a-z]/g, (c) => c.toUpperCase())}\\b`).test(raw);
  if (m && (/^watch over /.test(t) || named) && !/^(?:it|this|that|him|her|them|my|the|a|an|some|netflix|youtube|tv|movies?|disney|prime|hulu|football|cricket)\b/.test(m[1])) return { action: "watch", place: spot(m[1].replace(/^over /, "")) ?? "", kinds: [] };
  m = new RegExp(`^(?:tell|warn|alert|notify|let) me(?: know)?(?: straight away| immediately)?,? (?:if|when|about|of)(?: there(?:'s| is| are))?(?: ever)?(?: an?| any)? (?:${HAZARD}|anything(?: bad| big| serious)?)(?: (?:happens|hits|starts|strikes))? (?:in|near|around|at|close to) (.{2,40})$`).exec(t);
  if (m) return { action: "watch", place: spot(m[2]) ?? "", kinds: m[1] ? kindsOf(m[1]) ?? [] : [] };
  m = /^(?:stop|quit) (?:watching(?: over)?|monitoring|keeping an eye on) (.{2,40})$/.exec(t);
  if (m && !/\b(?:page|site|me|screen|video|it|this|that|price)\b/.test(m[1])) return { action: "unwatch", place: spot(m[1]) ?? "" };
  if (/^(?:what|which) (?:places|cities|areas) are you (?:watching|keeping an eye on|monitoring)$/.test(t)) return { action: "watching" };

  // ---- what happened
  // "the storm in my head" is not weather
  if (/\b(?:in|near|around|of) (?:my|your|his|her) (?!place|home|house|area|city|country|town)/.test(t)) return null;
  m = new RegExp(`^(?:(?:what(?:'s| is| was)|where(?:'s| is| was)|when was|tell me about|show(?: me)?) )?(?:the )?(?:biggest|strongest|largest|worst|latest|last|most recent) ${HAZARD}(?: (?:in|near|around) (.{2,40}?))?${WHEN}$`).exec(t);
  if (m) return { action: "events", kinds: kindsOf(m[1]) ?? [], place: spot(m[2]), hours: hoursOf(t), biggest: !/latest|last \w*quake|most recent/.test(t) };
  m = new RegExp(`^(?:(?:are|were) there(?: any)?|is there(?: an?| any)?|was there(?: an?| any)?|(?:has|have) there been(?: an?| any)?|did (?:we|they|it) have(?: an?| any)?|any|show(?: me)?(?: the| all)?|tell me about(?: the| any)?|what(?:'s| is| are)(?: the)?(?: latest)?|(?:latest|recent|current|active|live)|list(?: the)?|check(?: for)?) ?(?:any |the |recent |current |active |big |major |new |latest )*${HAZARD}(?: (?:happening|going on|warnings?|alerts?|active))?(?: (?:in|near|around|at|for|close to|off|close by|nearby) ?(.{2,40}?)?)?${WHEN}$`).exec(t);
  if (m && !(/^(?:what|list|check)/.test(t) && /^alerts?$/.test(m[1]))) return { action: "events", kinds: kindsOf(m[1].replace(/ (?:erupting)$/, "")) ?? [], place: /nearby|close by/.test(t) ? "" : spot(m[2]), hours: hoursOf(t) };
  if (/^(?:was|is) (?:that|this|it) an? (?:earth ?quake|tremor)$|^did (?:you feel|anyone feel|you notice) (?:that|an earth ?quake)$|^(?:the (?:ground|house|building|room) (?:is|was|just)|everything (?:is|was)|i (?:just )?felt (?:the (?:ground|building) )?(?:shak\w+|an earth ?quake|a tremor)).*(?:shak\w*|quake|tremor)?$/.test(t) && /quake|tremor|shak|feel that/.test(t)) return { action: "events", kinds: ["earthquake"], place: "", hours: 3 };
  if (/^(?:give me (?:a|the) |the )?world (?:briefing|report|update|status|watch)$|^what(?:'s| is) (?:happening|going on) (?:on earth|around the (?:world|globe|planet)|on the planet)(?: right now| today)?$|^how(?:'s| is) the (?:planet|world)(?: doing| today)*$/.test(t)) return { action: "events", kinds: [], hours: 24 };
  m = /^what(?:'s| is) (?:happening|going on) (?:near|around) (me|here|.{2,40}?)(?: right now| today)?$/.exec(t);
  if (m && HERE.test(m[1])) return { action: "events", kinds: [], place: "", hours: 72 };
  return null;
}
