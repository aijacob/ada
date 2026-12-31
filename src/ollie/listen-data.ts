/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/* What she can say when she listens without a brain: her own observations and questions, by feeling and by theme.
   Nothing here repeats the person's words back at them. */
export type Lines = Record<string, string[]>;
export const FEELINGS: [string, RegExp][] = [
  ["anxious",     /\b(anxious|anxiety|nervous|worried|worry|worrying|scared|afraid|panic\w*|uneasy|tense|on edge|dread\w*|fear\w*)\b/i],
  ["overwhelmed", /\b(overwhelm\w*|stress\w*|swamped|pressure|too much|burn(t|ed)? ?out|exhausted|drained|tired|knackered|worn out|can'?t cope|no energy)\b/i],
  ["sad",         /\b(sad|down|low|depress\w*|hopeless|empty|numb|flat|heartbroken|miserable|lonely|alone|hurt|disappointed|grie\w*|crying|cry)\b/i],
  ["angry",       /\b(angry|anger|mad|furious|furious|frustrat\w*|annoyed|irritat\w*|resent\w*|fed up|unfair|row|argu\w*|fight)\b/i],
  ["ashamed",     /\b(ashamed|shame|embarrass\w*|guilty|guilt|stupid|worthless|failure|not good enough|useless|hate myself|my fault|messed up)\b/i],
  ["confused",   /\b(confused|lost|stuck|unsure|torn|don'?t know what to do|can'?t decide|no idea|restless|wired)\b/i],
  ["good",        /\b(happy|hopeful|relieved|proud|excited|grateful|calm|better|good|great|lovely|okay actually)\b/i]
];

/** What she notices about each feeling: her thought, not their sentence. */
export const FEEL_OBS: Lines = {
  anxious:["Worry has a way of making everything feel urgent at once.","Anxiety is tiring precisely because it never quite finishes its sentence.","That kind of worry tends to sit in the body as much as the head."],
  overwhelmed:["When the pile gets high enough, even small things start to feel big.","Running on empty makes everything cost more than it should.","There is a point where there is simply too much for one person, and this sounds like it."],
  sad:["Heaviness like that deserves room rather than hurrying.","Low days have a way of making everything look further away than it is.","That sounds genuinely painful, and I'm glad you said it out loud."],
  angry:["Anger usually turns up when something you care about has been crossed.","That would get under anyone's skin.","Frustration is often the sign of caring about something that isn't being respected."],
  ashamed:["You are being far harder on yourself than you would be on a friend.","Guilt is useful for about as long as it takes to decide what to do next, and no use after that.","Falling short of your own standards is not the same as being a bad person."],
  confused:["Not knowing the way forward is uncomfortable, and it usually means you are taking it seriously.","Being stuck is a real place to be, not a failure of thinking.","Restlessness often shows up when something needs deciding."],
  good:["Good moments are worth stopping on, not just passing through.","I'm glad something is going right."]
};

export const THEMES: { k: string; re: RegExp; obs: string[]; q: string[] }[] = [
  {k:"work", re:/\b(work|working|job|jobs|boss|manager|office|colleague|coworker|co-worker|deadline|deadlines|shift|shifts|overtime|career|workload|client|clients|my team|promotion|redundan\w*|interview)\b/i,
   obs:["Work has a way of taking up more room than it was given.","Work rarely clocks off when you do, which is the unfair part.","A job can take the whole week's energy and still feel unfinished."],
   q:["What's the part of it that follows you home?","If one thing about it changed tomorrow, what would you pick?","Is it the amount of it, or the people in it?"]},
  {k:"study", re:/\b(uni|university|college|school|course|courses|exam|exams|test|tests|revision|revise|homework|assignment|dissertation|thesis|study|studying|grades?|lecture|semester|teacher|tutor)\b/i,
   obs:["Studying asks for steady effort and then grades you on one bad morning.","Coursework is relentless in a quiet way, because there is always more of it.","It's hard to rest properly when there is always something you could be revising."],
   q:["What's the next thing actually due?","Which bit feels furthest out of reach?","How much of this is the work, and how much is the pressure around it?"]},
  {k:"family", re:/\b(mum|mom|mother|dad|father|parents?|brother|sister|sibling\w*|son|daughter|kids?|children|grandma|grandad|grandpa|nan|aunt|uncle|cousin|family)\b/i,
   obs:["Family is the one group you don't get to choose, which makes the hard parts harder.","Old patterns run deep with family, and they tend to reappear whatever you do.","You can love someone very much and still find them difficult."],
   q:["How long has it been like this between you?","What would you want them to understand?","Is this an old pattern, or something new?"]},
  {k:"partner", re:/\b(partner|boyfriend|girlfriend|husband|wife|my ex|relationship|dating|break ?up|broke up|divorce|marriage|fianc\w*)\b/i,
   obs:["A relationship takes up a lot of the inside of your head when it isn't settled.","Being close to someone means they can reach the tender parts, for better and worse.","Endings take longer to finish than they take to happen."],
   q:["What do you want this to look like, if you could choose?","What's the thing that keeps coming back to you about it?","Where are you with it today, as opposed to last week?"]},
  {k:"friends", re:/\b(friend|friends|friendship|mate|mates|bestie|flatmate|housemate|roommate|group chat|left out|ignored|lonely)\b/i,
   obs:["Friendship takes upkeep, and it's easy to feel the gap when it slips.","Feeling on the outside of people is a particular kind of lonely.","It's hard to ask for more from people without feeling like a burden, which is why most of us don't."],
   q:["Who in this do you actually miss?","What would a good version of this look like?","Have you been able to say any of this to them?"]},
  {k:"money", re:/\b(money|rent|bills?|debt|loan|overdraft|skint|broke|afford|wages?|payday|cost of living|savings|financ\w*)\b/i,
   obs:["Money worry is unusually loud because it touches everything else.","Not having room in the budget takes away the small choices that make a week bearable.","Money trouble tends to arrive with shame attached, which it has no right to."],
   q:["Is this a this-month problem or a this-year one?","What's the bit you keep doing the sums on?","Is there anyone who knows how tight it is?"]},
  {k:"sleep", re:/\b(sleep|sleeping|slept|insomnia|awake|wake|waking|bed|bedtime|nap|tired all|nightmare|dreams?)\b/i,
   obs:["Short nights make every other problem about twenty per cent worse.","Sleep is the thing that goes first and takes the longest to come back.","Lying awake is its own kind of exhausting, because you are working at resting."],
   q:["Is it getting to sleep, or staying asleep?","What's usually going through your head at that hour?","How many nights has it been like this?"]},
  {k:"phone", re:/\b(phone|screen|screens|scrolling|scroll|instagram|tiktok|social media|doom ?scroll\w*|online|games? all night)\b/i,
   obs:["A phone is designed to be hard to put down, so this isn't a willpower failure.","Scrolling fills the time without ever quite giving anything back.","Comparing your day with other people's highlights is a losing game, and the design encourages it."],
   q:["What's it giving you at the moment you reach for it?","When in the day does it get worst?","What would you rather the time went on?"]},
  {k:"body", re:/\b(gym|exercise|workout|training|run|running|walk|walking|swimming|yoga|weight|fitness|my health|appetite|eating)\b/i,
   obs:["Looking after your body is much easier to plan than to do, especially on a flat week.","Movement tends to be the first thing dropped and the thing that would have helped most.","Bodies are not very obedient, which makes them frustrating to have opinions about."],
   q:["What got in the way, in practice?","What's the smallest version of this that you'd actually do?","How does it leave you feeling afterwards, when you do manage it?"]},
  {k:"health", re:/\b(ill|illness|unwell|pain|hurts|doctor|gp|hospital|appointment|diagnos\w*|symptoms?|medication|poorly)\b/i,
   obs:["Not feeling well in your body wears down your patience for everything else.","Waiting to know what something is can be harder than knowing.","Health worries have a way of expanding to fill whatever room you give them."],
   q:["How long has this been going on?","Is someone looking into it with you?","What's the part you find yourself thinking about at night?"]},
  {k:"move", re:/\b(the move|moving|move out|moved|new place|new flat|new house|relocat\w*|new city|new town)\b/i,
   obs:["Moving pulls up all your small routines at once, and those were doing more work than they looked.","A new place takes a while before it stops being somewhere you are staying.","Upheaval is tiring even when it's the right decision."],
   q:["What do you miss most from before?","What's still unsettled about it?","How long have you been there now?"]},
  {k:"time", re:/\b(this week|lately|recently|these days|at the moment|all the time|every day|for weeks|for months)\b/i,
   obs:["A long stretch of it wears differently from one bad day.","Things that go on and on stop feeling like events and start feeling like weather.","When something has been going a while, the tiredness of it becomes its own problem."],
   q:["When did you last feel a bit lighter than this?","Has it been getting heavier, or holding steady?","What's changed since it started?"]}
];

export const GEN_Q: string[] = ["What feels like the hardest part of it?","What's been going through your mind about it?","How long has it felt like this?","What would you want to be different?","What do you need most right now: to be heard, or to find a way through?","What's helped before, even slightly?"];
export const GEN_OBS: string[] = ["That sounds like a lot to be holding.","Thank you for saying it plainly, that helps.","That's worth taking seriously."];

export const VALID: Lines = {
  anxious:["Anxiety has a way of making everything feel urgent at the same time.","It makes sense that your mind keeps returning to it. Worry is trying to protect you, even when it's exhausting.","That kind of worry can sit right in your chest. You're not wrong for feeling it."],
  overwhelmed:["No wonder you feel stretched thin. That's a lot for one person.","When everything piles up, even small things start to feel huge. That's a very human reaction.","It sounds like you've been running on empty for a while."],
  sad:["That sounds really painful, and I'm glad you're not holding it completely alone right now.","Sadness like that deserves room. You don't have to rush past it.","That's a hard way to feel. It makes sense that it's affecting you."],
  angry:["It makes sense to feel frustrated when something feels unfair.","Anger often shows up when something we care about gets crossed. That's useful information.","That would get under anyone's skin."],
  ashamed:["I notice you're being really hard on yourself. I wonder if you'd speak to a friend that way.","Those are harsh words to use about yourself. You deserve more kindness than that, including from you.","Mistakes and struggles don't make you any less worthy. They make you human."],
  confused:["It's really hard when there's no clear path forward.","Feeling stuck is uncomfortable, but it often means you're taking the choice seriously.","Not knowing what to do is a valid place to be. We can sit with it for a moment."],
  good:["I'm really glad to hear that. Good moments deserve noticing too.","That's lovely. Let's give that some attention."]
};
export const QBANK: Lines = {
  general:["What feels like the hardest part of it?","How long has it been feeling this way?","When it's at its worst, what goes through your mind?","How has this been showing up day to day, in your sleep, energy or mood?","What would you like to be different?","What has helped before, even a little bit?","Who in your life knows about this?","What do you need most right now: to be heard, to find a way forward, or just some rest?"],
  anxious:["What's the worry that keeps coming back?","If that worry came true, what do you fear would happen next?","How likely does it feel, and how likely is it really?"],
  overwhelmed:["If you could take one thing off your plate, what would it be?","Which part of this is actually yours to fix?","When did you last get a proper break?"],
  sad:["What have you been missing most?","When did you last feel a little lighter, even for a moment?","What would comfort look like right now?"],
  angry:["What do you wish the other person understood?","What did that situation take from you, or cross for you?","What would feel fair here?"],
  ashamed:["If a close friend told you this about themselves, what would you say to them?","Where did you learn to be so tough on yourself?","What's one thing you did okay, even in the middle of this?"],
  confused:["What options are you weighing?","What does your gut say, quietly, underneath the noise?","If you imagine yourself a year from now, which choice would you be glad you made?"],
  good:["What helped make it good?","How can you make room for more of that?"]
};

export const QF: Lines = {
  sad:["What's been the hardest part?","How long has it been like this?","What do you wish they understood?","What would comfort look like right now?"],
  anxious:["What's the worry that keeps coming back?","What's the hardest part of not knowing?","If it went okay, what would that look like?"],
  overwhelmed:["What's taking the most out of you?","If you could put one thing down, what would it be?","When did you last get a proper break?"],
  angry:["What do you wish they understood?","What did that cross for you?","What would feel fair here?"],
  ashamed:["If a friend said this about themselves, what would you tell them?","Where do you think that harsh voice comes from?","What's one thing you did okay, even in the middle of this?"],
  confused:["What options are you weighing?","What does your gut say, quietly, underneath the noise?"]
};
export const TOPIC_Q: [RegExp, string][] = [
  [/\b(sleep|waking up|wake up|insomnia|3 ?am|nightmares?|awake at night)\b/i, "What tends to be on your mind when you're lying awake?"],
  [/\b(exam|test|study|studying|school|uni|university|grades?|assignment)\b/i, "How are you feeling about how prepared you are?"],
  [/\b(work|job|boss|manager|office|colleague|deadline)\b/i, "How much space is work taking up in your head, even outside work hours?"],
  [/\b(mum|mom|mother|dad|father|parents|family|brother|sister|cousin)\b/i, "How long has it been like this between you?"],
  [/\b(friend|friends|group|left out|ignored)\b/i, "How are you feeling about the friendship now?"],
  [/\b(boyfriend|girlfriend|partner|husband|wife|relationship|ex|dating)\b/i, "How are you holding up in yourself through all this?"],
  [/\b(money|rent|bills|debt|salary|afford)\b/i, "How much is the money worry following you around during the day?"],
  [/\b(lonely|alone|no one|nobody|isolated)\b/i, "When do you feel it most?"]
];
export const GENERAL_Q: string[] = ["What's been the hardest part?","How long has it been feeling like this?","What goes through your mind when it's at its worst?","How has it been affecting you day to day?","What would you like to be different?","Has anything helped, even a little?","Is there anyone who knows what you're going through?","What do you think you need most right now?"];
export const STING: Lines = {sad:["That really stings.","That hurts.","That's painful to hear."],anxious:["No wonder you're on edge.","That's a scary thought to be stuck with."],overwhelmed:["That's so much.","No wonder you're worn out."],angry:["That's maddening.","I'd be fed up too."],ashamed:["That must chip away at how you see yourself.","That's harsher than you'd be with anyone else."],confused:["That's a tricky spot."]};
export const HARDNEWS = /\b(ill|illness|cancer|hospital|died|dying|dead|accident|operation|surgery|debt|owe|police|fired|redundan\w*|divorc\w*|split up|stressful|difficult|struggl\w*|worse|crushing|killing me|drives me|mad at|shouting|broken|problem|trouble|behind|deadline|too|messed|row|bully\w*|unfair|worr\w*|losing|leaving|gone|miss|sorry|annoy\w*|rude|ignores?|weeks|months)\b/i;
export const FEELING_LINE: Lines = {anxious:["That sounds really unsettling.","Worry like that can take up so much room inside.","No wonder your mind won't settle."],
    overwhelmed:["That's too much for one person at one time.","No wonder you feel stretched thin.","That sounds exhausting."],
    sad:["That sounds really painful.","That's a horrible feeling.","I'm sorry. That's rotten."],
    angry:["That would get under anyone's skin.","I'd be frustrated too.","That sounds really unfair."],
    ashamed:["It sounds like you're being really hard on yourself.","Those are tough words to say about yourself.","That's a lot of blame to be putting on yourself."],
    confused:["It's really hard when the way forward isn't clear.","Being stuck like that is so uncomfortable.","Not knowing what to do is its own kind of tiring."]};

/** One concrete thing to do, by subject, for when they ask. */
export const STEPS: { k: string; re: RegExp; step: string[] }[] = [
  { k: "work", re: /\b(work|job|boss|manager|office|colleague|deadline|meeting|client|career|shift|overtime|promotion)\b/i,
    step: ["Here's what I'd do: pick the one task that is actually causing the dread and give it twenty minutes tomorrow morning, before email. The rest of the list gets easier once that one moves.","Try this: write down the three things on your plate, then ask your manager which one to drop. Making him choose is fairer than you quietly carrying all three.","One thing for tonight: decide now what time you are leaving tomorrow, and tell one person. A finish time you have said out loud is much harder to slide past."] },
  { k: "study", re: /\b(school|exam|exams|test|homework|study|studying|class|teacher|university|college|grades?|assignment|revision)\b/i,
    step: ["Try this tonight: pick one topic, close the notes, and write down everything you remember. The gaps you find are exactly what to study next. Testing yourself beats rereading, by a long way.","Here's a way in: set a timer for twenty-five minutes on the hardest thing, with your phone in another room, then stop. Starting is the whole battle.","Break it down now: what is the smallest piece you could finish in one sitting? Do that piece today and leave the rest alone."] },
  { k: "family", re: /\b(family|mum|mom|mother|dad|father|parents?|brother|sister|siblings?|son|daughter|kids?|children|grandma|grandpa|aunt|uncle|cousin)\b/i,
    step: ["One thing that helps: say the specific thing rather than the whole history. 'When plans change last minute, I feel like an afterthought.' One sentence, one occasion, no list of past examples.","Here's what I'd try: pick the calmest moment you can find, not the moment it happens, and raise one thing only. Nothing lands in the middle of a row.","You can love someone and still need less of them. What would a smaller dose look like this week, in practice?"] },
  { k: "friends", re: /\b(friends?|friendship|bestie|mates?|classmates?|group chat|left out|ignored)\b/i,
    step: ["Say it straight, once: 'hey, I felt left out of that.' No preamble and no apology for bringing it up. Most friendships survive the honest version better than the quiet resentment.","Here's what I'd do: send the message you keep drafting. A short, warm, slightly awkward one beats a perfect one you never send.","A friendship needs someone to go first. If it has been your turn to reach out every time lately, it is fair to say so."] },
  { k: "love", re: /\b(boyfriend|girlfriend|partner|husband|wife|crush|relationship|break ?up|broke up|dating|divorce|ex)\b/i,
    step: ["When things are calm, not mid-argument, try naming one need rather than one complaint. 'I need a bit more notice about plans' lands where 'you never tell me anything' cannot.","Here's a question worth sitting with: what would need to change for this to feel good again, specifically? Write it down. Vague unhappiness is very hard to act on.","If you are going over the same ground again and again, decide one thing to say out loud this week. Rehearsing it with me forever is the comfortable option, not the useful one."] },
  { k: "sleep", re: /\b(sleep|insomnia|nightmares?|awake|bedtime|can'?t sleep|tired all the time)\b/i,
    step: ["Tonight: phone on the charger across the room before you get into bed, and the same wake-up time tomorrow whatever happens overnight. Those two do most of the work.","Here's what I'd change first: if you are lying awake more than twenty minutes, get up, sit somewhere dim and dull until you feel sleepy, then go back. Staying in bed awake teaches your brain that bed is for worrying.","Try a worry list: ten minutes before bed, write down everything circling and one next step for each. It is on paper so your brain can stop rehearsing it at 2am."] },
  { k: "money", re: /\b(money|bills|rent|debt|salary|pay|broke|afford|expensive|loan)\b/i,
    step: ["I can't give financial advice, but here is the step that usually unsticks people: write down the actual number you owe or are short by. The vague version is heavier to carry than the real one.","One thing for this week: pick the single bill or letter you have been avoiding and open it. Most of them are more negotiable than they look, and nothing improves while it is unopened.","If it is a debt, most countries have free, confidential debt advice services. Ringing one is a practical move, not an admission of anything."] },
  { k: "health", re: /\b(sick|ill|pain|headache|doctor|hospital|injury|hurt|unwell|medicine|medication)\b/i,
    step: ["I can't give medical advice, so the useful step is the boring one: book the appointment. Pick the time now, today or tomorrow morning, rather than deciding to do it 'soon'.","Write down when it started, what makes it better or worse, and anything you have tried. Five minutes now, and the appointment goes far better.","If you have been putting off the call, name the actual fear. It is usually what they might say, not the call itself, and that is worth knowing before you dial."] },
  { k: "screens", re: /\b(phone|social media|instagram|tiktok|scrolling|screen time|gaming too much|addicted to games)\b/i,
    step: ["Here's the change that works: make it harder, not more forbidden. The app off the home screen, the phone out of the bedroom overnight, notifications off for the worst one. Willpower loses to a thumb that already knows the way.","Try swapping rather than stopping: decide now what you will do instead at the moment you usually reach for it. An empty gap just gets filled by the same thing.","One honest question: what is it giving you at that hour? Rest, numbing, company? The answer tells you what to replace it with."] },
  { k: "lonely", re: /\b(no one|nobody) (cares|understands|likes me|listens)\b/i,
    step: ["Here's one small thing for this week: message one person something that needs an answer, not just 'hey'. A question is much easier to reply to.","Try putting yourself somewhere with other people in it, even without talking to them. A cafe, a walk somewhere busy, a class. It is not the same as company, but it takes the edge off while you build the rest.","Loneliness makes reaching out feel riskier than it is. Pick the easiest person on your list, not the most important one, and start there."] }
];
