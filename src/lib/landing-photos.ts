import type { StaticImageData } from "next/image";
import road from "@/landing/road.webp";
import roadSmall from "@/landing/road-small.webp";
import falls from "@/landing/falls.webp";
import fallsSmall from "@/landing/falls-small.webp";
import riverSmall from "@/landing/river-small.webp";
import jalataranginiSmall from "@/landing/jalatarangini-small.webp";
import forestSmall from "@/landing/forest-small.webp";
import lambasingi from "@/landing/lambasingi.webp";
import lambasingiSmall from "@/landing/lambasingi-small.webp";
import pines from "@/landing/pines.webp";
import pinesSmall from "@/landing/pines-small.webp";
import munnar from "@/landing/munnar.webp";
import munnarSmall from "@/landing/munnar-small.webp";
import topstation from "@/landing/topstation.webp";
import topstationSmall from "@/landing/topstation-small.webp";
import pangong from "@/landing/pangong.webp";
import pangongSmall from "@/landing/pangong-small.webp";
import dal from "@/landing/dal.webp";
import dalSmall from "@/landing/dal-small.webp";
import kodaikanal from "@/landing/kodaikanal.webp";
import donkarayiSmall from "@/landing/donkarayi-small.webp";
import canalSmall from "@/landing/canal-small.webp";
import powerhouseSmall from "@/landing/powerhouse-small.webp";
import mothugudemSmall from "@/landing/mothugudem-small.webp";
import kodaikanalSmall from "@/landing/kodaikanal-small.webp";

/** Photos from Wikimedia Commons, resized. Their licences require the names and links in `CREDITS` to stay on the page. */
export type Photo = { small: StaticImageData; large?: StaticImageData; alt: string };

export const PHOTOS = {
  road: { small: roadSmall, large: road, alt: "A road through the forest at Maredumilli" },
  falls: { small: fallsSmall, large: falls, alt: "A waterfall between rocks at Maredumilli" },
  river: { small: riverSmall, alt: "A clear river over stones at Maredumilli" },
  jalatarangini: { small: jalataranginiSmall, alt: "The Jala Tarangini waterfall in the forest" },
  forest: { small: forestSmall, alt: "Tall trees and climbers in the Maredumilli forest" },
  lambasingi: { small: lambasingiSmall, large: lambasingi, alt: "Clouds filling the valley below the hills of Lambasingi" },
  pines: { small: pinesSmall, large: pines, alt: "Tall straight trees in the mist at Lambasingi" },
  munnar: { small: munnarSmall, large: munnar, alt: "Tea gardens on the hills of Munnar" },
  topstation: { small: topstationSmall, large: topstation, alt: "Tea gardens and mountains at Top Station near Munnar" },
  pangong: { small: pangongSmall, large: pangong, alt: "Clear blue water of Pangong Lake below bare mountains" },
  dal: { small: dalSmall, large: dal, alt: "Char Chinar island on Dal Lake" },
  kodaikanal: { small: kodaikanalSmall, large: kodaikanal, alt: "A wooden boat on Kodaikanal Lake" },
  donkarayi: { small: donkarayiSmall, alt: "Water rushing down the wall of Donkarayi Dam" },
  canal: { small: canalSmall, alt: "Green water in the power canal at Donkarayi" },
  powerhouse: { small: powerhouseSmall, alt: "The power house at Mothugudem below a forested hill" },
  mothugudem: { small: mothugudemSmall, alt: "The road to Mothugudem under tall trees" },
} satisfies Record<string, Photo>;

