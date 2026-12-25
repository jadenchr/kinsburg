// Template replies to comments that aren't MOVE IN: build requests, villas and skyscrapers, jobs,
// pets, RESPOND, "where's my house", compliments, questions, friends tagged. The Worker picks the
// kind (chatKind), fills in what it knows about the commenter and queues the reply (worker/src/chat.ts).
// Two short lines, no links. Templates rotate through a shuffled deck per kind, like the welcomes.
//
// Placeholders: {h} handle, {n} resident number, {job} job, {home} villa/skyscraper, {no} home number,
// {thing} + {emoji} the requested build, {role} + {emoji} a Doomsday role, {pet}, {stat} the stat the mayor funded, {friend} tagged handle.
// A template whose placeholder is unknown is passed over for the next one (see fillChat).

import { parseBuildRequest, BUILD_BY_KIND } from './builds.mjs';
import { matchesMoveIn, matchesCastMe, parseHomeCommand, parseJobCommand, parsePetCommand } from './residents-format.mjs';
import { matchesRespond } from './sim.mjs';
import { matchesRunForMayor, parseFund } from './politics.mjs';
import { parseSide } from './doomsday.mjs';
import { asksResolution, parseResolution } from './newyear.mjs';

const fold = (text) => String(text ?? '').normalize('NFKC').toLowerCase().replace(/[^a-z0-9@._?]+/g, ' ').trim();

/** Never answered: elections (finished), spam, insults. */
const SKIP = [
  [/\b(vote\w*|mayor\w*|election\w*|elect|nominat\w*|campaign\w*|ballot)\b/, 'election'],
  [/\b(follow ?back|f4f|l4l|check (out )?my|dm me|promo|promote|collab|giveaway|crypto|bitcoin|forex|earn \$|onlyfans)\b/, 'spam'],
  [/\b(fuck|shit|bitch|cunt|whore|slut|retard|nigg|fag|kys|kill yourself|porn)/, 'abusive'],
  [/\b(scam|fake|bot|stupid|trash|garbage|cringe|ugly|boring|dumb)\b/, 'negative'],
];

