/**
 * The special targets' names, as shown on their kill screens ("<name>
 * ELIMINATED XD"), in the radio callouts and in the Target dossier.
 *
 * This file is yours to edit: game updates never change it, so your names
 * survive every `git pull`. Change only the text between the quote marks,
 * keep the quote marks and the comma, and don't put an apostrophe inside a
 * name. New targets added in later updates get their default names in
 * config.ts until you add a line for them here.
 */
export const TARGET_NAMES: Partial<Record<'operative' | 'gremlin' | 'hoodie' | 'scrangini', string>> = {
  operative: 'THE OFF-LICENCE OPERATIVE',
  gremlin: 'THE DELIVERY GREMLIN',
  hoodie: 'DAX PUMBLETON',
  scrangini: 'SCRANGINI BANJO',
};
