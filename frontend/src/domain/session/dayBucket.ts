export type DayBucket = 'matin' | 'apresMidi' | 'soir' | 'nuit';

export type AmbienceChoice = 'heure' | DayBucket;

export function bucketForHour(hour: number): DayBucket {
  if (hour >= 22 || hour < 5) return 'nuit';
  if (hour < 12) return 'matin';
  if (hour < 18) return 'apresMidi';
  return 'soir';
}
