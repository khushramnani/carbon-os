import { OriginMark } from "../components/OriginMark";
import { StatusChip } from "../components/StatusChip";
import { TimeSeriesChart } from "../components/TimeSeriesChart";

const SAMPLE = [["2025-01-01", 5], ["2025-02-01", 14], ["2025-03-01", 6], ["2025-04-01", 7], ["2025-05-01", 5]].map(([period, value], i) => ({ id: `s${i}`, rowNumber: i + 1, period: period as string, value: value as number, flagged: i === 1 }));

export default function Page() {
  return (
    <>
      <h1>Dashboard</h1>
      <p className="source">“The project proponent shall monitor emissions at each plugged well.” <small>Example passage, p. 12</small></p>
      <p><OriginMark origin="ai" version="model-id" /> <OriginMark origin="rule" /> <OriginMark origin="statistic" /> <OriginMark origin="person" /></p>
      <p><StatusChip status="pending_review" /> <StatusChip status="accepted" /> <StatusChip status="unverified" /> <StatusChip status="failed" /></p>
      <TimeSeriesChart title="Sample data, not a project" unit="t" points={SAMPLE} />
    </>
  );
}
