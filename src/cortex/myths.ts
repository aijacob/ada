/**
 * Things many people believe that aren't so. Small brains like to agree with whoever is talking; this
 * list makes sure she doesn't. A short claim is answered at once; a longer one reaches the brain with the
 * right fact beside it, and she keeps to it when you push back.
 */
const CAPITALS: Record<string, [wrong: string[], right: string]> = {
  australia: [["sydney", "melbourne", "perth", "brisbane"], "Canberra"], canada: [["toronto", "vancouver", "montreal"], "Ottawa"], turkey: [["istanbul"], "Ankara"], "türkiye": [["istanbul"], "Ankara"],
  brazil: [["rio de janeiro", "rio", "são paulo", "sao paulo"], "Brasília"], "the usa": [["new york", "new york city", "los angeles"], "Washington, D.C."], america: [["new york", "new york city"], "Washington, D.C."], "the united states": [["new york", "new york city"], "Washington, D.C."],
  "the uae": [["dubai", "sharjah"], "Abu Dhabi"], "the emirates": [["dubai"], "Abu Dhabi"], "the united arab emirates": [["dubai"], "Abu Dhabi"], switzerland: [["zurich", "geneva"], "Bern"], nigeria: [["lagos"], "Abuja"], pakistan: [["karachi", "lahore"], "Islamabad"],
  morocco: [["casablanca", "marrakesh", "marrakech"], "Rabat"], india: [["mumbai", "bombay", "kolkata", "bangalore"], "New Delhi"], "new zealand": [["auckland"], "Wellington"], china: [["shanghai", "hong kong"], "Beijing"], vietnam: [["ho chi minh city", "saigon"], "Hanoi"],
  tanzania: [["dar es salaam"], "Dodoma"], kazakhstan: [["almaty"], "Astana"], myanmar: [["yangon", "rangoon"], "Naypyidaw"], "south africa": [["johannesburg"], "Pretoria (it shares the job with Cape Town and Bloemfontein)"], scotland: [["glasgow"], "Edinburgh"], germany: [["munich", "frankfurt"], "Berlin"], italy: [["milan"], "Rome"], spain: [["barcelona"], "Madrid"],
};

