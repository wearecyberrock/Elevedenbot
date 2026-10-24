import { atom } from 'nanostores'

import type { SlashCatalog } from '../types.js'

/** Read-only mirror of the slash-command catalog for the fixed workspace chrome. */
export const $slashCatalog = atom<null | SlashCatalog>(null)
