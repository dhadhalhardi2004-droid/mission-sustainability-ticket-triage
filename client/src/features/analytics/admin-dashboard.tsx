"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { adminService } from "@/services/admin-service";
import { useAuth } from "@/features/auth/auth-context";
import { useToast } from "@/components/layout/toast-provider";
import type { AgentListResponse, AnalyticsPeriod, AnalyticsResponse, User } from "@/types/api";
import { PageTitle } from "@/components/ui/page-title";
import { Button } from "@/components/ui/button";
import { EmptyState, InlineAlert, LoadingBlock } from "@/components/ui/feedback";
import { formatPercentage } from "@/lib/validation";

const periods: Array<{ value: AnalyticsPeriod; label: string }> = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "all", label: "All time" },
];

function MetricDefinition({ label, definition }: { label: string; definition?: string }) {
  return <details className="metric-definition"><summary aria-label={`Definition: ${label}`}>ⓘ</summary><div><strong>{label}</strong><p>{definition ?? "Calculated from recorded database events for the selected period."}</p></div></details>;
}

export function MetricCard({ title, value, detail, definition }: { title: string; value: string | number; detail?: string; definition?: string }) {
  return <div className="metric-card"><div className="metric-card-top"><span>{title}</span>{definition && <MetricDefinition label={title} definition={definition} />}</div><strong className="metric-value">{value}</strong>{detail && <small>{detail}</small>}</div>;
}

export function DistributionChart({ title, values, definition, definitions }: { title: string; values: Record<string, number>; definition?: string; definitions?: Record<string, string> }) {
  const entries = Object.entries(values);
  const max = Math.max(1, ...entries.map(([, count]) => count));
  return <section className="panel chart-panel"><div className="panel-heading"><div><h2>{title}</h2><p>Current labels for tickets in the selected period.</p></div>{definition && <MetricDefinition label={title} definition={definition} />}</div>
    {entries.every(([, count]) => count === 0) ? <EmptyState title="No records in this period" description="This chart will populate as tickets arrive." /> : <div className="distribution-list">{entries.map(([label, count]) => <div className="distribution-row" key={label}><div className="distribution-label"><span>{label === "unclassified" ? "Unclassified" : label.replaceAll("_", " ")}</span><strong>{count.toLocaleString()}</strong></div><div className="distribution-track"><span style={{ width: `${Math.max(count ? 2 : 0, count / max * 100)}%` }} /></div>{definitions?.[label] && <span className="sr-only">{definitions[label]}</span>}</div>)}</div>}
  </section>;
}

