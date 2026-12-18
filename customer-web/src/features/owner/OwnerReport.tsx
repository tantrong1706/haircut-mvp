import { useEffect, useId, useState } from "react";
import { BarChart3, ChevronDown } from "lucide-react";
import { getOwnerOverview, type OwnerOverview, type PointRequest } from "../../services/operations";
import { OverviewPanel } from "./OverviewPanel";
import type { OwnerTab } from "./useOwnerNavigation";

type Props = {
  salonId: string;
  branchId: string | null;
  requests: PointRequest[];
  onOpenTab: (tab: OwnerTab) => void;
};

export function OwnerReport(props: Props) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className="owner-report">
      <button
        className="secondary-button"
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
      >
        <BarChart3 size={18} aria-hidden="true" />
        Báo cáo salon
        <ChevronDown size={18} aria-hidden="true" />
      </button>
      <div id={panelId} hidden={!open}>
        {open ? (
          <ReportData
            {...props}
            key={JSON.stringify([props.salonId, props.branchId])}
            onOpenTab={(tab) => {
              setOpen(false);
              props.onOpenTab(tab);
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

function ReportData({ salonId, branchId, requests, onOpenTab }: Props) {
  const [overview, setOverview] = useState<OwnerOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    let inFlight = false;
    const refresh = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const data = await getOwnerOverview(salonId, branchId);
        if (active) {
          setOverview(data);
          setError("");
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Không tải được tổng quan");
      } finally {
        inFlight = false;
        if (active) setLoading(false);
      }
    };
    void refresh();
    const refreshVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = window.setInterval(refreshVisible, 60_000);
    window.addEventListener("focus", refreshVisible);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshVisible);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [salonId, branchId, requests, revision]);

  return (
    <>
      {error ? (
        <p role="alert" className="alert error">
          {error}
        </p>
      ) : null}
      <OverviewPanel
        overview={overview}
        loading={loading}
        onRefresh={() => {
          setLoading(true);
          setRevision((count) => count + 1);
        }}
        onOpenTab={onOpenTab}
      />
    </>
  );
}
