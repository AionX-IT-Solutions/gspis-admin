/** ICCG is now called CGS, but text saved under the old name keeps it: a printed receipt's lines,
 *  a Budget line's linked Cash Receipt categories. */
export function withCgsName(text: string): string {
  return text.replace(/\bICCG\b/g, 'CGS')
}
