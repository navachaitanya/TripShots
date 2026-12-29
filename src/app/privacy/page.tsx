import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Logo } from "@/components/brand";
import { isOpen } from "@/lib/access";
import { readSettings } from "@/lib/settings";

export const metadata: Metadata = {
  title: "Privacy policy: TripShots",
  description: "What TripShots stores, where it is kept and who can see it.",
};

const OPEN = "This site currently has no sign-in. Anyone who has its address can view and download everything in it, and see the names of the people who uploaded. Upload only what you are happy to share that way.";
const PROTECTED = "Only people who have the passcode or a Google account approved by the owner can open the trips. They can view and download everything in them, and see the names of the people who uploaded.";

const sections = (open: boolean): { title: string; text: string[] }[] => [
  {
    title: "What is stored",
    text: [
      "When you upload, TripShots stores your photos and videos unchanged, the name of the folder you choose or create, and the upload time. Files can contain details added by your camera, such as the date, the device and the location.",
      "While you upload, your browser keeps a copy of the chosen files on your own device, so an interrupted upload can continue. Each copy is removed once its file is uploaded.",
      "Your browser remembers which folder is yours, so you do not have to choose it again. The web server may keep technical logs, such as IP addresses and requested pages, to keep the site running and secure.",
    ],
  },
  {
    title: "Where it is kept and who can see it",
    text: [
      "Files are kept in the Google Drive of the person who runs this site. That person can see, download and delete them.",
      "If a browser cannot play a video, the server makes a copy it can play and keeps it for the next viewer. Copies that are not watched are replaced over time.",
      open ? OPEN : PROTECTED,
    ],
  },
  {
    title: "Signing in",
    text: [
      "A passcode can be shared by the group or belong to you. The owner gives a personal passcode your name. If a passcode is used, your browser keeps a cookie so you do not have to enter it again. If you sign in with Google, TripShots receives your name and email address and keeps them, with the time you last signed in, so the owner can decide who gets in. It gets no access to your Google Drive, photos or other data.",
      "When you sign in, TripShots also keeps when you signed in, when you were last active, the kind of device and browser, and the folder you upload to. The owner can see this and sign a device out. It is deleted after 180 days without activity.",
      "A security check by Cloudflare Turnstile may run when you sign in. Cloudflare then receives technical details about your browser to tell people from automated programs.",
    ],
  },
  {
    title: "Views and reactions",
    text: [
      "A cookie with a random number lets TripShots count each browser once. It keeps which photos and videos that browser opened, your reactions, the kind of device, the folder you upload to, how much you uploaded and downloaded, and when you visited.",
      "Everyone who can open the trips can see who viewed a photo or video and who reacted. They see your name if it is known, and the kind of device. The name comes from your login, your upload folder or a link that was made for you.",
      "A link can be made for a named person. The owner then sees when it was opened, and how many files were viewed, downloaded and uploaded and which folders were created in the browsers that opened it. Only the owner sees who is visiting, and which files are being uploaded, downloaded or watched at that moment. The owner also sees a list of recent actions, such as opening the site, viewing, reacting, uploading and downloading.",
      "What is known about a visitor is kept in a database on the server of this site, and deleted 180 days after the last visit. The numbers under the photos stay.",
    ],
  },
  {
    title: "Use of Google Drive",
    text: [
      "Only the owner of this site connects a Google Drive. TripShots uses the owner's Drive access only to list the trip folders, save uploads and show the photos and videos in those folders.",
      "TripShots' use of information received from Google APIs follows the Google API Services User Data Policy, including the Limited Use requirements.",
    ],
  },
  {
    title: "What is not done",
    text: [
      "TripShots is a personal, non-commercial site. It has no advertising or analytics, and nothing you upload is sold or used for marketing.",
      "In some browsers, opening a photo loads Google's Cast library so it can be shown on a TV. Google then receives a normal web request from your browser.",
    ],
  },
  {
    title: "Removing something",
    text: ["Uploads cannot be deleted on the site. To have a photo, a video or your name removed, ask the person who sent you the link."],
  },
];

export default async function PrivacyPage() {
  await connection();
  const open = isOpen(await readSettings());
  return (
    <main className="mx-auto max-w-2xl px-5 pb-20 pt-6 md:pt-10">
      <Link href="/" className="inline-block rounded-sm" aria-label="TripShots home"><Logo /></Link>
      <h1 className="mt-10 text-3xl font-bold tracking-tight md:text-4xl">Privacy policy</h1>
      <p className="mt-2 text-muted">Last updated 28 December 2026</p>
      {sections(open).map(({ title, text }) => (
        <section key={title} className="mt-8">
          <h2 className="text-xl font-bold tracking-tight">{title}</h2>
          {text.map((paragraph) => <p key={paragraph} className="mt-2 leading-relaxed">{paragraph}</p>)}
        </section>
      ))}
      <Link href="/?view=gallery" className="btn mt-10 bg-forest text-white hover:bg-forest-deep">Back to the trips</Link>
    </main>
  );
}