export const CREDITS: { title: string; by: string; licence: string; licenceUrl: string; page: string }[] = [
  {"title": "Maredumilli", "by": "Mohanrangaphotography", "licence": "CC BY-SA 4.0", "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0", "page": "https://commons.wikimedia.org/wiki/File:Maredumilli.jpg"},
  {"title": "MAREDUMILLI - waterfalls", "by": "S. Sri Harsha", "licence": "CC BY-SA 4.0", "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0", "page": "https://commons.wikimedia.org/wiki/File:MAREDUMILLI_-_waterfalls.jpg"},
  {"title": "MAREDUMILLI - river from the falls", "by": "S. Sri Harsha", "licence": "CC BY-SA 4.0", "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0", "page": "https://commons.wikimedia.org/wiki/File:MAREDUMILLI_-_river_from_the_falls.jpg"},
  {"title": "Jala Tarangini water falls at Maredumilli", "by": "Mahesh Pitani", "licence": "CC BY-SA 4.0", "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0", "page": "https://commons.wikimedia.org/wiki/File:Jala_Tarangini_water_falls_at_Maredumilli.jpg"},
  {"title": "MAREDUMILLI - forest area", "by": "S. Sri Harsha", "licence": "CC BY-SA 4.0", "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0", "page": "https://commons.wikimedia.org/wiki/File:MAREDUMILLI_-_forest_area.jpg"},
  {"title": "Lambasinghi on a cloudy day", "by": "eclicks_by_bunny", "licence": "CC BY-SA 4.0", "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0", "page": "https://commons.wikimedia.org/wiki/File:Lambasinghi_on_a_cloudy_day.jpg"},
  {"title": "The Beautiful Lambasingi, Visakhapatnam, Andhra Pradesh", "by": "Bdmshiva", "licence": "CC BY-SA 4.0", "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0", "page": "https://commons.wikimedia.org/wiki/File:The_Beautiful_Lambasingi,_Visakhapatnam,_Andhra_Pradesh.jpg"},
  {"title": "Munnar tea garden Nov-2026 2", "by": "Joydeep Chakraborty", "licence": "CC BY-SA 4.0", "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0", "page": "https://commons.wikimedia.org/wiki/File:Munnar_tea_garden_Nov-2026_2.jpg"},
  {"title": "Kerala - tea plantations", "by": "Karin Šubrtová", "licence": "CC BY-SA 4.0", "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0", "page": "https://commons.wikimedia.org/wiki/File:Kerala_-_tea_plantations.jpg"},
  {"title": "Clairvoyant (4109608716)", "by": "Alosh Bennett", "licence": "CC BY 2.0", "licenceUrl": "https://creativecommons.org/licenses/by/2.0", "page": "https://commons.wikimedia.org/wiki/File:Clairvoyant_(4109608716).jpg"},
  {"title": "Char Chinar (viewed from Lake)", "by": "Prateek", "licence": "CC BY-SA 4.0", "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0", "page": "https://commons.wikimedia.org/wiki/File:Char_Chinar_(viewed_from_Lake).jpg"},
  {"title": "Boat in Kodaikanal lake", "by": "Thamizhpparithi Maari", "licence": "CC BY-SA 4.0", "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0", "page": "https://commons.wikimedia.org/wiki/File:Boat_in_Kodaikanal_lake.jpg"},
  {"title": "Donkarayi", "by": "Kdhanraj2610", "licence": "CC0", "licenceUrl": "https://creativecommons.org/publicdomain/zero/1.0/deed.en", "page": "https://commons.wikimedia.org/wiki/File:Donkarayi.jpg"},
  {"title": "Donkarayi Power Canal House", "by": "Kdhanraj2610", "licence": "CC0", "licenceUrl": "https://creativecommons.org/publicdomain/zero/1.0/deed.en", "page": "https://commons.wikimedia.org/wiki/File:Donkarayi_Power_Canal_House.jpg"},
  {"title": "Mothugudem Power Plant.. (By Krishna Prasad) - panoramio", "by": "Krishna Prasad", "licence": "CC BY 3.0", "licenceUrl": "https://creativecommons.org/licenses/by/3.0", "page": "https://commons.wikimedia.org/wiki/File:Mothugudem_Power_Plant.._(By_Krishna_Prasad)_-_panoramio.jpg"},
  {"title": "Mothugudem road near Chintoor", "by": "cbandi", "licence": "CC BY 2.0", "licenceUrl": "https://creativecommons.org/licenses/by/2.0", "page": "https://commons.wikimedia.org/wiki/File:Mothugudem_road_near_Chintoor.jpg"},
];
