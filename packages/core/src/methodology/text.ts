// Normalize for matching: NFKC (ligatures), curly quotes/dashes to ASCII, collapse whitespace.
// map[i] is the index in the ORIGINAL string of normalized char i, so offsets point at real page text.
export function normalize(s: string): { text: string; map: number[] } {
  let text = "";
  const map: number[] = [];
  let prevSpace = true;
  for (let i = 0; i < s.length; i++) {
    for (let ch of s[i].normalize("NFKC")) {
      if ("\u2018\u2019".includes(ch)) ch = "'";
      else if ("\u201C\u201D".includes(ch)) ch = '"';
      else if ("\u2013\u2014\u2212".includes(ch)) ch = "-";
      if (/\s/.test(ch)) {
        if (prevSpace) continue;
        ch = " ";
        prevSpace = true;
      } else prevSpace = false;
      text += ch;
      map.push(i);
    }
  }
  if (text.endsWith(" ")) { text = text.slice(0, -1); map.pop(); }
  return { text, map };
}

export const MIN_QUOTE_CHARS = 15; // shorter quotes match almost anywhere and prove nothing

// Find a verbatim passage in a page's text. Case-sensitive. Hyphenated line breaks are NOT repaired:
// a miss is routed to human review, which is the safe direction. // ponytail: add de-hyphenation if eval shows many false misses
export function findQuote(pageText: string, quote: string): { start: number; end: number } | null {
  const q = normalize(quote).text;
  if (q.length < MIN_QUOTE_CHARS) return null;
  const p = normalize(pageText);
  const i = p.text.indexOf(q);
  if (i === -1) return null;
  return { start: p.map[i], end: p.map[i + q.length - 1] + 1 };
}
