/** Jokes and pick-me-ups: for "tell me a joke", and for /joke and /motivate in your Discord server. All fit for the whole family. */
const JOKES: [string, string][] = [
  ["Why did the calendar go to therapy?", "Its days were numbered."],
  ["Why do programmers mix up Halloween and Christmas?", "Because Oct 31 equals Dec 25."],
  ["What do you call a fish with no eyes?", "A fsh."],
  ["Why was the computer cold?", "It left its Windows open."],
  ["What did one wall say to the other?", "Meet you at the corner."],
  ["Why don't eggs tell jokes?", "They'd crack each other up."],
  ["How does the moon cut its hair?", "Eclipse it."],
  ["Why did the scarecrow get a promotion?", "He was outstanding in his field."],
  ["What's orange and sounds like a parrot?", "A carrot."],
  ["Why did the bicycle fall over?", "It was two-tired."],
  ["What do you call a bear with no teeth?", "A gummy bear."],
  ["Why can't you trust an atom?", "They make up everything."],
  ["What did the zero say to the eight?", "Nice belt."],
  ["Why did the coffee file a police report?", "It got mugged."],
  ["What do you get when you cross a snowman and a vampire?", "Frostbite."],
  ["Why did the spreadsheet break up with the calculator?", "It needed its own cells."],
  ["How do you organise a space party?", "You planet."],
  ["Why was the maths book sad?", "It had too many problems."],
  ["What kind of music do planets like?", "Neptunes."],
  ["Why did the tomato turn red?", "It saw the salad dressing."],
  ["What do you call cheese that isn't yours?", "Nacho cheese."],
  ["Why did the keyboard get no sleep?", "It had two shifts."],
  ["What's a robot's favourite snack?", "Computer chips."],
  ["Why did the photo go to prison?", "It was framed."],
  ["What do you call a sleeping dinosaur?", "A dino-snore."],
  ["Why don't mountains ever get cold?", "They wear snow caps."],
  ["What did the ocean say to the beach?", "Nothing, it just waved."],
  ["Why was the broom late?", "It over-swept."],
  ["How does a penguin build its house?", "Igloos it together."],
  ["Why did the phone wear glasses?", "It lost its contacts."],
  ["What do you call a factory that makes okay products?", "A satisfactory."],
  ["Why did the meeting cross the road?", "It could have been an email on the other side."],
];

const LIFTS = [
  "Start with the smallest piece. It counts, and the next one gets easier.",
  "You've finished hard things before. This is one more of those.",
  "Ten honest minutes beat an hour of getting ready.",
  "Nobody sees the first draft. Make it, then make it better.",
  "Being slow today still puts you ahead of not starting.",
  "Ask what would make this easy, and do that part first.",
  "You don't have to feel ready. You only have to begin.",
  "Progress is quiet most days. It adds up all the same.",
  "One thing finished is worth five things started.",
  "Rest is part of the work. Take the break, then come back.",
  "The version of you from last year would be impressed.",
  "Do it badly once. The second time already has a map.",
  "Pick the one task that makes the others smaller.",
  "A good day is built one decent hour at a time.",
  "What feels heavy now will be a line on a list tonight.",
  "Small and steady gets there while perfect is still packing.",
  "You can change direction. You can't steer while standing still.",
  "Be as patient with yourself as you are with your friends.",
  "Today only asks for today's part.",
  "Keep the promise you made to yourself this morning, even a little of it.",
];

/** One at a time in a shuffled order, so nothing comes back until everything has been said. */
export function takeTurns<T>(all: readonly T[], random = Math.random): () => T {
  let left: T[] = [];
  let last: T | undefined;
  return () => {
    if (!left.length) left = [...all];
    let i = Math.floor(random() * left.length);
    if (left.length > 1 && left[i] === last) i = (i + 1) % left.length;
    last = left.splice(i, 1)[0];
    return last;
  };
}
const nextJoke = takeTurns(JOKES);
const nextLift = takeTurns(LIFTS);
export const joke = (): { ask: string; answer: string } => {
  const [ask, answer] = nextJoke();
  return { ask, answer };
};
export const lift = (): string => nextLift();

export function cheerAsk(text: string): "joke" | "lift" | null {
  const t = text.toLowerCase().trim().replace(/^(?:(?:hey |ok |okay )?(?:ada|aida)[,\s]+)?(?:please |can you |could you )*/, "").replace(/[.!?]+$/, "").trim();
  if (/^(?:tell|give)(?: me| us)? (?:a|another|one more)(?: (?:good|funny|dad))? joke$|^(?:another|one more)(?: joke)?(?: joke)$|^(?:say something funny|make (?:me|us) laugh|joke)$/.test(t)) return "joke";
  if (/^(?:motivate|inspire) (?:me|us)$|^(?:give me |i need )(?:some |a bit of |a little )?(?:motivation|inspiration)$|^(?:say|tell me) something (?:motivating|inspiring|motivational)$/.test(t)) return "lift";
  return null;
}