export const CHAT = {
  build: [
    '{emoji} {thing} is on the build list, @{h}\nMost-liked requests get built first, rally the likes 🔥',
    'Love it 🏗️ {thing} request saved\nThe more likes it gets, the sooner it rises {emoji}',
    'Noted, @{h} {emoji} {thing} for Kinsburg\nTop-liked requests get built every day 👷',
    '{thing}? The builders are interested 👷\nGet your friends to like this comment {emoji}',
    'Added {thing} to the wish list {emoji}\nLikes decide what Kinsburg builds next 🏗️',
  ],
  home_has: [
    '{home} #{no} is yours, @{h} ✨\nWatch for it lighting up in the next Reel 🌙',
    'Done 🔑 #{n} lives in {home} #{no}\nThe view is all yours 🌇',
    'Your {home} is ready, @{h} 🏡\nNumber {no}, look for it in the next Reel 👀',
    '{home} #{no} has your name on it ✨\nWelcome to the good side of town, #{n} 😎',
    'Keys handed over 🗝️ {home} #{no}\nEnjoy it, @{h} ✨',
  ],
  home_wait: [
    'You are in line for a {home}, @{h} ⏳\nThey go out as space opens up 🏗️',
    '{home} request saved ✨\nYou move up as the town grows, @{h} 🏙️',
    'The {home}s are all taken right now ⏳\nYou are on the list, @{h} 📝',
  ],
  job_ok: [
    '{job} it is, @{h} 💼\nYour new job shows up around town ✨',
    'New badge for #{n}: {job} 🪪\nKinsburg is lucky to have you 💛',
    'Hired ✅ @{h} is our new {job}\nFirst shift starts now 💼',
    '{job} #{n} reporting for duty 🫡\nThe town just got better ✨',
  ],
  job_wait: [
    'Job change saved, @{h} 📝\nJobs can change once every few days, it kicks in soon ⏳',
    'You will be a {job} soon ✨\nOne job change every few days, @{h} 💼',
  ],
  pet: [
    'Pet request received 🐾\nLook for them by your front door in the next Reel, @{h}',
    'Your new best friend is home 🐶\nGive them a wave next time the camera flies past 👋',
    'A pet for #{n} 🐾\nKinsburg just got a little cuter ✨',
  ],
  respond: [
    'Thanks for answering the call, @{h} 🚒\nKinsburg runs on neighbours like you 💛',
    'On it 🫡 #{n} is on the way\nThe town owes you one 🙌',
    'Shift logged, @{h} ✅\nEvery call answered keeps Kinsburg safe 💛',
    'Help is coming 🚨 thanks to @{h}\nThat is the Kinsburg spirit ✨',
  ],
  fund: [
    '{stat} funded, Mayor 🏛️\nThe town feels it by tomorrow ✨',
    'Mayor @{h} put the money into {stat} 💰\nWatch the numbers move 📈',
  ],
  doom_hero: [
    'It is official, @{h}: you are {role} {emoji}\nKinsburg is counting on you 💛',
    '{role} reporting for duty {emoji}\nLook up, @{h}, that is you over the rooftops ✨',
    'Hero it is 🦸 @{h} is {role} {emoji}\nThe Big Dim does not stand a chance',
  ],
  doom_villain: [
    'Oh no. @{h} is {role} {emoji}\nKinsburg will be keeping an eye on you 👀',
    'Villain it is 😈 Meet {role} {emoji}\nCause some trouble, @{h}, the town can take it',
    '{role} has entered Kinsburg {emoji}\nEveryone act natural, it is @{h} 👀',
  ],
  doom_missed: [
    'Not drawn this time, @{h} ☁️\nThe town draws names at random, yours could be next 👀',
    'Love the spirit, @{h} ✨\nOnly drawn residents get a role, watch for the next draw 🎲',
  ],
  resolution_ok: [
    'It is on the wish wall, @{h} 🎆\nThe whole town can read it now 👀',
    'Pinned to the wall in the town square ✨\nThe whole town is rooting for you, #{n} 💛',
    'Resolution saved, @{h} 📌\nTap your house to see it on your card 🏡',
    'Now it is official, #{n} 🎉\nKinsburg heard you, see you in 2027 ✨',
  ],
  resolution_new: [
    'Love that one ✨ Comment MOVE IN first\nThen it goes up on the wish wall, @{h} 🎆',
    'Great resolution 🎆 It needs a house to hang on\nComment MOVE IN and it goes up too 🏡',
  ],
  resolution_how: [
    'Comment RESOLUTION and then yours, @{h} 📌\nIt goes up on the wish wall in the town square 🎆',
    'Start with the word RESOLUTION, then write it ✨\nThe whole town will see it on the wall 🎆',
  ],
  cast: [
    'You are on the casting list, @{h} 🎬\nWatch for a cameo in the Reels ✨',
    'Casting confirmed 🎥\nKinsburg might just make you famous, @{h} 🌟',
  ],
  where_resident: [
    'You are #{n}, @{h} 🏡\nWatch for your street in the next Reel 👀',
    'Right here in Kinsburg, #{n} 🏡\nThe camera passes your street soon 🎥',
    'Still home, @{h} ✨ resident #{n}\nYour lights are on 🌙',
  ],
  where_new: [
    'Comment MOVE IN and you get a house, @{h} 🏡\nYour new neighbours are waiting ✨',
    'Not moved in yet 👀 Comment MOVE IN\nA house is waiting for you 🏡',
  ],
  seen_me: [
    'That is you! 🎉 #{n}\nWave next time the camera flies past 👋',
    'Spotted 👀 @{h} lives here\nWelcome home, #{n} 🏡',
    'Famous already 🌟 resident #{n}\nKeep an eye on the next Reel 🎥',
  ],
  job_hint: [
    'Want to be a {job}? 💼 Comment JOB {JOB}\nYour badge changes the same day, @{h} ✨',
    'A {job} in Kinsburg? Yes please 🙌\nComment JOB {JOB} and it is yours ✨',
  ],
  idea: [
    'Love that idea, @{h} 💡\nThe builders are listening, likes decide what comes next 🔥',
    'Great idea 💡 Kinsburg grows from comments like this\nGet your friends to like it 🏗️',
    'Ooh 👀 @{h} has plans for Kinsburg\nThe most-liked ideas shape the town ✨',
  ],
  tag: [
    'Bring them in 👋 Tell @{friend} to comment MOVE IN\nFriends get the plot next door 🏡',
    '@{friend} has a house waiting 🏡\nComment MOVE IN to grab it ✨',
  ],
  question: [
    'Good question, @{h} 🤔\nComment MOVE IN for a house, or name a building you would love 🏗️',
    'Ask away 🙌 Kinsburg grows from comments\nMOVE IN for a house, a request for a building ✨',
    'Hey @{h} 👋 Everything here is built from comments\nTry MOVE IN, or tell us what Kinsburg needs 🏙️',
  ],
  praise_resident: [
    'Thank you, #{n} 💛\nKinsburg is better with you in it ✨',
    'Means a lot, @{h} 🥹\nMore of your town every day 🏡',
    'Glad you love it, #{n} ✨\nStay close, the town keeps growing 🏗️',
  ],
  praise_new: [
    'Thank you, @{h} 💛\nComment MOVE IN and you can live here too 🏡',
    'Glad you like it ✨\nThere is a house with your name on it, just comment MOVE IN 🏡',
    'Thanks @{h} 🥹\nWant to live here? Comment MOVE IN 🏡',
  ],
  hello_resident: [
    'Hey #{n} 👋 Good to see you around town\nKinsburg says hi back ✨',
    'Hi @{h} 💛 your street says hello\nSee you in the next Reel 🎥',
    'Hey neighbour 👋 #{n}\nThanks for stopping by ✨',
  ],
  hello_new: [
    'Thanks for stopping by, @{h} 🏡\nComment MOVE IN and you get a house in Kinsburg ✨',
    'Hey @{h} 👋 Want a house here?\nJust comment MOVE IN 🏡',
    'Hi @{h} ✨ Kinsburg grows from comments\nMOVE IN gets you a home 🏡',
  ],
};

