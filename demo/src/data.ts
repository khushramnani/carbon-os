// Entirely synthetic. The methodology below is invented for this demo and is NOT based on any real standard's text.
export const METHODOLOGY = { name: "Synthetic Well Remediation Methodology (fictional demo)", versionLabel: "demo-1.0", publisher: "CarbonOS demo" };

export const METHODOLOGY_PAGES = [
  { page: 1, text: "Section 2 Eligibility. 2.1 The project proponent shall demonstrate legal ownership or lease of each remediation site. 2.2 Each well must have been inactive for at least five years before the project start date." },
  { page: 2, text: "Section 3 Remediation. 3.1 The proponent shall plug each well in accordance with the regulator's plugging standard. 3.2 A plugging certificate issued by the regulator shall be retained for each plugged well. 3.3 Where a well is located within 100 metres of a water body, the proponent shall conduct an additional casing integrity test." },
  { page: 3, text: "Section 4 Monitoring. 4.1 The proponent shall measure methane flux at each plugged well at least once per month. 4.2 Monitoring records shall be retained for ten years after the end of the crediting period. 4.3 Any reading above 10 kg per month at a well shall be reported to the registry within thirty days." },
  { page: 4, text: "Section 5 Reporting. 5.1 The proponent shall submit a monitoring report to the verifier before each verification event. 5.2 Dates of plugging stated in the plugging certificate and in the monitoring report shall be consistent." },
];

const req = (code: string, title: string, category: string, obligation: "mandatory" | "conditional" | "optional", sourcePage: number, sourceText: string, extra: object = {}) =>
  ({ code, title, category, obligation, condition: null, expectedEvidence: null, monitoringFrequency: null, rule: null, sourcePage, sourceText, ...extra });

export const REQUIREMENTS = [
  req("2.1", "Site ownership or lease", "eligibility", "mandatory", 1, "The project proponent shall demonstrate legal ownership or lease of each remediation site.", { expectedEvidence: "Lease agreement or title" }),
  req("2.2", "Well inactivity", "eligibility", "mandatory", 1, "Each well must have been inactive for at least five years before the project start date."),
  req("3.1", "Plugging standard", "remediation", "mandatory", 2, "The proponent shall plug each well in accordance with the regulator's plugging standard."),
  req("3.2", "Plugging certificate", "remediation", "mandatory", 2, "A plugging certificate issued by the regulator shall be retained for each plugged well.", { expectedEvidence: "Regulator plugging certificate" }),
  req("3.3", "Casing integrity test", "remediation", "conditional", 2, "Where a well is located within 100 metres of a water body, the proponent shall conduct an additional casing integrity test.", { condition: "Well within 100 m of a water body" }),
  req("4.1", "Monthly methane flux", "monitoring", "mandatory", 3, "The proponent shall measure methane flux at each plugged well at least once per month.", { monitoringFrequency: "monthly" }),
  req("4.2", "Record retention", "monitoring", "mandatory", 3, "Monitoring records shall be retained for ten years after the end of the crediting period."),
  req("4.3", "High reading report", "monitoring", "conditional", 3, "Any reading above 10 kg per month at a well shall be reported to the registry within thirty days.", { rule: "> 10 kg per month" }),
  req("5.1", "Monitoring report", "reporting", "mandatory", 4, "The proponent shall submit a monitoring report to the verifier before each verification event."),
  req("5.2", "Consistent dates", "reporting", "mandatory", 4, "Dates of plugging stated in the plugging certificate and in the monitoring report shall be consistent."),
];

export const EVIDENCE = {
  lease: { title: "Lease agreement", category: "legal", pages: [{ page: 1, text: "Lease agreement. The proponent holds a lease over the remediation site for the full crediting period." }] },
  certV1: { title: "Well plugging certificate", category: "permits", pages: [{ page: 1, text: "Certificate of plugging. The regulator certifies that well GW-01 was plugged on 12 March 2025." }] },
  certV2: { title: "Well plugging certificate", category: "permits", pages: [{ page: 1, text: "Certificate of plugging, reissued with a corrected well identifier. The regulator certifies that well GW-01 was plugged on 12 March 2025 in accordance with the plugging standard." }] },
  plan: { title: "Monitoring plan", category: "monitoring", pages: [{ page: 1, text: "Monitoring plan. Methane flux will be measured monthly at each plugged well. Records are retained for ten years after the end of the crediting period." }] },
  report: { title: "Monitoring report Q1", category: "reporting", pages: [{ page: 1, text: "Monitoring report. Plugging of well GW-01 was completed on 21 March 2025. Methane flux was measured monthly at each plugged well during the quarter." }] },
};

export const MONITORING_CSV = `month,methane_kg
2025-01,4.2
2025-02,5.1
2025-03,4.8
2025-05,5.5
2025-06,6.0
2025-07,5.2
2025-07,5.4
2025-08,6.1
2025-09,
2025-10,14.8
2025-11,5.0
2025-12,4.9
`;
