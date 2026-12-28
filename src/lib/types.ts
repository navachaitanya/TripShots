export type Folder = { id: string; name: string };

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
  /** Lets a TV load this file for some hours without signing in. */
  ticket: string;
};

export type Role = "viewer" | "uploader" | "admin";
export type PasscodeRole = "viewer" | "uploader";
export type NewAccountRole = "pending" | "viewer" | "uploader";
export type MemberRole = Role | "pending" | "blocked";

/** What the page needs to know about the visitor. */
export type Session = {
  /** null when the visitor has to sign in first */
  role: Role | null;
  name: string | null;
  email: string | null;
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
  captcha: { enabled: boolean; ready: boolean };
  google: { enabled: boolean; ready: boolean; newAccounts: NewAccountRole; redirectUri: string | null };
  members: { email: string; name: string; role: MemberRole; lastSignIn: string | null }[];
};

/** ZIP files that are ready to be downloaded */
export type DownloadPlan = { id: string; parts: { files: number; bytes: number }[] };

type Amounts = { photos: number; videos: number; photoBytes: number; videoBytes: number };

/** `name` is null for files that are not in a person's folder. */
export type PersonStats = Amounts & { name: string | null; trips: string[]; lastUpload: string | null; lastSignIn: string | null };
export type AdminStats = { at: string; trips: number; total: Amounts; people: PersonStats[] };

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