const PRAISE = /\b(love|cool|amazing|nice|wow|beautiful|cute|awesome|great|fire|lit|insane|crazy|perfect|gorgeous|best|so good|obsessed|adorable|wholesome|vibes?|yay)\b/;
const WHERE = /(where (is|s|are) (my|me|i)|where am i|cant see (me|my)|can t see (me|my)|can not see (me|my)|cannot see (me|my)|find (me|my)|my house|my home|i dont see|i don t see|where my)/;
const IDEA = /\b(add|build|make|can we|can you|could we|lemme|let me get|give us|we need|i want|i need|please|pls+|plz|should have|needs? a)\b/;
const SEEN_ME = /(i see me|i see my|thats me|that s me|that is me|found me|i found (me|my)|its me|it s me|there i am|my house is)/;

/**
 * What kind of reply a comment gets, or { skip } with the reason it gets none.
 * @returns {{ kind: string, thing?: string, emoji?: string, home?: string, job?: number, pet?: string, stat?: string, friend?: string, side?: string } | { skip: string }}
 */
export function chatKind(text, ownAccount = 'kinsburgtown') {
  const raw = String(text ?? '');
  const t = ` ${fold(raw)} `;
  if (!t.trim() && !/\p{Extended_Pictographic}/u.test(raw)) return { skip: 'empty' };
  if (matchesMoveIn(raw)) return { skip: 'move in' }; // welcomes handle these
  if (matchesRunForMayor(raw)) return { skip: 'election' };
  for (const [re, why] of SKIP) if (re.test(t)) return { skip: why };
  // before the commands: "RESOLUTION build a castle" is a resolution
  if (parseResolution(raw)) return { kind: 'resolution' };
  if (asksResolution(raw)) return { kind: 'resolution_how' };
  const fund = parseFund(raw);
  if (fund) return { kind: 'fund', stat: fund };
  if (matchesRespond(raw)) return { kind: 'respond' };
  if (matchesCastMe(raw)) return { kind: 'cast' };
  const side = parseSide(raw);
  if (side) return { kind: 'doomsday', side };
  const job = parseJobCommand(raw);
  if (job !== null && job !== undefined) return { kind: 'job', job };
  const pet = parsePetCommand(raw);
  if (pet && pet !== 'none') return { kind: 'pet', pet };
  const home = parseHomeCommand(raw);
  if (home) return { kind: 'home', home };
  const build = parseBuildRequest(raw);
  if (build && BUILD_BY_KIND[build]) return { kind: 'build', thing: BUILD_BY_KIND[build].label, emoji: BUILD_BY_KIND[build].emoji };
  // "I want to be a lawyer": point them at the JOB command
  const f = fold(raw);
  for (const be of f.matchAll(/\b(?:be an?|be the|become an?|work as an?|i m an?|im an?|i am an?) /g)) {
    const j = parseJobCommand(`job ${f.slice(be.index + be[0].length)}`);
    if (j !== null && j !== undefined) return { kind: 'job_hint', job: j };
  }
  if (SEEN_ME.test(t)) return { kind: 'seen_me' };
  if (WHERE.test(t)) return { kind: 'where' };
  // only tags: "@sam @alex" -> invite them
  const tags = [...raw.matchAll(/@([A-Za-z0-9._]{1,30})/g)].map((m) => m[1].replace(/\.+$/, '')).filter((h) => h.toLowerCase() !== ownAccount.toLowerCase());
  if (tags.length && !raw.replace(/@[A-Za-z0-9._]+/g, '').replace(/[\s\p{P}\p{Extended_Pictographic}‍️]/gu, '')) return { kind: 'tag', friend: tags[0] };
  if (raw.includes('?')) return { kind: 'question' };
  if (IDEA.test(t)) return { kind: 'idea' };
  if (PRAISE.test(t) || /[❤️😍🔥🥹🤩😭💛💖💕✨👏🙌]/u.test(raw)) return { kind: 'praise' };
  return { kind: 'hello' };
}

/**
 * Fill a template. Returns null when a placeholder has no value, so the caller tries the next one.
 * @param {string} tpl
 * @param {Record<string, string | number | null | undefined>} v
 */
export function fillChat(tpl, v) {
  let missing = false;
  const out = tpl.replace(/\{(\w+)\}/g, (_, k) => {
    const x = v[k];
    if (x === undefined || x === null || x === '') { missing = true; return ''; }
    return String(x);
  });
  return missing ? null : out;
}