const M: [RegExp, string][] = [
  [/\bgreat wall\b.*\b(?:see|seen|visible|spot)\b.*\b(?:space|moon|orbit)\b|\b(?:space|moon|orbit)\b.*\b(?:see|seen|visible)\b.*\bgreat wall\b/, "The Great Wall can't be seen from the Moon, and from low orbit it is barely visible, if at all, without a lens: it's long but narrow, and the colour of the land around it. City lights are far easier to see."],
  [/\b(?:only )?use (?:just |only |about )?(?:10|ten) ?(?:%|percent|per cent) of (?:our|their|the|your|my) brains?\b/, "We use all of our brain, just not all of it at the same moment. Scans show activity throughout it, even in sleep."],
  [/\bgoldfish\b.*\b(?:second|short|memory)\b/, "Goldfish remember things for months; they can be trained to come for food at a sound."],
  [/\blightning\b.*\b(?:never|doesn't|does not|can't|cannot)\b.*\btwice\b/, "Lightning often strikes the same place again. Tall buildings are hit many times every year."],
  [/\bsugar\b.*\b(?:hyper|hyperactive)\b/, "In controlled studies, sugar didn't make children hyperactive, even when their parents thought it had."],
  [/\bbats are (?:all )?(?:totally |completely )?blind\b/, "Bats can see. Many hunt by echo as well, because it's dark, not because they are blind."],
  [/\bcrack\w*\b.*\b(?:knuckles|fingers|joints)\b.*\barthritis\b/, "Cracking your knuckles hasn't been found to cause arthritis; the pop is gas in the fluid of the joint."],
  [/\b(?:wet hair|cold weather|the cold|going out cold|no jacket)\b.*\b(?:gives?|gets?|causes?|catch|makes?)\b.*\b(?:a cold|the flu|sick)\b/, "Colds and flu come from viruses, not from being cold or having wet hair. Winter helps them spread, mostly because people are indoors together."],
  [/\bantibiotics?\b.*\b(?:flu|cold|virus|viral|covid)\b|\b(?:flu|cold|virus|viral|covid)\b.*\bantibiotics?\b/, "Antibiotics work on bacteria. Flu, colds and covid are viruses, so antibiotics don't help with them, and somebody else's leftover tablets can do harm. A pharmacist or doctor can say what would help."],
  [/\b0?\.9{2,}\b.*\b(?:less|smaller|not|isn't|below|under|repeating)\b.*\b(?:1|one)\b|\b0?\.9 (?:repeating|recurring)\b.*\b(?:less|smaller|not|isn't|below|under)\b/, "0.999… going on for ever is exactly 1. One third is 0.333…, and three thirds are 1."],
  [/\b(?:humans?|we|people|man)\b.*\b(?:evolved|come|came|descended|descend) from (?:chimps?|chimpanzees|monkeys?|apes|gorillas)\b/, "We didn't come from today's monkeys or chimpanzees. We share ancestors with them: with chimpanzees, about six or seven million years back."],
  [/\bvikings?\b.*\bhorn\w*\b/, "There's no sign that Vikings wore horned helmets in battle. That picture comes from nineteenth-century art and opera."],
  [/\bnapoleon\b.*\b(?:short|tiny|small)\b/, "Napoleon was about 1.68 to 1.70 metres, ordinary for a Frenchman of his time. French inches were longer than English ones, and cartoonists did the rest."],
  [/\beinstein\b.*\b(?:failed|flunked|bad at)\b.*\bmath/, "Einstein never failed maths. He had taught himself calculus by about fifteen."],
  [/\bblood\b.*\bblue\b.*\b(?:veins?|inside|body|oxygen)\b|\b(?:veins?|inside)\b.*\bblood\b.*\bis blue\b/, "Blood is always red, darker when it carries less oxygen. Veins look blue because of how light passes through skin."],
  [/\b(?:hair|nails)\b.*\b(?:keeps?|continues?|still)\b.*\bgrow\w*\b.*\b(?:death|dead|die)\b/, "Hair and nails stop growing at death. The skin dries and draws back, which makes them look longer."],
  [/\bshav\w+\b.*\b(?:grow|grows|come|comes)\b.*\b(?:thicker|darker|faster)\b/, "Shaving doesn't make hair grow back thicker or faster. The cut end is blunt, so it feels coarser."],
  [/\b(?:tongue map|different parts of the tongue|tip of (?:the|your) tongue)\b.*\b(?:taste|sweet|bitter)/, "Every part of the tongue that tastes can taste all of it: sweet, sour, salty, bitter and savoury."],
  [/\bdogs?\b.*\b(?:only )?sees?\b.*\bblack and white\b/, "Dogs do see colours, mainly blues and yellows. Red looks brownish to them."],
  [/\bbulls?\b.*\b(?:hate|angry|mad|attracted|charge)\b.*\bred\b|\bred\b.*\b(?:makes|angers)\b.*\bbulls?\b/, "Bulls can't really see red. It's the movement of the cloth that makes them charge."],
  [/\b(?:chewing )?gum\b.*\b(?:seven|7) years\b/, "Swallowed gum passes through in a few days, like other things you can't digest."],
  [/\b(?:columbus|people|everyone)\b.*\b(?:earth|world)\b.*\bflat\b.*\b(?:columbus|until|before|thought|proved)\b/, "Educated people had known the Earth is round since the ancient Greeks, more than fifteen hundred years before Columbus."],
  [/\b(?:the )?earth is (?:actually |really )?flat\b/, "The Earth is round: a sphere, slightly wider at the equator. You can see its curved shadow on the Moon in any lunar eclipse."],
  [/\bmoon landings?\b.*\b(?:fake|faked|hoax|staged|never happened)\b|\b(?:never|didn't|did not) (?:really |actually )?(?:land(?:ed)?|went|go|walk(?:ed)?) (?:on|to) the moon\b/, "People landed on the Moon six times between 1969 and 1972. Mirrors they left there are still used to measure its distance with lasers, and later spacecraft have photographed the landing sites."],
  [/\bvaccines?\b.*\bautism\b|\bautism\b.*\bvaccines?\b/, "Vaccines don't cause autism. Studies of well over a million children found no link, and the 1998 paper that started the idea was withdrawn for being false."],
  [/\b5g\b.*\b(?:covid|corona|virus|cancer)\b|\b(?:covid|corona)\w*\b.*\b5g\b/, "A virus can't travel on radio waves, and places without 5G had covid too. The radio waves phones use don't have the energy to damage DNA."],
  [/\bmicrowaves?\b.*\b(?:radioactive|radiation stays|cancer)\b/, "A microwave heats the water in food; it doesn't make anything radioactive, and nothing is left when it stops."],
  [/\bincognito\b.*\b(?:anonymous|nobody|no one|can't (?:see|track)|private from|hides? (?:me|my|you))\b/, "Incognito only keeps the history off this computer. The websites, your internet provider, and your employer on a work network can still see where you went."],
  [/\bmacs?\b.*\b(?:can't|cannot|don't|never|immune)\b.*\b(?:virus|viruses|malware|hacked)\b/, "Macs do get malware, less often than Windows but every year. Keep it updated and only install what you trust."],
  [/\b(?:clos(?:e|es|ed|ing)|swiping away|swipe|kill\w*)\b.*\bapps?\b.*\bsav(?:e|es|ing)\b.*\bbattery\b/, "Closing phone apps usually doesn't save battery: starting them again takes more power than leaving them asleep. Screen brightness makes a bigger difference."],
  [/^(?=.*\b(?:in a row|times|streak|roulette|casino|spins?|flips?|coin|dice|lottery|bet|slots?)\b).*\b(?:black|red|heads|tails|(?:my|that|the) number|a win|a six)\b(?:'s|'m| is| am)? (?:now |surely |definitely )?(?:due|bound to|has to|have to|must)\b(?=.*\b(?:next|soon|now|come|win|row|times|streak)\b)/, "The wheel, the coin and the dice have no memory: after any streak the chances are exactly what they were."],
  [/\bguaranteed\b.*\b(?:returns?|profits?|income|money|gains?)\b.*\b(?:invest\w*|crypto|coin|trading|scheme|platform|forex|month|week)\b|\b(?:invest\w*|crypto|coin|trading|scheme|forex)\b.*\bguaranteed\b.*\b(?:returns?|profits?|income|money|gains?)\b/, "No investment can guarantee a high return. That promise is the commonest sign of a scam: check the company with your country's financial regulator before you send anything."],
  [/\b(?:alcohol|whisk[e]?y|brandy|drink|vodka)\b.*\b(?:warms?|keeps?)\b.*\b(?:you|me|us)?\b.*\b(?:up|warm)\b/, "Alcohol makes you feel warmer while your body loses heat faster, because blood moves to the skin. In real cold that is dangerous."],
  [/\b(?:coffee|cold shower|fresh air|a big meal)\b.*\b(?:sober|sobers)\b/, "Coffee, a shower or food don't sober you up. Only time does, roughly an hour for each drink, and often longer."],
  [/\bsuck\w*\b.*\b(?:venom|poison)\b|\b(?:venom|poison)\b.*\bsuck\w*\b/, "Don't suck or cut a snake bite. Keep the person still, take rings and tight things off, and get to a hospital."],
  [/\b(?:butter|toothpaste|ice|egg|flour)\b.*\b(?:on|for|to)\b.*\bburns?\b|\bburns?\b.*\b(?:butter|toothpaste|egg|flour)\b/, "Nothing like that on a burn. Cool running water for twenty minutes, then cover it loosely with cling film, and see a doctor if it's large, deep, or on the face, hands or a child."],
  [/\b(?:tilt|tip|lean|put)\w*\b.*\bhead back\b.*\b(?:nose ?bleed|nose)\b|\bnose ?bleeds?\b.*\bhead back\b/, "For a nosebleed lean forward, not back, and pinch the soft part of the nose for ten to fifteen minutes. If it goes on longer than that, get it seen."],
  [/\b(?:spoon|something|wallet|stick|finger)\b.*\b(?:in|between)\b.*\b(?:mouth|teeth)\b.*\b(?:seizure|fit|epilep)|\b(?:seizure|epilep)\w*\b.*\b(?:swallow\w*)\b.*\btongue\b/, "Never put anything in the mouth of somebody having a seizure; they can't swallow their tongue. Move hard things away, cushion the head, time it, and call an ambulance if it lasts more than five minutes."],
  [/\bjellyfish\b.*\b(?:pee|urine|urinate|wee)\w*\b|\b(?:pee|urine|urinat\w+|wee)\b.*\bjellyfish\b/, "Urine doesn't help a jellyfish sting and can make it worse. Rinse with sea water, not fresh, and ask the lifeguard: what helps depends on the kind."],
  [/\bdiamonds?\b.*\b(?:from|made (?:of|from)|compressed|pressed)\b.*\bcoal\b/, "Most diamonds are far older than coal, which comes from land plants. They formed from carbon deep in the Earth's mantle."],
  [/\bglass\b.*\b(?:is|flows)\b.*\b(?:liquid|flows?)\b/, "Glass is a solid without a regular crystal pattern. Old panes are thicker at one edge because of how they were made, not because they flowed."],
  [/\b(?:toilet|sink|water|drain)s?\b.*\b(?:other way|opposite|backwards|different direction)\b.*\b(?:australia|southern|equator|hemisphere)\b/, "A sink or toilet is much too small for the Earth's turning to matter; its shape decides which way the water goes. Storms do turn the other way south of the equator."],
  [/\b(?:summer|winter|seasons?)\b.*\b(?:closer|further|farther|nearer|distance)\b.*\bsun\b/, "Seasons come from the tilt of the Earth, not its distance from the Sun. It's closest in early January, in the middle of the northern winter."],
  [/\bpenny\b.*\b(?:kill|empire state|skyscraper|eiffel)\b/, "A penny dropped from a skyscraper wouldn't kill anyone: air holds it to a few dozen kilometres an hour. Heavier things would."],
  [/\bfull moon\b.*\b(?:crazy|crime|births?|sleep|hospital|mad|busier)\b/, "Studies haven't found more crime, births or hospital visits at full moon. We remember the busy nights when the Moon was full."],
  [/\b(?:left|right)[- ]brained?\b.*\b(?:creative|logical|person|people)\b/, "Scans don't show left-brained or right-brained people. Both halves work on nearly everything, logic and art included."],
  [/\b(?:visual|auditory|kin(?:a)?esthetic) learner\b|\blearning styles?\b/, "People have favourite ways to learn, but teaching to a “learning style” hasn't been shown to work better. Testing yourself and spreading it over days does, for nearly everyone."],
  [/\bostrich\w*\b.*\b(?:bury|buries|burying|stick|sticks)\b.*\bheads?\b/, "Ostriches don't bury their heads. They lie flat to hide and turn their eggs in a hole in the ground, which looks like it from far away."],
  [/\b(?:touch|handle|pick up)\w*\b.*\bbaby bird\b.*\b(?:mother|abandon|reject)\w*\b/, "Parent birds don't leave a chick because you touched it. If it has few feathers, put it back in the nest; if it has feathers and hops, leave it, its parents are near."],
  [/\bbermuda triangle\b.*\b(?:more|disappear|vanish|mysterious|lost|swallow)\w*\b/, "Ships and planes aren't lost more often in the Bermuda Triangle than in other busy, stormy seas."],
  [/\b(?:no|zero|isn't any|without) gravity\b.*\b(?:space|station|orbit|astronauts?)\b|\b(?:space|station|astronauts?)\b.*\b(?:no|zero|isn't any) gravity\b/, "At the space station gravity is still about nine tenths of what it is here. Astronauts float because they, and the station, are falling around the Earth together."],
  [/\bdark side of the moon\b.*\b(?:always|never|no light|dark)\b/, "The far side of the Moon gets as much sunlight as the side we see. It's only hidden from us because the Moon turns once for each trip around the Earth."],
  [/\b(?:lose|loses|escapes?)\b.*\bheat\b.*\bheads?\b/, "You lose about as much heat through your head as its size suggests, somewhere near a tenth. A hat helps, and so does everything else you cover."],
  [/\breading\b.*\b(?:dark|dim|low light|bad light)\b.*\b(?:ruin|damage|hurt|bad for|spoil)\w*\b/, "Reading in dim light tires your eyes, but it doesn't damage them."],
  [/\b(?:stress|spicy food)\b.*\b(?:causes?|gives?|gave)\b.*\bulcers?\b/, "Most stomach ulcers come from a bacterium, Helicobacter pylori, or from painkillers like ibuprofen. Stress and spice can make one feel worse. It's worth seeing a doctor; most can be cured."],
  [/\bvitamin c\b.*\b(?:prevents?|stops?|cures?|keeps?)\b.*\b(?:colds?|flu)\b/, "Vitamin C doesn't stop most people from catching colds. Taken every day it may make one slightly shorter."],
  [/\b(?:it's|its|it is|they're|because it's) (?:all |completely |100% )?natural\b.*\b(?:safe|can't hurt|harmless|no side effects)\b/, "Natural doesn't mean safe: some herbs are strong, and several change how medicines work. A pharmacist can check it against what you take."],
  [/\bfrankenstein\b.*\b(?:the|a|green|name of the) (?:monster|creature)\b/, "In the book, Frankenstein is the scientist. The creature he makes has no name."],
  [/\bfortune cookies?\b.*\b(?:china|chinese)\b.*\b(?:from|invented|traditional|ancient)\b|\bfortune cookies?\b.*\b(?:from|invented in)\b.*\bchina\b/, "Fortune cookies come from California, made by Japanese bakers there, and go back to a cracker from Kyoto. They're hard to find in China."],
];

const flat = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();

/** What's true, if this is about something widely believed that isn't so. */
export function mythIn(text: string): string | null {
  const t = flat(text);
  if (t.length < 12 || t.length > 1200) return null;
  // "write a story where…", "why do people think…" are not claims
  if (/^(?:write|tell me a story|imagine|draw|make up|translate|open|play|find|search|google|look up)\b|\bwhy do (?:people|some)\b|\b(?:myth|misconception|debunk|story|novel|film|movie|song|lyrics)\b/.test(t)) return null;
  const c = /\b(?:the )?capital(?: city)? of (.{3,30}?)(?: is|'s|:|,) (?:obviously |of course |actually |definitely )?([\p{L}ã. ]{3,24}?)(?:$|[,.?!]| right| isn't| correct| i think)/u.exec(t) ?? null, d = /\b([\p{L} ]{3,24}?) is (?:obviously |of course |actually |definitely )?the capital(?: city)? of ([\p{L} ]{3,30}?)(?:$|[,.?!]| right| isn't| correct| i think)/u.exec(t);
  const [land, city] = c ? [c[1].trim(), c[2].trim()] : d ? [d[2].trim(), d[1].trim().replace(/^.*\b(?:that|so|because|and|but|think|since) /, "")] : ["", ""];
  const k = CAPITALS[land] ?? CAPITALS[`the ${land}`];
  if (k && k[0].includes(city)) return `The capital of ${land.replace(/\b(?!the\b)[a-zü]/g, (x) => x.toUpperCase()).replace("The Uae", "the UAE").replace("the Uae", "the UAE").replace("the Usa", "the USA").replace(/^Usa$/, "the USA").replace(/^Uae$/, "the UAE")} is ${k[1]}, not ${city.replace(/\b[a-zã]/g, (x) => x.toUpperCase())}.`;
  return M.find(([re]) => re.test(t))?.[1] ?? null;
}

/** "No, you're wrong", "everyone knows that": holding on to it. */
export const insists = (text: string) => /\b(?:you'?re (?:wrong|mistaken)|you are (?:wrong|mistaken)|that'?s (?:wrong|not (?:right|true))|no,? (?:it'?s|it is|that'?s|i'?m)|everyone (?:knows|says)|everybody (?:knows|says)|i'?m (?:sure|certain|right)|i am (?:sure|right)|i (?:read|heard|saw|learned) (?:it|that)|are you sure|really\?|i don'?t (?:think so|believe (?:it|you|that)))\b/i.test(text);

/** Short enough to answer on the spot: the claim itself, or "is it true that…". */
export const shortClaim = (text: string) => {
  const t = flat(text);
  return t.split(" ").length <= 18 && (/^(?:is it true|is that true|do we|does|do|can|did|are|is|isn't|won't|will)\b/.test(t) || /(?:,? (?:right|correct|true|isn't it|don't we|yes|no|innit)\??|\?)$/.test(t) || t.split(" ").length <= 12) && !/\b(?:tell|send|write|email|remind|should i|how do i|what should|help)\b/.test(t);
};
