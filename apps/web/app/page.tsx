import { OriginMark } from "../components/OriginMark";
import { StatusChip } from "../components/StatusChip";

export default function Page() {
  return (
    <>
      <h1>Dashboard</h1>
      <p className="source">“The project proponent shall monitor emissions at each plugged well.” <small>Example passage, p. 12</small></p>
      <p><OriginMark origin="ai" version="model-id" /> <OriginMark origin="rule" /> <OriginMark origin="statistic" /> <OriginMark origin="person" /></p>
      <p><StatusChip status="pending_review" /> <StatusChip status="accepted" /> <StatusChip status="unverified" /> <StatusChip status="failed" /></p>
    </>
  );
}
