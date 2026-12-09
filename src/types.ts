// Shared contracts for Kinsburg. Every module (city renderer, UI, data generator)
// codes against these types — change them only in this file.

/** One character per map tile, row-major, in CityData.tiles. */
export const TILE = {
  grass: 'g',
  road: 'r',
  water: 'w',
  park: 'p',
  plaza: 'z',
  farm: 'f',
  trees: 't',
  sand: 's',
} as const;
export type TileChar = (typeof TILE)[keyof typeof TILE];

export const JOBS = [
  'Baker', 'Barista', 'Teacher', 'Nurse', 'Florist', 'Carpenter', 'Librarian',
  'Fisher', 'Farmer', 'Painter', 'Musician', 'Mail carrier', 'Mechanic', 'Chef',
  'Gardener', 'Firefighter', 'Tailor', 'Shopkeeper', 'Beekeeper', 'Photographer',
  'Lighthouse keeper', 'Bus driver', 'Doctor', 'Coder', 'Architect', 'Potter',
  'Police officer', 'Vet', // append-only: a resident's stored job is an index into this list
  // asked-for jobs: mirror of shared/residents-format.mjs (same order)
  'Singer', 'Dancer', 'Actor', 'DJ', 'Rapper', 'Producer', 'Pianist', 'Guitarist', 'Drummer', 'Violinist',
  'Composer', 'Choreographer', 'Comedian', 'Magician', 'Film director', 'Animator', 'Illustrator',
  'Graphic designer', 'Designer', 'Fashion designer', 'Model', 'Influencer', 'Content creator', 'Streamer',
  'Esports player', 'Radio host', 'News anchor', 'Journalist', 'Writer', 'Author', 'Poet', 'Editor',
  'Translator', 'Videographer', 'Sculptor', 'Calligrapher', 'Tattoo artist', 'Surgeon', 'Dentist',
  'Pharmacist', 'Paramedic', 'Midwife', 'Psychologist', 'Therapist', 'Physiotherapist', 'Optometrist',
  'Dietitian', 'Personal trainer', 'Yoga teacher', 'Athlete', 'Footballer', 'Basketball player', 'Cricketer',
  'Tennis player', 'Swimmer', 'Boxer', 'Coach', 'Referee', 'Engineer', 'Scientist', 'Data scientist',
  'Game developer', 'Astronaut', 'Astronomer', 'Biologist', 'Chemist', 'Physicist', 'Mathematician',
  'Marine biologist', 'Geologist', 'Archaeologist', 'Historian', 'Inventor', 'Robotics engineer', 'Lawyer',
  'Judge', 'Detective', 'Accountant', 'Banker', 'Economist', 'Entrepreneur', 'CEO', 'Manager', 'Marketer',
  'Salesperson', 'Consultant', 'Real estate agent', 'Professor', 'Principal', 'Tutor', 'Social worker',
  'Soldier', 'Security guard', 'Lifeguard', 'Park ranger', 'Zookeeper', 'Pilot', 'Flight attendant',
  'Sailor', 'Captain', 'Train driver', 'Taxi driver', 'Truck driver', 'Delivery driver', 'Tour guide',
  'Travel agent', 'Pastry chef', 'Butcher', 'Waiter', 'Bartender', 'Hotel manager', 'Receptionist',
  'Cashier', 'Hairdresser', 'Barber', 'Makeup artist', 'Nail artist', 'Event planner', 'Interior designer',
  'Jeweller', 'Electrician', 'Plumber', 'Builder', 'Welder', 'Locksmith', 'Blacksmith', 'Cleaner', 'Nanny',
  'Dog walker', 'Landscaper',
] as const;
export type Job = (typeof JOBS)[number];

/** Pets shown in the yard. dog/cat/bunny are free; fox/owl/golden are bought first. */
export type Pet = 'dog' | 'cat' | 'bunny' | 'fox' | 'owl' | 'golden';

/** Paid status perks. Cosmetic only — never power. */
export type Perk = 'star' | 'goldRoof' | 'monument' | 'street';

export interface Resident {
  /** Stable id, lowercase handle without "@". */
  id: string;
  /** Instagram handle without "@", as the person writes it. */
  handle: string;
  /** Resident number in order of moving in, starting at 1. */
  number: number;
  /** City day they moved in (Day 1 = founding day). */
  joinedDay: number;
  job: Job;
  /** Plot.id of their home. */
  plotId: number;
  /** 0..11 — picks roof colour, wall colour and roof shape deterministically. */
  houseStyle: number;
  perks: Perk[];
  /** 0..3 — the house gains a floor as the resident comments more (see LEVEL_AT). */
  level?: number;
  /** true once we know they follow @kinsburgtown (only knowable from DMs). Badge only, never required. */
  follower?: boolean;
  /** Pet in the yard, if any (chosen by commenting PET DOG etc.). */
  pet?: Pet;
  /** Town coins earned by responding to calls and working shifts. Pretend money, never sold. */
  coins?: number;
  /** A limited-edition home instead of the ordinary house (first 100 of each), and its number. */
  home?: HomeKind;
  homeNo?: number;
}

/** Limited-edition homes: villa (comment "villa") and skyscraper (comment "skyscraper"). */
export type HomeKind = 'villa' | 'skyscraper';

export interface Street {
  id: number;
  /** e.g. "Larkspur Lane" */
  name: string;
}

export type PlotKind = 'house' | 'shop' | 'civic';

/** A building lot. Coordinates are tile units, (0,0) top-left of the map grid. */
export interface Plot {
  id: number;
  x: number;
  y: number;
  /** footprint in tiles, 1 for houses */
  w: number;
  h: number;
  kind: PlotKind;
  streetId: number;
  houseNumber: number;
  /** Resident.id living here, if any. */
  residentId?: string;
  /** Civic lots only: the city service housed here, and its name (e.g. "Kinsburg General Hospital"). */
  service?: ServiceKind;
  name?: string;
}

/** A city service on a civic lot. */
export type ServiceKind = 'hospital' | 'school' | 'vet' | 'library';

export type LandmarkKind =
  | 'townhall' | 'fountain' | 'monument' | 'lighthouse' | 'windmill' | 'market' | 'police' | 'firestation'
  // Christmas 2026 gifts: the airport, the stadium, Fort Kinsburg, churches
  | 'terminal' | 'controltower' | 'hangar' | 'runway' | 'stadium' | 'base' | 'church'
  // more gifts: cricket ground, shopping malls, bus station, F1 circuit
  | 'cricket' | 'mall' | 'busstation' | 'racetrack'
  // and the ice rink in the stadium park
  | 'icerink';

/** The elevated railway: a loop of corner points (tile coords, on arterial roads) and its stations. */
export interface Railway {
  loop: [number, number][];
  stations: { id: string; name: string; x: number; y: number }[];
}

export interface Landmark {
  id: string;
  name: string;
  kind: LandmarkKind;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CityData {
  name: string;
  /** Instagram handle of the city account, without "@". */
  account: string;
  /** ISO date of Day 1. */
  foundedISO: string;
  /** Map size in tiles. */
  width: number;
  height: number;
  /** width*height chars, see TILE. */
  tiles: string;
  streets: Street[];
  plots: Plot[];
  landmarks: Landmark[];
  /** the elevated railway (missing in data built before it existed) */
  rail?: Railway;
  residents: Resident[];
  /** true while the city is filled with generated demo residents. */
  demo: boolean;
}
