// Rank titles for the Results screen. Thresholds are per difficulty because the two scoring systems differ:
//  - Casual: 1,000 per right pin, 100 per wrong pin, so totals are 5,000 / 4,100 / 3,200 / 2,300 / 1,400 / 500 before clue costs.
//    The top rank needs all 5 right; 4 right is Seasoned Taster.
//  - Explorer: the distance curve is generous (anything under about 1,000 km scores 958 or more), so the bars sit higher:
//    the top rank means roughly 1,100 km or closer on average.
export const RANKS = [
  { title: 'Atlas Grand Master', casual: 4500, explorer: 4800 },
  { title: 'Seasoned Taster', casual: 3500, explorer: 4000 },
  { title: 'Curious Palate', casual: 2500, explorer: 3000 },
  { title: 'Weekend Explorer', casual: 1500, explorer: 1500 },
  { title: 'Fresh Pour', casual: 0, explorer: 0 },
]

/** A flight's difficulty: the one used for most rounds (ties go to Explorer). Older saved guesses had none and count as Explorer. */
export function flightDifficulty(guesses) {
  const casual = guesses.filter((g) => g.difficulty === 'casual').length
  return casual > guesses.length / 2 ? 'casual' : 'explorer'
}

export function rankFor(total, difficulty) {
  const key = difficulty === 'casual' ? 'casual' : 'explorer'
  return RANKS.find((r) => total >= r[key]).title
}
