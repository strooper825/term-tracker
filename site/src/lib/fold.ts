/** Text as the search boxes compare it: lower case and without accents, so "Hernandez" finds
 *  "Hernández". Fold both the text searched and what was typed. */
export const fold = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