export function TrendChart({ points, definition }: { points: AnalyticsResponse["tickets"]["createdOverTime"]; definition?: string }) {
  const width = 720;
  const height = 190;
  const padding = 16;
  const max = Math.max(1, ...points.map((point) => point.count));
  const coordinates = points.map((point, index) => ({
    ...point,
    x: points.length <= 1 ? width / 2 : padding + index * (width - 2 * padding) / (points.length - 1),
    y: height - padding - (point.count / max) * (height - 2 * padding),
  }));
  const line = coordinates.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ");
  return <section className="panel chart-panel trend-panel"><div className="panel-heading"><div><h2>Ticket creation</h2><p>UTC calendar buckets for the selected period.</p></div>{definition && <MetricDefinition label="Ticket creation" definition={definition} />}<span className="chart-key"><i /> Tickets created</span></div>
    {points.length === 0 ? <EmptyState title="No tickets in this period" description="New submissions will appear in this trend." /> : <><div className="trend-chart"><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Tickets created over time line chart" preserveAspectRatio="none"><line x1="0" y1={height - padding} x2={width} y2={height - padding} className="chart-axis" /><path d={line} className="trend-line" />{coordinates.map((point) => <circle key={point.date} cx={point.x} cy={point.y} r="4" className="trend-point"><title>{new Date(point.date).toLocaleDateString()}: {point.count} tickets</title></circle>)}</svg></div><div className="trend-labels"><span>{new Date(points[0]!.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span><span>{new Date(points.at(-1)!.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span></div></>}
  </section>;
}

function AgentManagement({ csrfToken, notify }: { csrfToken: string | null; notify(message: string, tone?: "success" | "error" | "info"): void }) {
  const [page, setPage] = useState(1);
  const [agentData, setAgentData] = useState<AgentListResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadAgents = useCallback(async () => {
    setError(null);
    try { setAgentData(await adminService.agents(page, 5)); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Could not load agents."); }
    finally { setIsLoading(false); }
  }, [page]);
  useEffect(() => { void loadAgents(); }, [loadAgents]);

  async function createAgent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating || !csrfToken) return;
    const formElement = event.currentTarget;
    setCreating(true); setFormError(null);
    const form = new FormData(formElement);
    const input = { name: String(form.get("name") ?? "").trim(), email: String(form.get("email") ?? "").trim() };
    try {
      await adminService.createAgent(input, csrfToken);
      formElement.reset();
      setPage(1);
      await adminService.agents(1, 5).then(setAgentData);
      notify("Support agent created.");
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "Could not create this agent.";
      setFormError(message); notify(message, "error");
    } finally { setCreating(false); }
  }

  async function toggleAgent(agent: User) {
    if (!csrfToken || pendingId) return;
    const action = agent.isActive ? "deactivate" : "activate";
    if (agent.isActive && !window.confirm(`Deactivate ${agent.name}? They will no longer be able to sign in.`)) return;
    setPendingId(agent.id);
    try {
      await adminService.setAgentActive(agent.id, !agent.isActive, csrfToken);
      notify(`Agent ${action}d.`);
      await loadAgents();
    } catch (failure) { notify(failure instanceof Error ? failure.message : `Could not ${action} the agent.`, "error"); }
    finally { setPendingId(null); }
  }

  return <section className="panel agent-panel"><div className="panel-heading"><div><h2>Support agents</h2><p>Create accounts and manage workspace access.</p></div>{agentData && <span className="result-count">{agentData.pagination.total} total</span>}</div>
    <form className="agent-create-form" onSubmit={(event) => void createAgent(event)}>
      <label className="field"><span>Full name</span><input name="name" required maxLength={120} placeholder="Agent name" /></label>
      <label className="field"><span>Work email</span><input name="email" type="email" required maxLength={254} placeholder="agent@company.com" /></label>
      <p className="form-note agent-signin-note">Agents sign in with a verified email code or an approved Google account.</p>
      <Button type="submit" disabled={creating || !csrfToken}>{creating ? "Creating…" : "Add agent"}</Button>
    </form>
    {formError && <InlineAlert>{formError}</InlineAlert>}{error && <InlineAlert>{error}</InlineAlert>}
    {isLoading ? <LoadingBlock label="Loading agents" /> : !error && agentData?.agents.length === 0 ? <EmptyState title="No agents yet" description="Create the first support agent using the form above." /> : !error && agentData && <>
      <div className="agent-list">{agentData.agents.map((agent) => <div className="agent-row" key={agent.id}><span className="avatar">{agent.name.slice(0, 1).toUpperCase()}</span><span className="agent-name"><strong>{agent.name}</strong><small>{agent.email}</small></span><span className={`agent-state ${agent.isActive ? "agent-active" : "agent-inactive"}`}><i />{agent.isActive ? "Active" : "Inactive"}</span><Button variant="secondary" disabled={pendingId === agent.id} onClick={() => void toggleAgent(agent)}>{pendingId === agent.id ? "Saving…" : agent.isActive ? "Deactivate" : "Activate"}</Button></div>)}</div>
      <div className="pagination-bar agent-pagination"><p>Page {page} of {Math.max(1, agentData.pagination.totalPages)}</p><div className="pagination-actions"><Button variant="secondary" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>← Previous</Button><Button variant="secondary" disabled={page >= agentData.pagination.totalPages} onClick={() => setPage((value) => value + 1)}>Next →</Button></div></div>
    </>}
  </section>;
}

