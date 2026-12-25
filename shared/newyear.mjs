// New Year resolutions: a resident comments "RESOLUTION read 12 books" and it goes up on the wish
// wall in the town square and on their house card. Shared by the Worker (worker/src/newyear.ts)
// and the browser. Types: newyear.d.mts.
//
// These are strangers' words shown on a public map, so anything the filter isn't sure about is held
// for the owner instead of shown (GET /admin/newyear lists it, POST /admin/newyear shows or hides one).

/** The year being welcomed, and when comments count (wide enough for every time zone). */
export const RESOLUTIONS = { year: 2027, from: Date.parse('2026-12-25T00:00:00Z'), to: Date.parse('2027-01-16T00:00:00Z') };
/** Longest resolution shown; longer ones are cut at a word. */
export const RESOLUTION_MAX = 80;

const WORD = '(?:new ?year\'?s? )?res+[ao]l+u(?:t|s|ti|ss)i?ons?';
const YEAR = '(?:20)?27';
const LINK = '(?:\\s*(?:for|in|this|the|new|year|20?27|is|are|was|will be|would be|to be|:|=|-|–|—|,|\\.|!|👉|➡️))*';
const LEAD = new RegExp(`^(?:(?:my|our|here'?s my|ok|okay|so)\\s+)*(?:(?:${YEAR}|new ?year'?s?|biggest|main|only|first|number one|#1)\\s+)*(?:${WORD}|${YEAR}\\s+goals?|new ?year'?s?\\s+goals?|goals?\\s+(?:for|in)\\s+${YEAR})(?![a-z])${LINK}\\s*`, 'iu');
/** "resolution is so bad": talking about the video, not next year */
const PICTURE = /^(?:(?:so|very|too|really|kinda|just|looks?)\s+)*(?:bad|low|trash|poor|high|blurry|awful|terrible|\d+ ?(?:p|k|px)\b)/i;

