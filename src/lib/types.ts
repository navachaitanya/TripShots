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
};

export type ItemPage = { items: Item[]; nextPageToken: string | null };
