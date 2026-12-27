const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
/** A quote counts only when it appears in the saved page text. */
export const quoteFound = (quote: string, text: string) => squash(quote) !== '' && squash(text).includes(squash(quote));
