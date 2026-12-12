// Every negative amount shows in red, on screen and in every export, in this app and in
// gspis-app alike (the user's rule, 2026-11-09). Only a negative figure is red: a budget
// line's variance is no longer coloured by whether it is good news.

export const NEGATIVE_AMOUNT_COLOR = '#ef4444'
/** The same red for jsPDF, which takes RGB. */
export const NEGATIVE_AMOUNT_RGB: [number, number, number] = [239, 68, 68]
/** The same red for docx, which takes hex without the '#'. */
export const NEGATIVE_AMOUNT_HEX = 'EF4444'

/** Below zero once rounded to the centavo, so a -0.004 that prints as 0.00 isn't red. */
export function isNegativeAmount(value: number): boolean {
  return Math.round(value * 100) < 0
}

/** The colour to print `value` in: red when negative, otherwise `otherwise` (left unset, the
 *  text keeps the colour around it). */
export function amountColor(value: number, otherwise?: string): string | undefined {
  return isNegativeAmount(value) ? NEGATIVE_AMOUNT_COLOR : otherwise
}

const NEGATIVE_AMOUNT_TEXT =
  /^\s*(?:₱\s?)?(?:[-−]\s*(?:₱|PHP\s?)?\s*([\d,]*\.?\d+)|\(\s*(?:₱|PHP\s?)?\s*([\d,]*\.?\d+)\s*\))\s*$/

/** The same test for an amount that is already text, such as a report cell: "-1,250.00",
 *  "-₱1,250.00" or "(1,250.00)". The whole text has to be the amount, so "-", "-5 days" or a
 *  date never count, and neither does "-0.00". */
export function isNegativeAmountText(text: string): boolean {
  const match = NEGATIVE_AMOUNT_TEXT.exec(text)
  if (!match) return false
  return Number((match[1] ?? match[2]).replace(/,/g, '')) > 0
}
