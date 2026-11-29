// Text as the page shows it.

// Text with code, an address or a label on screen marked between backticks.
export function InlineText({ text }: { text: string }) {
  return text.split("`").map((piece, i) => (i % 2 === 1 ? <code key={i}>{piece}</code> : piece));
}

export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

// What a bar of Flows adds to its label when some written Flows are new: ", 1 new and not committed yet".
export function notCommitted(fresh: number): string {
  return fresh > 0 ? `, ${fresh} new and not committed yet` : "";
}

// "a Cook", but "an Admin". A name that starts with a vowel sounded as "you" or "one" takes "a",
// as "a User" does, and a name with its own article keeps it.
export function withArticle(name: string): string {
  if (/^(a|an|the)\s/i.test(name)) return name;
  return `${/^[aeiou]/i.test(name) && !/^(us|uni|eu|one)/i.test(name) ? "an" : "a"} ${name}`;
}
