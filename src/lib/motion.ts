const TABS = ['/', '/trainen', '/stats', '/meldingen', '/profiel']
let tapped = false
/** De knop Terug is getikt: dan schuift Hatsa! zelf. Bij terugvegen doet de iPhone dat al. */
export const goingBack = () => { tapped = true }
export const wasTapped = () => { const t = tapped; tapped = false; return t }

/** Welke kant een nieuw scherm op schuift. Tabs volgen hun plek in het menu, een scherm dieper komt van rechts. */
export function direction(from: string, to: string, pop: boolean, tappedBack: boolean): 'verder' | 'terug' | null {
  if (from === to || (pop && !tappedBack)) return null
  if (tappedBack) return 'terug'
  const a = TABS.indexOf(from), b = TABS.indexOf(to)
  return b < 0 ? 'verder' : a < 0 || b < a ? 'terug' : 'verder'
}
