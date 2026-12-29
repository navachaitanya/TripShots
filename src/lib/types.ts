/** `noDownload` is set when only admins can download from it. */
export type Folder = { id: string; name: string; noDownload?: boolean };

/** A trip folder with one folder inside it per person. */
export type Trip = Folder & { people: Folder[] };

export type Item = {
  id: string;
  name: string;
  kind: "photo" | "video";
  mimeType: string;
  size: number;
  uploadedAt: string;
  /** The person whose folder holds the file. null when it was put straight in the trip folder in Google Drive */
  uploader: string | null;
  /** The folder that holds the file: of a person, or of the trip itself */
  folderId: string | null;
  /** The date that the gallery is ordered by, as local time without a zone */
  date?: string;
  /** Views and reactions. Missing on files that were just uploaded */
  social?: Social;
  /** Lets a TV load this file for some hours without signing in. */
  ticket: string;
};

export const REACTIONS = ["like", "heart", "celebrate", "smile", "laugh", "wow"] as const;
export type Reaction = (typeof REACTIONS)[number];
/** `mine` is the reaction this browser gave. */
export type Social = { views: number; reactions: Partial<Record<Reaction, number>>; mine: Reaction | null };

/** Who opened a file and who reacted. `others` are visitors whose details are already deleted. */
export type SocialPeople = { people: { name: string | null; device: string; reaction: Reaction | null; own: boolean }[]; others: number };

export type PlayableState = { state: "waiting" | "working" | "ready" | "failed"; percent: number };

export type VisitorsView = {
  online: number;
  viewing: number;
  uploading: number;
  /** Files still to be uploaded by everyone together */
  left: number;
  visitors: {
    key: string;
    name: string | null;
    device: string;
    firstSeenAt: string;
    lastSeenAt: string;
    own: boolean;
    doing: "viewing" | "uploading" | "online" | null;
    left: number;
    viewed: number;
    reacted: number;
    uploaded: number;
    downloaded: number;
    /** Names on the shared links this browser opened */
    links: string[];
  }[];
  links: SharedLink[];
};

export type LiveEvent = {
  at: string;
  name: string | null;
  device: string;
  what: "visited" | "viewed" | "reacted" | "uploaded" | "downloaded" | "folder";
  /** How many times in a row */
  n: number;
  /** The file or folder it was about last */
  detail: string | null;
  reaction: Reaction | null;
};

type Who = { name: string | null; device: string };
export type LiveView = {
  online: number;
  /** Who an update of the site would interrupt. `secondsLeft` is null when it cannot be estimated yet. */
  workload: { uploading: number; downloading: number; playing: number; secondsLeft: number | null };
  /** Bytes per second through the server */
  up: number;
  down: number;
  uploads: (Who & { total: number; left: number; failed: number; bytesLeft: number; rate: number; files: { name: string; size: number; received: number; stalled: boolean }[] })[];
  watching: (Who & { file: string; kind: Item["kind"]; playing: boolean })[];
  downloads: (Who & { file: string; files: number; size: number; sent: number })[];
  copies: { name: string; state: PlayableState["state"]; percent: number }[];
  events: LiveEvent[];
  /** Size of the database, or null when it does not answer */
  database: number | null;
  disk: { free: number; total: number } | null;
  /** `limit` is null when the account has no limit */
  drive: { used: number; limit: number | null } | null;
};

/** A link made for one person or group, with everything done by the browsers that opened it. */
export type SharedLink = {
  id: string;
  name: string;
  /** null when the maker has no name */
  by: string | null;
  own: boolean;
  at: string;
  browsers: number;
  lastSeenAt: string | null;
  viewed: number;
  reacted: number;
  uploaded: number;
  downloaded: number;
  folders: string[];
};

export type Role = "viewer" | "uploader" | "admin";
export type PasscodeRole = "viewer" | "uploader";
export type NewAccountRole = "pending" | "viewer" | "uploader";
export type MemberRole = Role | "pending" | "blocked";
/** Every folder, only the chosen ones, or none */
export type FolderAccess = "all" | "some" | "none";
export type Member = {
  email: string;
  name: string;
  role: MemberRole;
  lastSignIn: string | null;
  /** Name of the folders this person uploads to, once an admin has linked it */
  folder?: string | null;
  /** Left out means all */
  access?: FolderAccess;
  /** Ids of whole trips and of single folders, for "some" */
  folders?: string[];
};

/** What the page needs to know about the visitor. */
export type Session = {
  /** null when the visitor has to sign in first */
  role: Role | null;
  name: string | null;
  email: string | null;
  /** Name of the folder an admin linked to this Google account */
  folder: string | null;
  /** An admin chose which folders this person can see */
  limited: boolean;
  /** Signed in with Google, but not allowed in by an admin yet */
  waiting: boolean;
  open: boolean;
  /** Signed in with the username and password from the server */
  superadmin: boolean;
  signedIn: boolean;
  passcode: boolean;
  google: boolean;
  captchaKey: string | null;
};

export type AdminView = {
  uploads: boolean;
  passcode: { enabled: boolean; isSet: boolean; role: PasscodeRole };
  captcha: { enabled: boolean; ready: boolean; siteKey: string | null };
  google: { enabled: boolean; ready: boolean; keys: boolean; newAccounts: NewAccountRole; redirectUri: string | null };
  members: Member[];
  /** People with their own passcode */
  people: { id: string; name: string; role: PasscodeRole; createdAt: string; lastSignIn: string | null }[];
};

export type Count = { photos: number; videos: number };
/** By folder id. Empty folders are left out. */
export type Counts = Record<string, Count>;

/** ZIP files that are ready to be downloaded */
/** `skipped` files are in folders that are closed for downloads. */
export type DownloadPlan = { id: string; skipped: number; parts: { files: number; bytes: number }[] };

type Amounts = { photos: number; videos: number; photoBytes: number; videoBytes: number };

/** `name` is null for files that are not in a person's folder. */
export type PersonStats = Amounts & { name: string | null; trips: string[]; lastUpload: string | null; lastSignIn: string | null; places: (Amounts & { tripId: string; trip: string; folderId: string | null })[] };
export type AdminStats = { at: string; trips: number; total: Amounts; people: PersonStats[]; byTrip: (Amounts & { id: string; name: string })[] };

/** What a browser did, latest first, at most `limit` of each. Times are missing on what older versions counted. */
export type VisitorActivity = {
  limit: number;
  viewed: { id: string; name: string | null; at: string | null }[];
  reacted: { id: string; name: string | null; at: string | null; reaction: Reaction }[];
  uploaded: { id: string; name: string; at: string; folder: string; size: number }[];
  downloaded: { name: string; files: number; size: number; at: string }[];
  visits: string[];
};

export type SignedIn = {
  id: string;
  kind: "guest" | "google" | "owner";
  email: string | null;
  name: string | null;
  folder: string | null;
  device: string;
  signedInAt: string;
  lastSeenAt: string;
  /** This is the device that asks */
  own: boolean;
};

export type ItemPage = { items: Item[]; nextPageToken: string | null };
