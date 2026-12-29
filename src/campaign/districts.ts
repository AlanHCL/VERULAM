// The ten districts, where they stand in the city, and what opens them up.
import type { Campaign } from './campaign';

export interface District {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Districts that must be held first. */
  needs: string[];
  /** Where the map button sits relative to the true spot, in buttons, so that none overlap. */
  nudge: [x: number, y: number];
}

export const DISTRICTS: District[] = [
  { id: 'st-peters-street', name: 'St Peter’s Street', lat: 51.752468, lon: -0.338682, needs: [], nudge: [0.45, 0.4] },
  { id: 'st-peters-church', name: 'St Peter’s Church', lat: 51.755548, lon: -0.335056, needs: ['st-peters-street'], nudge: [0.1, -0.15] },
  { id: 'clock-tower', name: 'Clock Tower', lat: 51.751356, lon: -0.340484, needs: ['st-peters-street'], nudge: [0.4, 1.55] },
  { id: 'cathedral-grounds', name: 'Cathedral', lat: 51.750255, lon: -0.342564, needs: ['st-peters-street'], nudge: [-0.35, 1.85] },
  { id: 'victoria-playing-fields', name: 'Victoria Playing Fields', lat: 51.755601, lon: -0.346059, needs: ['st-peters-church'], nudge: [-0.25, -0.05] },
  { id: 'verulam-golf-course', name: 'Golf Course', lat: 51.73718, lon: -0.325025, needs: ['cathedral-grounds'], nudge: [0, 0] },
  { id: 'verulamium-park', name: 'Verulamium Park', lat: 51.750679, lon: -0.350384, needs: ['clock-tower', 'cathedral-grounds'], nudge: [-0.1, 0.3] },
  { id: 'clarence-park', name: 'Clarence Park', lat: 51.753317, lon: -0.323738, needs: ['victoria-playing-fields'], nudge: [0.1, -0.25] },
  { id: 'hatfield-road-cemetery', name: 'Cemetery', lat: 51.751122, lon: -0.318809, needs: ['clarence-park'], nudge: [0, 0.4] },
  { id: 'city-station', name: 'City Station', lat: 51.7502, lon: -0.3278, needs: ['verulamium-park', 'hatfield-road-cemetery', 'verulam-golf-course'], nudge: [0.15, 0.8] },
];

export type DistrictState = 'held' | 'open' | 'locked';

/** `explorer` opens every district, whatever has been taken. */
export function districtState(c: Campaign, d: District, explorer = false): DistrictState {
  if (c.held[d.id] !== undefined) return 'held';
  return explorer || d.needs.every((n) => c.held[n] !== undefined) ? 'open' : 'locked';
}

export const isDistrict = (id: string): boolean => DISTRICTS.some((d) => d.id === id);
export const cityHeld = (c: Campaign): boolean => DISTRICTS.every((d) => c.held[d.id] !== undefined);
