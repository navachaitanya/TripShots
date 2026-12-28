export type Folder = { id: string; name: string };

export type Item = {
  id: string;
  name: string;
  kind: "photo" | "video";
  mimeType: string;
  size: number;
  uploadedAt: string;
  /** null when the file was put in the folder directly in Google Drive */
  uploader: string | null;
};

export type ItemPage = { items: Item[]; nextPageToken: string | null };