export function AdminDashboard() {
  const { csrfToken } = useAuth();
  const { notify } = useToast();
  const [period, setPeriod] = useState<AnalyticsPeriod>("30d");
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try { setAnalytics(await adminService.analytics(period)); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Could not load analytics."); }
    finally { setIsLoading(false); }
  }, [period]);
  useEffect(() => { void load(); }, [load]);

  return <>
      <PageTitle eyebrow="ADMINISTRATION" title="System analytics" description="A measured view of support activity and triage performance."
      action={<label className="period-control"><span>Period</span><select aria-label="Analytics period" value={period} onChange={(event) => { setAnalytics(null); setIsLoading(true); setPeriod(event.target.value as AnalyticsPeriod); }}>{periods.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>} />
    {error && <div className="dashboard-error"><InlineAlert>{error}</InlineAlert><Button variant="secondary" onClick={() => { setIsLoading(true); void load(); }}>Try again</Button></div>}
    {isLoading && !analytics ? <LoadingBlock label="Loading analytics" /> : analytics && <>
      {!analytics.aiConfiguration.configured && <div className="historical-note" role="status">AI provider triage is not configured ({analytics.aiConfiguration.provider}). New tickets continue through deterministic rule-based triage until a valid server-side provider key is configured.</div>}
      <section className="stats-grid admin-stats" aria-label="Ticket totals">
        <MetricCard title="Total tickets" value={analytics.tickets.total.toLocaleString()} detail={`${periods.find((value) => value.value === period)?.label} · UTC`} definition={analytics.tickets.metricDefinitions.total} />
        <MetricCard title="AI provider requests" value={analytics.aiPerformance.totalAiTriageAttempts.toLocaleString()} detail={`${analytics.aiPerformance.successfulAiTriageAttempts} validated · ${analytics.aiPerformance.failedAiTriageAttempts} failed`} />
        <MetricCard title="Fallback triage" value={analytics.aiPerformance.fallbackTriageCount.toLocaleString()} detail={`${formatPercentage(analytics.aiPerformance.fallbackRate, analytics.aiPerformance.totalTriageRuns)} of triage runs`} definition={analytics.aiPerformance.metricDefinitions.fallbackRate} />
        <MetricCard title="Average triage time" value={`${Math.round(analytics.aiPerformance.averageOverallTriageDurationMs).toLocaleString()} ms`} detail={`${Math.round(analytics.aiPerformance.averageAiTriageDurationMs).toLocaleString()} ms average provider time`} definition={analytics.aiPerformance.metricDefinitions.averageOverallTriageDurationMs} />
      </section>
      <div className="dashboard-grid analytics-charts"><TrendChart points={analytics.tickets.createdOverTime} definition={analytics.tickets.metricDefinitions.createdOverTime} /><DistributionChart title="Tickets by category" values={analytics.tickets.byCategory} definition={analytics.tickets.metricDefinitions.byCategory} /><DistributionChart title="Tickets by priority" values={analytics.tickets.byPriority} definition={analytics.tickets.metricDefinitions.byPriority} /><DistributionChart title="Tickets by sentiment" values={analytics.tickets.bySentiment} definition={analytics.tickets.metricDefinitions.bySentiment} /><DistributionChart title="Tickets by status" values={analytics.tickets.byStatus} definition={analytics.tickets.metricDefinitions.byStatus} /></div>
      <section className="panel ai-performance-panel"><div className="panel-heading"><div><h2>AI triage performance</h2><p>Provider requests are counted individually; retries are included.</p></div></div>
        <div className="metrics-row"><MetricCard title="Provider requests" value={analytics.aiPerformance.totalAiTriageAttempts} definition={analytics.aiPerformance.metricDefinitions.totalAiTriageAttempts} /><MetricCard title="Validated responses" value={analytics.aiPerformance.successfulAiTriageAttempts} definition={analytics.aiPerformance.metricDefinitions.successfulAiTriageAttempts} /><MetricCard title="AI request success rate" value={formatPercentage(analytics.aiPerformance.aiSuccessRate, analytics.aiPerformance.totalAiTriageAttempts)} definition={analytics.aiPerformance.metricDefinitions.aiSuccessRate} /><MetricCard title="Failed requests" value={analytics.aiPerformance.failedAiTriageAttempts} definition={analytics.aiPerformance.metricDefinitions.failedAiTriageAttempts} /><MetricCard title="Failed triage operations" value={analytics.aiPerformance.failedTriageOperations} definition={analytics.aiPerformance.metricDefinitions.failedTriageOperations} /><MetricCard title="AI unavailability rate" value={formatPercentage(analytics.aiPerformance.aiUnavailabilityRate, analytics.aiPerformance.totalAiTriageAttempts)} definition={analytics.aiPerformance.metricDefinitions.aiUnavailabilityRate} /><MetricCard title="Provider duration" value={analytics.aiPerformance.aiDurationRunCount ? `${Math.round(analytics.aiPerformance.averageAiTriageDurationMs)} ms` : "Not measured"} detail={`${analytics.aiPerformance.aiDurationRunCount} runs with provider calls`} /></div>
        {analytics.aiPerformance.totalAiTriageAttempts === 0 && <p className="historical-note">No provider requests were recorded in this period. Missing API configuration can still result in a rule-based fallback.</p>}
        <p className="historical-note">{analytics.aiPerformance.metricDefinitions.historicalAttemptLimitations}</p>
      </section>
      <section className="panel accuracy-panel"><div className="panel-heading"><div><h2>Human review & measured accuracy</h2><p>Correction data is a reviewed subset and should not be read as accuracy across every ticket.</p></div></div>
        <div className="accuracy-grid">
          <MetricCard title="Tickets with corrections" value={analytics.aiAccuracy.ticketsWithHumanCorrections} detail={`${analytics.aiAccuracy.correctionEvents} correction events`} />
          <MetricCard title="Correction rate" value={formatPercentage(analytics.aiAccuracy.correctionRate, analytics.aiAccuracy.reviewedPredictionEvents)} detail={`${analytics.aiAccuracy.correctedPredictionEvents} corrected of ${analytics.aiAccuracy.reviewedPredictionEvents} linked predictions`} definition={analytics.aiAccuracy.metricDefinitions.correctionRate} />
          <MetricCard title="AI prediction agreement" value={formatPercentage(analytics.aiAccuracy.correctionBasedAccuracy, analytics.aiAccuracy.comparableAiPredictionEvents)} detail={`${analytics.aiAccuracy.accurateAiPredictionEvents} exact matches of ${analytics.aiAccuracy.comparableAiPredictionEvents} provider predictions`} definition={analytics.aiAccuracy.metricDefinitions.correctionBasedAccuracy} />
        </div>
        <p className="historical-note">{analytics.aiAccuracy.metricDefinitions.historicalReviewLimitations} {analytics.aiAccuracy.unlinkedHistoricalReviewEvents} unlinked review events in this period.</p>
        <div className="correction-distribution"><div><h3>Corrections by category</h3><p>{Object.entries(analytics.aiAccuracy.correctedByCategory).filter(([, count]) => count > 0).map(([category, count]) => `${category.replaceAll("_", " ")}: ${count}`).join(" · ") || "No correction events in this period."}</p></div><div><h3>Corrections by priority</h3><p>{Object.entries(analytics.aiAccuracy.correctedByPriority).filter(([, count]) => count > 0).map(([priority, count]) => `${priority}: ${count}`).join(" · ") || "No correction events in this period."}</p></div></div>
      </section>
    </>}
    <AgentManagement csrfToken={csrfToken} notify={notify} />
  </>;
}