const tidy = (text) => String(text ?? '').normalize('NFKC').replace(/[’‘`´]/g, "'").replace(/[“”]/g, '"')
  .replace(/[\p{Cc}\p{Cf}\p{Co}]/gu, (c) => (c === '\u200d' ? c : ' ')).replace(/\s+/g, ' ').trim();

/**
 * The resolution in a comment, as the person wrote it, or null. The comment has to start with the
 * word (a tag before it is fine): "RESOLUTION read more", "my 2027 resolution is to call mum 📞".
 * Questions ("what's your resolution?") and the word on its own give null.
 */
export function parseResolution(text) {
  const t = tidy(text).replace(/^(?:@[a-z0-9._]+[\s,:]*)+/i, '');
  const m = LEAD.exec(t);
  if (!m) return null;
  const rest = t.slice(m[0].length).trim();
  if (PICTURE.test(rest) || (rest.match(/\p{L}/gu) ?? []).length < 3) return null;
  return rest;
}

/** "RESOLUTION" or "resolution?" with nothing after it: they want to know how it works. */
export function asksResolution(text) {
  const t = tidy(text).replace(/^(?:@[a-z0-9._]+[\s,:]*)+/i, '');
  const m = LEAD.exec(t);
  return !!m && !/\p{L}/u.test(t.slice(m[0].length));
}

// Matched as whole words after undoing l33t spelling and stretched letters.
const WORDS = new Set(('ass asses arse asshole bastard bastards bitch bitches bitchy blowjob bollocks boner boob boobs booty bullshit cock cocks coochie cum cumming cunt cunts damn dick dicks dickhead dildo dyke ' +
  'escort fag fags faggot fap fuck fucks fucked fucker fucking fck fcking fuk fuking gangbang hentai hoe hoes horny hooker incest jerkoff kinky lesbo milf naked nazi nazis negro nude nudes onlyfans orgasm orgy ' +
  'pedo pedophile penis piss pissed porn porno pube pussy queer rape raped rapist retard retarded retards semen sex sexy sexual shit shits shitty shag simp slut sluts sperm stripper tits titties tranny twat vagina virgin virginity wank wanker whore whores wtf stfu ' +
  'kill killing killed murder murdering stab stabbing shoot shooting bomb bombing bombs terrorist terrorism gun guns weapon weapons die dying dead death suicide suicidal kms kys selfharm overdose hang ' +
  'hate hates hitler isis kkk genocide jihad lynch ' +
  'weed cocaine coke heroin meth molly lsd drug drugs vape vaping drunk ' +
  'crypto bitcoin forex casino betting bet giveaway promo telegram whatsapp snapchat snap ' +
  'trump biden modi putin israel palestine gaza').split(' '));
// Bad anywhere, even glued to other words. Kept to strings that don't hide in innocent ones.
const PARTS = ['nigg', 'niger', 'fagg', 'fuck', 'phuck', 'cunt', 'bitch', 'whore', 'porn', 'pussy', 'rapist', 'killyour', 'killmy', 'killhim', 'killher', 'killthem', 'hurtmyself', 'cutmyself', 'endmylife', 'endit', 'onlyfan', 'hitler', 'chink', 'spic ', 'kike', 'paki', 'tranny', 'asshole', 'shit', 'dickhead', 'blowjob'];
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i', '|': 'i', '€': 'e', '+': 't' };

/**
 * Is this fit to show? Returns the text to show, or why it is held:
 *   rude      a word from the lists above
 *   personal  a link, email, long number or someone else's @ (ads, and people's private details)
 *   unreadable a script the word lists don't cover, or no real words
 */
export function checkResolution(text) {
  const t = tidy(text);
  if (/https?:|www\.|\b[a-z0-9-]+\.(?:com|net|org|io|co|me|app|shop|xyz|in|link|ly|gg|tv)\b|@|#\S/i.test(t) || t.replace(/[\s().+-]/g, '').match(/\d{5,}/)) return { ok: false, why: 'personal' };
  const letters = t.match(/\p{L}/gu) ?? [];
  // a mostly foreign script, or look-alike letters slipped into a Latin word
  if (letters.length < 3 || letters.some((c) => !/\p{Script=Latin}/u.test(c))) return { ok: false, why: 'unreadable' };
  const plain = t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const variants = [plain, plain.replace(/(?<=[a-z@$!|€+0-9])[0134578@$!|€+](?=[a-z0-9@$!|€+])|\b[0134578@$!|€+](?=[a-z])/g, (c) => LEET[c] ?? c)];
  for (const v of variants) {
    const words = v.replace(/'/g, '').replace(/[^a-z]+/g, ' ').trim().split(' ');
    const once = words.map((w) => w.replace(/(.)\1+/g, '$1'));
    if (words.some((w) => WORDS.has(w)) || once.some((w, i) => w !== words[i] && WORDS.has(w) && w.length > 2)) return { ok: false, why: 'rude' };
    // letters spaced or dotted out: "f u c k", "s.h.i.t"
    const spelled = v.replace(/[^a-z]+/g, ' ').replace(/\b([a-z]) (?=[a-z]\b)/g, '$1');
    if (spelled.split(' ').some((w) => WORDS.has(w))) return { ok: false, why: 'rude' };
    const glued = words.join(''), gluedOnce = once.join('');
    if (PARTS.some((p) => (p.endsWith(' ') ? words.includes(p.trim()) : words.some((w) => w.includes(p)) || (p.length > 6 && glued.includes(p)) || once.some((w) => w.includes(p)) || (p.length > 6 && gluedOnce.includes(p))))) return { ok: false, why: 'rude' };
  }
  // masked swearing: "f**k", "sh*t"
  if (/[a-z][*#%]+[a-z]?/i.test(t)) return { ok: false, why: 'rude' };
  let out = t.replace(/^["'\s,.:;-]+/, '').replace(/^to (?=\p{L})/iu, '').replace(/([!?.,])\1{2,}/g, '$1').replace(/"+$/, '').trim();
  const chars = [...out];
  if (chars.length > RESOLUTION_MAX) out = chars.slice(0, RESOLUTION_MAX - 1).join('').replace(/\s+\S*$/, '').replace(/[\s,.;:-]+$/, '') + '…';
  return { ok: true, text: out.charAt(0).toUpperCase() + out.slice(1) };
}
