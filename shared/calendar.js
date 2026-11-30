// Calendrier de Brumeval : on compte les années depuis la nuit où le Glas a sonné à rebours.
// Horloge du jeu en secondes (1 jour = 86 400 s de jeu = 24 minutes réelles).

export const DAY = 86400;
export const DAYS_PER_SEASON = 7;
export const SEASONS = [
  { id: 'printemps', name: 'printemps', lune: 'Lune des Semailles', sunrise: 6, sunset: 19.5 },
  { id: 'ete', name: 'été', lune: 'Lune des Moissons', sunrise: 5, sunset: 21 },
  { id: 'automne', name: 'automne', lune: 'Lune des Brumes', sunrise: 7, sunset: 18 },
  { id: 'hiver', name: 'hiver', lune: 'Lune du Glas', sunrise: 8, sunset: 16.5 },
];
export const DAYS_PER_YEAR = DAYS_PER_SEASON * SEASONS.length;
export const FIRST_YEAR = 8; // « Les cendres tombent depuis sept hivers. »

export function calendarAt(clock) {
  const totalDays = Math.floor(clock / DAY);
  const hour = (clock % DAY) / 3600;
  const dayOfYear = totalDays % DAYS_PER_YEAR;
  const s = SEASONS[Math.floor(dayOfYear / DAYS_PER_SEASON)];
  return {
    hour, totalDays, dayOfYear,
    day: (dayOfYear % DAYS_PER_SEASON) + 1,
    season: s.id, seasonName: s.name, lune: s.lune,
    year: FIRST_YEAR + Math.floor(totalDays / DAYS_PER_YEAR),
    sunrise: s.sunrise, sunset: s.sunset,
    period: periodAt(hour, s),
  };
}

// aube : l'heure qui précède le lever ; soir : de 1 h avant le coucher jusqu'à 2 h après ; nuit sinon.
export function periodAt(hour, s) {
  if (hour >= s.sunrise - 1 && hour < s.sunrise + 1) return 'aube';
  if (hour >= s.sunrise + 1 && hour < s.sunset - 1) return 'jour';
  if (hour >= s.sunset - 1 && hour < s.sunset + 2) return 'soir';
  return 'nuit';
}

// Obscurité du ciel (0 = clair, 1 = noir) : même en plein jour, la cendre voile le ciel.
export function skyDarkness(hour, s) {
  const day = 0.5, night = 0.9;
  if (hour >= s.sunrise + 1 && hour < s.sunset - 1) return day;
  if (hour >= s.sunrise - 1 && hour < s.sunrise + 1) return night - ((hour - (s.sunrise - 1)) / 2) * (night - day);
  if (hour >= s.sunset - 1 && hour < s.sunset + 2) return day + ((hour - (s.sunset - 1)) / 3) * (night - day);
  return night;
}

export const ordinal = (d) => (d === 1 ? '1er' : `${d}e`);
export const dateLabel = (c) => `${ordinal(c.day)} jour de la ${c.lune}, an ${c.year} après le Glas`;

// --- Météo ---------------------------------------------------------------------------
// Temps désactivés : ni tirés par le climat, ni proposés aux MJ.
export const DISABLED_WEATHERS = new Set(['neige']);

export const WEATHERS = {
  clair: { name: 'ciel dégagé', dark: 0 },
  couvert: { name: 'ciel couvert', dark: 0.05 },
  brume: { name: 'brume', dark: 0.05, aggro: -2 },
  pluie: { name: 'pluie', dark: 0.1 },
  orage: { name: 'orage', dark: 0.18, undeadAggro: 2 },
  neige: { name: 'neige', dark: 0.04, speed: 0.85 },
  cendres: { name: 'pluie de cendres', dark: 0.12, undeadAggro: 1 },
};

// Probabilités de chaque temps selon la saison (on y tend petit à petit, sans sauts brusques).
export const CLIMATE = {
  printemps: { clair: 3, couvert: 3, brume: 2, pluie: 3, orage: 1, cendres: 1 },
  ete: { clair: 5, couvert: 2, brume: 1, pluie: 1, orage: 2, cendres: 1 },
  automne: { clair: 1, couvert: 3, brume: 4, pluie: 3, orage: 1, cendres: 2 },
  // Neige mise de côté pour l'instant (son rendu reste dans le code) : l'hiver est gris, brumeux et pluvieux.
  hiver: { clair: 2, couvert: 4, brume: 4, pluie: 2, cendres: 3 },
};
