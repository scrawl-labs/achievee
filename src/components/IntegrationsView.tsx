"use client";
import { useApi } from "./useApi";
import GoogleConnectCard from "./GoogleConnectCard";
import { googleStatusOf, type GoogleReturn } from "@/lib/googleStatus";

/** Google Calendar / Tasks: connected through Google's consent screen (read-only, optional). */
export default function IntegrationsView({ googleReturn = null }: { googleReturn?: GoogleReturn | null }) {
  const { data } = useApi<unknown>("/api/integrations");
  return (
    <div className="integrations">
      <div className="intgrid">
        <GoogleConnectCard status={googleStatusOf(data)} notice={googleReturn} />
      </div>
    </div>
  );
}
