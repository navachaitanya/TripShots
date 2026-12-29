import { Landing } from "@/components/landing";
import { TripShots } from "@/components/trip-shots";

/** The plain address shows the landing page. Shared links and everything else with a query open the photos. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, unknown>> }) {
  return Object.keys(await searchParams).length ? <TripShots /> : <Landing />;
}
