/**
 * Is this a job, or talk? A job ("find the lease and email it to Neha") takes several steps with tools
 * and is worth a stronger brain and more room to work; talk should be answered at once by the quick one.
 */
const DO = "(?:open|close|find|search|look|check|read|write|draft|send|email|e-mail|message|whatsapp|text|reply|forward|create|make|add|save|move|copy|rename|delete|sort|organi[sz]e|clean|tidy|fill|click|type|press|scroll|select|download|upload|install|book|order|schedule|plan|arrange|compare|summari[sz]e|translate|convert|update|edit|change|fix|set up|sign in|log in|post|print|export|collect|gather|list|go to|go through|visit|take|turn|play|put|paste|watch|research|prepare|build|sum|count|calculate|figure out|work out)";
/** what a job is done to */
const THING = /\b(?:files?|folders?|documents?|docs?|pdfs?|spreadsheets?|sheets?|excel|word|slides?|presentation|notepad|e-?mails?|inbox|mail|attachments?|invoices?|receipts?|contracts?|lease|letters?|reports?|notes?|calendar|meetings?|browser|chrome|edge|tabs?|websites?|pages?|sites?|online|web|form|screen|window|button|apps?|downloads?|desktop|photos?|screenshots?|whatsapp|messages?|contacts?|list|table|settings|computer|pc|laptop|folder)\b/;
const verbs = new RegExp(`\\b${DO}\\b`, "g");

export function isTask(text: string): boolean {
  const t = text.toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, " ").trim();
  const n = t.split(" ").length;
  if (n < 5) return false;
  // talk about life is talk, whatever verbs are in it
  if (/^(?:i (?:feel|felt|had|have been|am|was|think|miss|love|hate)|i'm|i've been|my (?:day|life|friend|wife|husband|mum|mom|dad)|what do you think|do you think|why (?:do|does|is|are|did)|tell me (?:a|about)|who|what(?:'s| is| are| was)) /.test(t) && !/\b(?:and|then) (?:then )?(?:open|email|send|save|write|put|add|message)\b/.test(t)) return false;
  const doing = new Set(t.match(verbs) ?? []).size, thing = THING.test(t);
  // two different things to do, joined up
  if (doing >= 2 && thing && (/\b(?:and|then|after that|next|also)\b|,/.test(t) || n > 10)) return true;
  // one that is several steps by nature
  return thing && (/\b(?:go through|fill (?:in|out)|look through|work through|organi[sz]e|clean up|tidy|sort out|compare|research|prepare|collect|gather|set up|step by step|all (?:of )?(?:my|the)|every|each of)\b/.test(t) || (doing >= 1 && n > 16));
}

/** What the brain is told when it is a job. */
export const JOB = "This is a job with several steps. Work through it with your tools, one step after the other, until it is really done: use what each result tells you, look again when the screen matters, and try another way when a step fails. Speak only when you are finished or need an answer: then say in one or two sentences what was done and what wasn't.";
