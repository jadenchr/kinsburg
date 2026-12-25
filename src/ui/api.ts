// Contract for the page UI (everything drawn in HTML over the canvas).
// Implemented in src/ui/index.ts.
import type { CityData, Resident } from '../types';
import type { BuildInfo, BuildingRef } from '../city/api';
import type { SkyState } from '../theme';
import type { TownInfo } from '../data/town';
import type { TownSection } from './town';
import type { NewYear } from '../season';

export interface CityStats {
  /** city day number, Day 1 = founding day */
  day: number;
  residents: number;
  /** true while the city holds generated sample residents */
  demo: boolean;
}

export interface AppUI {
  /** Loading splash with 0..1 progress. */
  setLoading(progress: number): void;
  /** Hide the splash. */
  ready(): void;
  /** Data failed to load. `retry` reloads. */
  showError(retry: () => void): void;
  setStats(stats: CityStats): void;
  /** Re-tint the UI for the time of day and update the clock. */
  setSky(sky: SkyState, now: Date): void;
  /** The New Year countdown chip and the last ten seconds; null outside the season. Call once a second. */
  setNewYear(newYear: NewYear | null): void;
  /** Open the resident card. */
  openResident(resident: Resident, data: CityData): void;
  /** Open the card for a city building: who works there and how to join them. */
  openBuilding(building: BuildingRef, data: CityData): void;
  /** Open the card for something the city built: what it is, who asked, when. */
  openBuild(build: BuildInfo): void;
  /** A small message at the bottom of the screen (found a secret, saved plot…). */
  toast(text: string): void;
  /** "Secrets 2/6" counter; hidden until at least one is found. */
  setSecrets(found: number, total: number): void;
  closeCard(): void;
  /** Search found nobody with that handle. */
  showNotFound(handle: string, account: string): void;
  /** User submitted a search (raw text as typed). */
  onSearch(cb: (query: string) => void): void;
  /** A place in the town hall's Christmas gifts list was chosen: its landmark or station id. */
  onFocusLandmark(cb: (id: string) => void): void;
  /** Mayor, votes, sponsors and perk links for the town hall panel and the card. */
  setTown(town: TownInfo, data: CityData): void;
  /** Open the town hall panel, optionally at a section. */
  openTown(section?: TownSection): void;
  /** Card was closed by the user. */
  onCardClosed(cb: () => void): void;
}

export type CreateUI = (root: HTMLElement) => AppUI;
