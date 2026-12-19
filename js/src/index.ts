// Plures: human judgment as an API. Client for TypeScript and JavaScript
// (Node 18+, Bun, Deno, edge runtimes). No dependencies. https://plures.si/docs

export type RubricSuggestion = {
  object: "rubric_suggestion"; name: string; question: string; options: string[]; sample_rate: number; why: string;
  source: "map" | "grades"; evidence?: { n: number; examples: string[] }; node: { id: string; label: string; file: string | null; line: number | null } | null;
};
export type MapEstimate = {
  object: "map_estimate"; app: string; for: "map" | "drift";
  engine_fee: { steps: number | null; cents: number | null; free: boolean; per_step_cents: number; basis: string };
  claude_cents_if_plures_runs: number | null;
  /** For a drift fix: paid by outcome, per_point_cents for each quality point won back, at most max_cents. Claude included. */
  drift_fix?: { steps: number | null; per_point_cents: number; lost_points: number | null; max_cents: number; min_point_cents: number; max_point_cents: number; cap_cents: number; outcome: true; free_under_guarantee: boolean };
  blocked: string | null;
};
export type Option = { id: string; label: string };
/** "verifiers" asks ID verified people first; "team" goes straight to your own people ($0.05 per internal vote live). */
export type Route = "verifiers" | "team";
// skipped: a sampled check that wasn't picked this time; result.answer is the first option, go ahead.
export type DriftDiagnosis = {
  summary: string; confidence: "high" | "medium" | "low";
  causes: { title: string; detail: string; files: { file: string; line?: number | null }[] }[];
  changes: { file: string; why: string }[]; evals_added: number;
};
export type DriftCase = {
  object: "drift_case"; id: string; app: string; mode: "live" | "test"; source: "rubric" | "answers"; key: string; label: string;
  status: "open" | "diagnosing" | "diagnosed" | "fix_open" | "verifying" | "recovered" | "dismissed" | "failed";
  baseline: number | null; at_open: number | null; current: number | null; points: number; version_before: string | null; version_after: string | null;
  diagnosis: DriftDiagnosis | null; pr_url: string | null; merged_at: string | null; post_n: number; recovered_at: string | null; opened_at: string;
};

export type TurnParams = {
  /** Which version of your assistant answered, like "prompt v15", so a drop can be traced to a change. */ version?: string;
  /** What the user said or typed. */ question: string;
  /** What the assistant replied ("" if it said nothing). */ answer: string;
  /** Where your router sent it. */ intent?: string;
  /** If the model corrected the router. */ rerouted_to?: string | null;
  /** How it retrieved, like "full", "rerank" or "agentic". */ retrieval?: string;
  /** What it used. [] means it answered with none. */ sources?: { id?: string; title?: string; snippet?: string; score?: number }[];
  /** It said it didn't know. Plures guesses from the answer if you leave it out. */ refused?: boolean;
  /** A conversation or call id, so Plures can tell when the user asks again. */ session?: string;
  channel?: "voice" | "text";
  /** A recording people can play, for voice. */ audio_url?: string;
  /** Every intent your router can pick, so graders can choose the right one. */ intents?: string[];
  /** Send this one for review whatever the sample says. */ review?: boolean;
  app?: string; metadata?: Record<string, unknown>;
};

export type CheckOverrides = {
  question?: string; options?: string[]; instructions?: string; verifiers?: number; team?: string; route?: "verifiers" | "team";
  /** Check this one even if the sample or a condition would skip it. */ always?: boolean;
  /** Share of calls people check, 0 to 1, for this call. */ sample?: number;
  /** Seconds people have to answer. */ timeout?: number;
  metadata?: Record<string, unknown>; webhook_url?: string;
};
type CheckExtra = { check: string; on_timeout: "proceed" | "hold"; kept_private?: string[]; skipped_because?: string };
export type CheckResult = Task & Omit<CheckExtra, "kept_private" | "skipped_because"> & {
  /** The option to act on, by label. */ answer: string | null;
  /** false when the check wasn't needed this time (a sample or a condition). */ checked: boolean;
  timed_out: boolean; kept_private: string[]; skipped_because: string | null;
};

export type TaskStatus = "pending" | "completed" | "expired" | "canceled" | "skipped";
export type Result = {
  answer: string | null; label: string | null; agreement: number; answers: number; votes: Record<string, number>; tie?: boolean;
  /** Judgment tasks: true when fewer than 60% chose the top answer, or it tied. A finding, not a failure. */
  contested?: boolean;
  /** Judgment format rate: the average score and its standard deviation. */
  mean?: number; spread?: number;
  /** Judgment tasks: one line reasons people gave, without names. */
  reasons?: { answer: string; reason: string }[];
  /** Sign offs: who signed and how it was confirmed. */
  signoff?: Signoff;
  /** Who made the final call: verified people, your team, precedent (settled past decisions, with use_precedent), or "ai" when AI broke a tie (an account setting). */
  decided_by?: "verifiers" | "team" | "plures" | "precedent" | "ai";
  /** The team member who decided, when decided_by is "team". */
  reviewer?: string;
  note?: string;
  /** How your team voted, when your team decided. */
  team?: TeamTally;
};
export type TeamVote = { reviewer: string; answer: string; note: string | null; confirmed: boolean; lead: boolean };
export type TeamTally = {
  votes: Record<string, number>; agreement: number; required: number; unanimous: boolean;
  voters: TeamVote[]; decided_by_lead: boolean; agreed: boolean;
};
/** How your team decides: how many vote, whether they must all agree, a lead for splits, passkey confirmation. */
export type Consensus = { votes: number; unanimous: boolean; lead: string | null; passkey: boolean };
/** Set when the decision went to your team: straight there (team_only), or because verifiers didn't all agree or answer in time. */
export type Escalation = { reason: "split" | "tie" | "no_answer" | "team_only" | "unclear"; escalated_at: string; verifiers: Result | null; team_deadline?: string; lead_called_at?: string };
export type Task = {
  id: string; object: "task"; app?: string | null; mode: "live" | "test"; status: TaskStatus;
  /** Only on the response to creating a task: things to know about it. Few verified people are around so it may be slow, or a field in the request was not one Plures knows and was ignored (with the field probably meant). */
  warnings?: string[];
  /** false when a sampled check didn't pick this task: it wasn't sent to people, and result.answer is the first option. */
  sampled?: boolean;
  question: string; context: string | null; image_url: string | null; instructions: string | null;
  audio_url?: string | null; video_url?: string | null; media_seconds?: number | null; sensitive?: boolean;
  options: Option[]; verifiers: number; presence_check?: boolean; result: Result | null;
  kind?: "check" | "judgment"; format?: JudgmentFormat; rubric?: string | null; compare?: { a: { text: string | null; image_url: string | null; video_url: string | null; audio_url?: string | null; media_seconds?: number | null }; b: { text: string | null; image_url: string | null; video_url: string | null; audio_url?: string | null; media_seconds?: number | null } } | null; reasons?: "none" | "sample" | "all"; escalation?: Escalation | null; metadata: Record<string, unknown>;
  /** Where it went: verified people first, or straight to your team. */
  route?: Route; category?: string | null;
  /** The named team that decides, or null for your main team. */
  team?: string | null;
  team_consensus?: { votes: number; unanimous: boolean; lead: boolean; passkey: boolean };
  /** Live tasks only: price per answer and what answers have cost so far, in US cents. A task sent straight to your team is billed per internal vote, billed_as "internal_votes". */
  cost?: { per_answer_cents: number; answers_billed: number; total_cents: number; billed_as?: "answers" | "internal_votes" | "precedent" } | null;
  /** Whether the task was sent with paid speed (fast: true). */
  fast?: boolean;
  /** How many verifiers said none of the options fits, or it can't be answered from the context. Two on a pending task send it to your team with reason "unclear". */
  unclear_reports?: number;
  /** With use_precedent: the settled past decisions behind this one. audited false means precedent decided it ($0.05 live); true means people checked it anyway (one in ten). */
  precedent?: TaskPrecedent | null;
  /** Where this decision sits on the Plures ledger, once recorded. */
  ledger?: { seq: number; url: string } | null;
  webhook_url: string | null; created_at: string; completed_at: string | null; expires_at: string;
};
/** Judgment tasks: no fixed right answer. See https://plures.si/docs#judgment */
export type JudgmentFormat = "accept" | "compare" | "rate" | "flaws" | "signoff" | "custom";
/** One side of a comparison: text, or an object with text, image_url or video_url. */
/** A side with video_url or audio_url needs media_seconds; both clips play through before answering. */
export type CompareSide = string | { text?: string; image_url?: string; video_url?: string; audio_url?: string; media_seconds?: number };
export type Signoff = { decision: "approve" | "reject"; signer: string; tier: string; identity_verified: true; presence_confirmed_at: string | null; signed_at: string; reason: string | null };
export type AuditVerdict = "right" | "wrong" | "unclear" | "split" | "waiting";
/**
 * An audit. For judgment audits, right reads as happy with it, wrong as not happy, unclear as needs changes.
 * mode "people": a panel answers every row. mode "hybrid": the system grades every row and one person
 * reviews the rows it calls wrong, the rows it is unsure of and a sample of the rest; a person's answer
 * always stands. graded_by says who each verdict came from.
 */
export type Audit = {
  object: "audit"; id: string; kind: "check" | "judgment"; status: "in_review" | "running" | "ready" | "declined";
  /** False for the account's free first audit. */
  paid?: boolean;
  /** What the audit cost, taken from credit when it was sent. 0 for the free one. */
  price_cents?: number;
  mode?: "people" | "hybrid";
  question: string; rows: number; answers_per_row: number; dashboard_url: string;
  summary: { total: number; graded: number; right: number; wrong: number; unclear: number; split: number; waiting: number; people: number;
    /** Hybrid only: rows a person graded, and rows where the system's answer stands. */
    human_reviewed?: number; system_graded?: number;
    /** Hybrid only: of the rows the system was sure of that a person checked anyway, how many the person agreed with. */
    sample?: { checked: number; agreed: number } | null } | null;
  data: { n: number; input: string; decision: string; category: string | null; verdict: AuditVerdict; label: string; agreement: number | null; votes: Record<string, number>;
    /** Who the verdict came from. Null while the row waits. */
    graded_by?: "people" | "human" | "system" | null }[];
  removed?: Record<string, number>; dropped?: number;
};
export type CreateTask = {
  question: string;
  /** Required for checks and custom judgments. Other judgment formats bring their own options. */
  options?: (string | Option)[];
  /** "judgment" for questions with no fixed right answer: a panel gives its views and a split comes back as contested. Default "check". */
  kind?: "check" | "judgment";
  /** Judgment only. accept: yes, changes, no. compare: a, b, same. rate: 1 to 5. flaws: none, flaw. signoff: one Trusted person approves or rejects with a reason. custom: your options. Default accept. */
  format?: JudgmentFormat;
  /** Judgment only: what good looks like, in your words. */
  rubric?: string;
  /** Judgment format compare: the two versions. */
  compare?: { a: CompareSide; b: CompareSide };
  /** Judgment only: whether people add a one line reason. Default "sample"; sign offs always do. */
  reasons?: "none" | "sample" | "all";
  context?: string;
  image_url?: string;
  /** A recording people play through before answering, up to 3 minutes. Needs media_seconds. */
  audio_url?: string;
  /** A video people play through before answering, up to 3 minutes. Needs media_seconds. Not with audio_url. */
  video_url?: string;
  /** The clip's length in seconds, 1 to 180. Required with audio_url or video_url; pay scales with it. */
  media_seconds?: number;
  /** Disturbing content: only verifiers who opted in get it, behind a warning. Default false. */
  sensitive?: boolean;
  instructions?: string;
  verifiers?: 1 | 3 | 5 | 7 | 9;
  max_verifiers?: number;
  /** Confirm every answer with the verifier's Face ID, fingerprint or passkey. Default true. */
  presence_check?: boolean;
  webhook_url?: string;
  metadata?: Record<string, unknown>;
  expires_in?: number;
  /** Send to your team when verifiers don't agree enough. Default: on when you've added a team. */
  escalate?: boolean;
  /** Agreement below which this task goes to your team, 0 to 1. Default from your dashboard. */
  escalate_below?: number;
  /** "team" skips verified people and sends it straight to your team. Default "verifiers". */
  route?: Route;
  /** A label your routing rules match on, like "refunds". */
  category?: string;
  /** The name of one of your teams, like "Finance", instead of your main team. */
  team?: string;
  /** How many people on the team vote; the majority decides. Default from the team. */
  team_votes?: number;
  /** Everyone who votes must agree, or it goes to the team's lead. */
  team_unanimous?: boolean;
  /** Which of your apps this task belongs to, like "support-agent". Defaults to the client's app, then your default app. */
  app?: string;
  /**
   * Look in your judgment graph first. When people already settled cases like this one (at least
   * three close matches with the same options, all decided the same way with strong agreement),
   * the task comes back completed with decided_by "precedent" for $0.05 live, and people never see
   * it. One in ten still goes to people as an audit. Not with route "team".
   */
  use_precedent?: boolean;
  /** Paid speed: served first to verified people and pushed at once, with a bonus for answers within a minute. $0.10 more per answer live. Not with route "team". */
  fast?: boolean;
};
/** The settled past decisions behind a task sent with use_precedent. */
export type TaskPrecedent = { support: number; min_similarity: number; min_agreement: number; task_ids: string[]; audited: boolean; suggested?: string };
/** A past decision from your judgment graph that looks like the case you asked about. */
export type Precedent = {
  object: "precedent"; task_id: string; question: string; answer: string | null; label: string | null; agreement: number | null;
  decided_by: string | null; category: string | null; app: string | null; decided_at: string; similarity: number;
};
/** Offered only when several close cases with the same options were all decided the same way with strong agreement. */
export type PrecedentSuggestion = { answer: string; label: string | null; support: number; min_similarity: number; min_agreement: number; task_ids: string[] };
export type PrecedentSearch = { object: "precedent_search"; mode: "live" | "test"; considered: number; suggestion: PrecedentSuggestion | null; data: Precedent[] };
/** A standing rule a team set for its agents' work. source "inferred": drafted by Plures from the team's decisions and approved by a team member. */
export type ScorecardMeasure = {
  key: "accuracy" | "automation" | "clean" | "false_alarms" | "time" | "cost"; label: string; description: string;
  unit: "ratio" | "seconds" | "cents"; better: "higher" | "lower" | null;
  /** null when there is nothing to measure yet. */
  value: number | null;
  /** How many decisions the value rests on. */
  n: number; counts: string;
  /** true when n is under `enough`: treat the value as a hint, not a fact. */
  early: boolean; before: { value: number | null; n: number }; trend: "better" | "worse" | "level" | null;
};
export type ScorecardSetting = { value: number; default: number; min: number; max: number; label: string };
export type Scorecard = {
  object: "scorecard"; mode: "live" | "test"; app: string | null; window_days: number; enough: number; measures: ScorecardMeasure[];
  standards_checks: { checks: number; held: number };
  /** @deprecated The old name of standards_checks. */
  taste_checks: { checks: number; held: number };
  settings: Record<"similarity" | "support" | "agreement" | "audit_rate" | "rule_fit", ScorecardSetting>;
  /** A change to a setting Plures is proposing, waiting for a person's answer. */
  suggestion: { id: string; setting: string; from: number; to: number; direction: "stricter" | "looser"; question: string; why: string;
    evidence: { decisions_replayed: number; now: { settles: number; wrong: number }; with_change: { settles: number; wrong: number } }; created_at: string } | null;
};

/** firmness: hard rules are never bent (breaking one blocks the work); a preference is the team's default, and
 *  about explore_rate of the work deliberately tries the opposite as a test (see standards.bend). */
export type StandardsRule = { object: "standards_rule"; id: string; text: string; category: string | null; status: "proposed" | "active" | "declined" | "retired"; source: "manual" | "team" | "inferred"; created_at: string; approved_at: string | null;
  firmness?: "hard" | "preference"; explore_rate?: number };
/** The arm for the next piece of work. On "vary", do the opposite of `rule` and pass bending: rule_id to standards.check;
 *  report results on feedback.record with outcome { experiment, arm, metrics }. rule_id is null when nothing is being tested. */
export type StandardsBend = { object: "standards_bend"; arm: "follow" | "vary"; rule_id: string | null; rule: string | null; experiment: string | null };
/** Something the team likes or doesn't. description and tags are written by Plures shortly after it is added. */
export type StandardsExample = { object: "standards_example"; id: string; verdict: "like" | "dislike"; category: string | null; note: string | null; text: string | null; image_url: string | null; description: string | null; tags: string[]; created_at: string };
/** guidance is the rules as text, ready to add to an agent's instructions. */
export type Standards = { object: "standards"; category: string | null; rules: StandardsRule[]; examples: StandardsExample[]; guidance: string };
/** checked false means nothing was assessed (no rules yet, or the check was unavailable): never treat that as approval. */
// ---------- Plures Learn: feedback, ranking and experiments ----------

export type FeedbackVerdict = "good" | "forgettable" | "redo" | "skip";
export type FeedbackSummary = {
  object: "feedback_summary"; category: string; window_days: number; answers: number; avg_score: number | null;
  good: number; forgettable: number; redo: number; skip: number;
  /** Share of judged work called fine but forgettable: the number a good agent pushes down. */
  forgettable_rate: number | null;
  recent_notes: { note: string; verdict: FeedbackVerdict; at: string }[];
  /** How well the taste model predicted the reviewers: null until it has predicted something. */
  taste: { predictions: number; mean_error: number; hits: number; hit_rate: number } | null;
};
export type Ranking = {
  object: "ranking"; category: string;
  ranked: { id: string; score: number; reason: string }[];
  best: string;
  /** The top two are too close to call: ask a person to pick between them. */
  torn: boolean;
  basis: { liked: number; disliked: number; rules: number };
};
export type ExperimentReport = {
  object: "experiment_report"; name: string; category: string; hypothesis: string | null; status: "running" | "decided" | "stopped"; winner: string | null;
  arms: { arm: string; answers: number; avg_score: number | null; good: number; forgettable: number; redo: number; skip: number; metrics: Record<string, number> }[];
  /** The arm to tag the next piece of work with (the one with the fewest answers), or null once decided. */
  next_arm: string | null;
  verdict: string;
};

export type StandardsCheck = { object: "standards_check"; pass: boolean; checked: boolean; summary: string; rules_considered: number; examples_considered: number;
  violations: { rule_id: string; rule: string; why: string; firmness?: "hard" | "preference"; bent?: boolean }[]; suggestions: string[];
  /** true when a hard rule is broken: never send this work on. Broken preferences alone don't block. */
  blocking?: boolean;
  /** The categories whose rules were applied: one you named (`label`), or one Plures judged the draft to be (`router`), with how sure it was from 0 to 1. */
  categories?: { category: string; by: "label" | "router"; fit: number }[] };
/** @deprecated Taste is now Standards: see the Standards types. */
export type TasteRule = { object: "taste_rule"; id: string; text: string; category: string | null; status: "proposed" | "active" | "declined" | "retired"; source: "manual" | "team" | "inferred"; created_at: string; approved_at: string | null };
/** Something the team likes or doesn't. description and tags are written by Plures shortly after it is added. */
/** @deprecated Taste is now Standards: see the Standards types. */
export type TasteExample = { object: "taste_example"; id: string; verdict: "like" | "dislike"; category: string | null; note: string | null; text: string | null; image_url: string | null; description: string | null; tags: string[]; created_at: string };
/** guidance is the rules as text, ready to add to an agent's instructions. */
/** @deprecated Taste is now Standards: see the Standards types. */
export type Taste = { object: "taste"; category: string | null; rules: TasteRule[]; examples: TasteExample[]; guidance: string };
/** checked false means nothing was assessed (no rules yet, or the check was unavailable): never treat that as approval. */
/** @deprecated Taste is now Standards: see the Standards types. */
export type TasteCheck = { object: "taste_check"; pass: boolean; checked: boolean; summary: string; rules_considered: number; examples_considered: number; violations: { rule_id: string; rule: string; why: string }[]; suggestions: string[];
  /** The categories whose rules were applied: one you named (`label`), or one Plures judged the draft to be (`router`), with how sure it was from 0 to 1. */
  categories?: { category: string; by: "label" | "router"; fit: number }[] };
/** Your main team, named teams and rules by category. */
export type RoutingRule = { category: string; route: Route; group: string | null; escalate_below: number | null };
export type Routing = {
  object: "routing";
  team: { emails: string[]; escalate_below: number } & Consensus;
  groups: ({ name: string; emails: string[] } & Consensus)[];
  rules: RoutingRule[];
  internal_vote_cents: number;
};
export type RoutingUpdate = {
  team?: { emails?: string[]; escalate_below?: number } & Partial<Consensus>;
  groups?: ({ name: string; emails: string[] } & Partial<Consensus>)[];
  rules?: { category: string; route?: Route; group?: string | null; escalate_below?: number | null }[];
};
/** Whole number shares of test task outcomes that add up to 100. */
export type Mix = { unanimous?: number; most?: number; split?: number; tie?: number; expired?: number };
export type TestMix = { object: "test_mix"; mix: Mix | null; to_team_percent: number };

/** Prepaid credit for live tasks, in US cents. */
export type MapNode = { id: string; label: string; kind: "input" | "model" | "tool" | "action" | "data" | "output" | "human"; file?: string | null; line?: number | null; risk?: "low" | "medium" | "high" | null;
  /** What an action really does, read from the code. The oversight engine goes by this over the words of the label. */
  effect?: "money" | "message" | "notify" | "record" | "access" | "external" | "none" | null; note?: string | null };
export type MapDraft = { question: string; options: string[]; show?: string[]; hide?: string[]; instructions?: string | null; route?: "verifiers" | "team"; team?: string | null; verifiers?: number; escalate_below?: number | null; example?: string | null };
export type MapCheckpoint = { id?: string; title?: string | null; at: string; why: string; category?: string; when?: string | null; status?: "suggested" | "added" | "dismissed"; draft?: MapDraft | null; priority?: 1 | 2 | null; by?: "engine" | "you";
  stats?: { tasks: number; done: number; agreement: number | null; to_team: number; internal: number; med_ms: number | null } };
/** An agent map: the steps of one app's agent and where people check. Written by your coding agent; no source code. */
/** Your own check, added at any step of the map. options: the go ahead answer first. */
export type NewMapCheck = { at: string; title: string; question: string; options: string[]; route?: "verifiers" | "team"; why?: string; show?: string[] };
/** A kept version of an app's map: a new map of the code (map) or a change to a check (change). */
export type MapVersion = { object: "map_version"; version: number; created_at: string; kind: "map" | "change"; what: string; by: string | null; checks_on: number; steps: number; current: boolean };
export type AgentMap = { name?: string | null; summary?: string | null; source?: { repo?: string | null; commit?: string | null; tool?: string | null }; nodes: MapNode[]; edges: { from: string; to: string; label?: string | null }[]; checkpoints: MapCheckpoint[] };
export type MapKey = { object: "map_key"; id: string; app: string; prefix: string; label: string | null; created_at: string; last_used_at: string | null };
export type MapChanges = { since: number | null; added: { id: string; label: string; score: number | null; checked: boolean }[]; removed: { id: string; label: string }[]; renamed: { from: string; to: string; label: string }[]; risky: { id: string; label: string; score: number; why: string[] }[] };
export type StoredAgentMap = AgentMap & { object: "agent_map"; app: string; version: number; created_at?: string; via?: string; url?: string;
  /** Set for a branch map: the branch, the main map version it's compared with, and its pull request. */
  branch?: string; main_version?: number | null; pull_request?: string | null;
  changes?: MapChanges; engine?: { version: string; actions: Record<string, { score: number; factors: string[]; oversight: { mode: string; rate: number | null; verifiers: number } }> } };

export type Rubric = { object: "rubric"; name: string; app: string; question: string; options: string[]; instructions: string | null; sample_rate: number; verifiers: number; drift_points: number; webhook_url: string | null; seen: number; sampled: number; created_at: string;
  quality?: { score: number | null; this_week: number | null; baseline: number | null; drift: boolean; graded_this_week: number; grades_this_week: Record<string, number>; days: { day: string; score: number | null; n: number }[] } };
export type RubricParams = { name?: string; question?: string; options?: string[]; instructions?: string | null; sample_rate?: number; verifiers?: 1 | 3 | 5; drift_points?: number; webhook_url?: string | null; app?: string };
export type Sample = { object: "sample"; rubric: string; sampled: boolean; sample_rate: number; redacted: Record<string, number>; task: Task | null };
export type Release = { object: "release"; release: string; app: string; compared: number; b_wins: number; a_wins: number; ties: number; win_rate: number | null; low: number | null; high: number | null; verdict: string };

/** One agent or product on your account. Tasks, the ledger view and the map are kept per app. */
/** What it takes to set an app up, from `plures.apps.setup(app)`. */
export type SetupPlan = {
  object: "setup_plan"; app: { id: string; name: string; default: boolean }; mapped: boolean;
  checks: { id: string; step: string; where: string | null; why: string; code: string | null }[]; suggested: number;
  /** The suggestions to turn on first, most important first. */ recommended?: { id: string; step: string; where: string | null; why: string }[];
  quality: { rubric: string; question: string; options: string[]; exists: boolean }; answers: boolean;
  /** The language the snippets are in. */ language?: "js" | "python";
  /** What has to be sorted out in Plures before the checks can work. */ warnings?: { text: string; url: string }[];
  urls: { agent: string; checks: string; map: string; keys: string }; instructions: string;
};
/** What to change in an agent from what people decided, from `plures.apps.improve(app)`. */
export type ImprovePlan = {
  object: "improve_plan"; app: { id: string; name: string; default: boolean };
  findings: { kind: "standard" | "audit" | "settled" | "split"; title: string; detail: string }[];
  counts: { standards: number; audit: number; settled: number; split: number };
  by_hand: { title: string; url: string }[];
  urls: { agent: string; standards: string; audit: string; graph: string; team: string }; instructions: string;
};
export type App = { object: "app"; id: string; name: string; default: boolean; /** Keeps its history but takes no new work. */ archived: boolean; created_at: string; tasks_30d?: number; waiting?: number; last_task_at?: string | null };

export type Balance = {
  object: "balance"; currency: "usd"; available_cents: number; held_cents: number; balance_cents: number;
  price_per_unit_cents: number; billing: "prepaid" | "invoice";
  auto_topup: { enabled: boolean; below_cents: number; amount_cents: number };
};
export type WebhookEvent = { id: string; type: "task.completed" | "task.expired" | "task.canceled"; created_at: string; data: Task };

export const VERSION = "1.37.0";

/** What you send Plures Pulse: the judgment call, and optionally what the agent knows, the kind of case and your written policy. */
export type AskPulse = {
  question: string;
  /** What the agent knows about the case, as plain text. */
  context?: string;
  /** The kind of case (for example "refunds"). Send it so Pulse can use the rules it learned for that kind. */
  category?: string;
  /** Your written rules for this kind of case. */
  policy?: string;
  /** Your company's name. */
  client?: string;
  options?: (string | { id: string; label?: string })[];
  app?: string;
};
/** Plures Pulse's decision. `unsure` is true when it answers ask_person: send the case to people with verify(). */
export type PulseDecision = {
  object: "pulse_decision"; mode: "live" | "test";
  decision: "approve" | "edit" | "reject" | "ask_person";
  /** The corrected amount when decision is "edit", otherwise null. */
  amount: number | null;
  /** Pulse's short check of the facts. */
  explanation: string;
  unsure: boolean;
  model: string;
  /** What decided: "pulse", or the model that answered while Pulse was starting after a quiet spell. */
  engine: string;
  seconds: number;
  rule_used: string | null; precedents_used: number; playbook_used: boolean; own_pulse: boolean;
  /** 0 for test keys and your first 500 live decisions, then 3. */
  charged_cents: number;
  timing_ms?: { prepare: number; decide: number; record: number };
};

export type GitHubLink = {
  object: "github_link"; app: string; installed: boolean; install_url: string; connected: boolean;
  repo?: string; pull_request?: { url: string | null; state: "open" | "merged" | "closed" | "unknown" };
  mapping_on?: boolean; mapped_by?: "plures" | "your_anthropic_key" | "needs_key"; first_map_free?: boolean;
  latest_run?: { status: string; conclusion: string | null; url: string; created_at: string } | null;
  mapped_at?: string | null; connected_at?: string;
};

export class PluresError extends Error {
  constructor(message: string, readonly status: number, readonly type: string) { super(message); }
}

/** Preview. x402 payment requirements for one decision, paid in USDC on Base. */
export type PaymentRequirements = {
  scheme: "exact"; network: "base" | "base-sepolia"; maxAmountRequired: string; asset: string; payTo: string;
  resource: string; description: string; mimeType?: string; maxTimeoutSeconds: number; extra?: { name: string; version: string };
};
/**
 * Preview, available when x402 is enabled on the server. Given the requirements,
 * return the base64 X-PAYMENT header your x402 wallet signs (for example with x402's
 * createPaymentHeader). The SDK sends the request again with it, once.
 */
export type PayForDecision = (requirements: PaymentRequirements[]) => string | Promise<string>;
/** Preview. Thrown when a keyless request needs payment and no `payment` function was given. */
export class PaymentRequiredError extends PluresError {
  constructor(message: string, readonly accepts: PaymentRequirements[], readonly x402Version: number) { super(message, 402, "payment_required"); }
}

export class Plures {
  private base: string;
  private apiKey: string;
  /** The app tasks go to when they don't name one. From opts.app or PLURES_APP. */
  readonly app: string | null;
  private ua: string;
  private payment: PayForDecision | null;
  private receipts = new Map<string, string>();
  /**
   * opts.payment (preview): pay per decision in USDC with x402 instead of an API key,
   * available when x402 is enabled on the server. With it, the API key is optional.
   */
  constructor(apiKey?: string, opts: { baseUrl?: string; app?: string; userAgent?: string; payment?: PayForDecision } = {}) {
    const key = apiKey ?? (typeof process !== "undefined" ? process.env?.PLURES_API_KEY : undefined);
    this.payment = opts.payment ?? null;
    if (!key && !this.payment) throw new Error("Pass your Plures API key, or set PLURES_API_KEY. Get a free test key at https://plures.si/signup");
    this.apiKey = key ?? "";
    this.ua = opts.userAgent ?? `plures-js/${VERSION}`;
    this.app = opts.app ?? (typeof process !== "undefined" ? process.env?.PLURES_APP : undefined) ?? null;
    this.base = (opts.baseUrl ?? (typeof process !== "undefined" ? process.env?.PLURES_BASE_URL : undefined) ?? "https://plures.si").replace(/\/$/, "");
  }

  private async req<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const r = await fetch(this.base + path, {
        method,
        headers: { ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}), "user-agent": this.ua, ...(body ? { "content-type": "application/json" } : {}), ...(this.app && this.apiKey ? { "plures-app": this.app } : {}), ...headers },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (r.status >= 500 && attempt < 2) { await sleep(500 * 2 ** attempt); continue; }
      const data = await r.json().catch(() => ({}));
      if (r.status === 402 && Array.isArray(data?.accepts)) throw new PaymentRequiredError(data.error ?? "Payment required", data.accepts, data.x402Version ?? 1);
      if (!r.ok) throw new PluresError(data?.error?.message ?? `HTTP ${r.status}`, r.status, data?.error?.type ?? "api_error");
      return data as T;
    }
  }

  tasks = {
    /** Sends a question to verified people. Pass an idempotency key to make retries safe. */
    /**
     * With no API key and a `payment` function (preview, x402 enabled on the server), a 402
     * is paid in USDC and the request sent once more; the task then has a `receipt`.
     */
    create: async (params: CreateTask, opts: { idempotencyKey?: string } = {}): Promise<Task & { receipt?: string }> => {
      const h: Record<string, string> = opts.idempotencyKey ? { "idempotency-key": opts.idempotencyKey } : {};
      try {
        return await this.req<Task>("POST", "/api/v1/tasks", params, h);
      } catch (e) {
        if (!(e instanceof PaymentRequiredError) || this.apiKey || !this.payment) throw e;
        const xPayment = await this.payment(e.accepts);
        const t = await this.req<Task & { receipt?: string }>("POST", "/api/v1/tasks", params, { ...h, "x-payment": xPayment });
        if (t.receipt) this.receipts.set(t.id, t.receipt);
        return t;
      }
    },
    /** opts.receipt (preview): read a task paid with x402 without an API key. Remembered automatically after create. */
    retrieve: (id: string, opts: { receipt?: string } = {}) => {
      const receipt = opts.receipt ?? this.receipts.get(id);
      return this.req<Task>("GET", `/api/v1/tasks/${encodeURIComponent(id)}`, undefined, receipt && !this.apiKey ? { "x-payment-receipt": receipt } : {});
    },
    list: (params: { status?: TaskStatus; limit?: number; starting_after?: string; app?: string } = {}) => {
      const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]));
      return this.req<{ object: "list"; data: Task[]; has_more: boolean }>("GET", `/api/v1/tasks${q.size ? `?${q}` : ""}`);
    },
    cancel: (id: string) => this.req<Task>("POST", `/api/v1/tasks/${encodeURIComponent(id)}/cancel`),
    /** Polls until the task is settled. Prefer webhooks in production. */
    waitFor: async (id: string, opts: { timeoutMs?: number; intervalMs?: number } = {}) => {
      const end = Date.now() + (opts.timeoutMs ?? 10 * 60_000);
      for (;;) {
        const t = await this.tasks.retrieve(id);
        if (t.status !== "pending") return t;
        if (Date.now() > end) return t;
        await sleep(opts.intervalMs ?? 3000);
      }
    },
  };

  /**
   * Test keys only. How test tasks behave when they don't set metadata.test_outcome,
   * so an agent running unchanged sends a share of decisions to your team.
   * A single task can override it with metadata.test_mix.
   */
  testMix = {
    get: () => this.req<TestMix>("GET", "/api/v1/test_mix"),
    /** For example { unanimous: 70, split: 20, tie: 5, expired: 5 }. Pass null to turn it off. */
    set: (mix: Mix | null) => this.req<TestMix>("PUT", "/api/v1/test_mix", { mix }),
    clear: () => this.req<TestMix>("DELETE", "/api/v1/test_mix"),
  };

  /**
   * Where tasks go. set() replaces what you send (team, groups or rules) and keeps the rest.
   * For example { groups: [{ name: "Finance", emails: ["ap@acme.com"] }], rules: [{ category: "refunds", route: "team", group: "Finance" }] }.
   */
  routing = {
    get: () => this.req<Routing>("GET", "/api/v1/routing"),
    set: (update: RoutingUpdate) => this.req<Routing>("PUT", "/api/v1/routing", update),
  };

  /** Your apps. Each agent you run can be its own app, with its own tasks, ledger view and map. */
  apps = {
    list: () => this.req<{ object: "list"; data: App[]; has_more: boolean }>("GET", "/api/v1/apps"),
    /** { name: "Support agent" }, with an optional id like "support-agent". */
    create: (params: { name: string; id?: string }) => this.req<App>("POST", "/api/v1/apps", params),
    retrieve: (id: string) => this.req<App>("GET", `/api/v1/apps/${encodeURIComponent(id)}`),
    /** The setup plan `npx plures init` shows and applies: the checks that are turned on and where each goes,
     * the question people grade, whether to log answers, and the same plan as Markdown instructions. Reading it changes nothing. */
    setup: (id: string) => this.req<SetupPlan>("GET", `/api/v1/apps/${encodeURIComponent(id)}/setup`),
    /** The improve plan `npx plures improve` shows and applies: what to change in the agent from your team's
     * standards, your audit, and the questions people settled or split on. Reading it changes nothing. */
    improve: (id: string) => this.req<ImprovePlan>("GET", `/api/v1/apps/${encodeURIComponent(id)}/improve`),
    /** Rename it, change its id (its tasks move with it), make it the default, or archive and restore it. */
    /** map_focus (Map also): the parts of the app the next map should look at too; null clears it. */
    update: (id: string, params: { name?: string; id?: string; default?: true; archived?: boolean; map_focus?: string | null }) => this.req<App & { map_focus?: string | null }>("PATCH", `/api/v1/apps/${encodeURIComponent(id)}`, params),
    /** Keeps its tasks, ledger, map and grades readable, but it takes no new work and doesn't count toward the 25 app limit. */
    archive: (id: string) => this.req<App>("PATCH", `/api/v1/apps/${encodeURIComponent(id)}`, { archived: true }),
    /** Brings an archived app back into use. */
    restore: (id: string) => this.req<App>("PATCH", `/api/v1/apps/${encodeURIComponent(id)}`, { archived: false }),
    /** Only an app with no tasks can be deleted; archive one that has them. */
    del: (id: string) => this.req<{ object: "app"; id: string; deleted: true }>("DELETE", `/api/v1/apps/${encodeURIComponent(id)}`),
  };

  /**
   * Agent maps: where each app's agent needs a person. Your coding agent reads your code and
   * writes the map; Plures gets only the map. guide() returns the steps it follows.
   */
  maps = {
    /** The mapping guide. With an app, that app's guide: the same plus its Map also note. */
    guide: async (app?: string) => {
      if (app) {
        const r = await fetch(`${this.base}/api/v1/apps/${encodeURIComponent(app)}/map_guide`, { headers: { authorization: `Bearer ${this.apiKey}`, "user-agent": this.ua } });
        if (!r.ok) { const d = await r.json().catch(() => ({})); throw new PluresError(d?.error?.message ?? `HTTP ${r.status}`, r.status, d?.error?.type ?? "api_error"); }
        return r.text();
      }
      const r = await fetch(`${this.base}/api/v1/map_guide`); return r.text();
    },
    retrieve: (app: string) => this.req<StoredAgentMap>("GET", `/api/v1/apps/${encodeURIComponent(app)}/map`),
    /** Uploads a new version. Checks you already added or dismissed keep that. */
    /** A branch other than the main one gets its own map, compared with main, and noted on its pull request. */
    upload: (app: string, map: AgentMap, opts: { branch?: string } = {}) => this.req<StoredAgentMap>("PUT", `/api/v1/apps/${encodeURIComponent(app)}/map`, map, opts.branch ? { "plures-branch": opts.branch } : {}),
    /** Turn a check on (added, saving its routing rule) or off (suggested), or dismiss it. Saved as a new version. */
    setCheckpoint: (app: string, id: string, status: "added" | "dismissed" | "suggested") =>
      this.req<StoredAgentMap>("PATCH", `/api/v1/apps/${encodeURIComponent(app)}/map/checkpoints/${encodeURIComponent(id)}`, { status }),
    /** Add your own check at any step of the map. It goes live at once and stays when the app is mapped again. */
    addCheck: (app: string, check: NewMapCheck) => this.req<StoredAgentMap & { checkpoint: string }>("POST", `/api/v1/apps/${encodeURIComponent(app)}/map/checkpoints`, check),
    /** The kept versions of the map (the last 100), newest first. */
    versions: (app: string, opts: { limit?: number } = {}) => this.req<{ object: "list"; app: string; data: MapVersion[] }>("GET", `/api/v1/apps/${encodeURIComponent(app)}/map/versions${opts.limit ? `?limit=${opts.limit}` : ""}`),
    /** Make an older version current again, checks and routing included, as a new version (so it can be undone too). */
    restore: (app: string, version: number) => this.req<StoredAgentMap & { restored: number; warnings?: string[] }>("POST", `/api/v1/apps/${encodeURIComponent(app)}/map/versions/${version}/restore`),
    /** A key that can only read and upload this app's map, for CI. The key is in the response once. */
    createKey: (app: string, opts: { label?: string } = {}) => this.req<MapKey & { key: string }>("POST", `/api/v1/apps/${encodeURIComponent(app)}/map_keys`, opts),
    keys: (app: string) => this.req<{ object: "list"; data: MapKey[] }>("GET", `/api/v1/apps/${encodeURIComponent(app)}/map_keys`),
    revokeKey: (app: string, id: string) => this.req<{ object: "map_key"; id: string; deleted: true }>("DELETE", `/api/v1/apps/${encodeURIComponent(app)}/map_keys/${encodeURIComponent(id)}`),
    /** What the next map or drift fix will cost before it starts. A map: the Plures engine fee, per step of the app's map
     * (the first map of each app is free), and Claude at cost if Plures runs it. A drift fix: paid by outcome,
     * drift_fix.per_point_cents for each quality point it wins back, at most drift_fix.max_cents, Claude included. blocked says why it can't start. */
    estimate: (app: string, kind: "map" | "drift" = "map", opts: { case?: string } = {}) => this.req<MapEstimate>("GET", `/api/v1/apps/${encodeURIComponent(app)}/map_estimate?for=${kind}${opts.case ? `&case=${encodeURIComponent(opts.case)}` : ""}`),
    /** Starts a map run where Plures runs Claude (CI with no Anthropic key). npx plures map does this. */
    startRun: (app: string, opts: { purpose?: "map" | "drift"; case?: string } = {}) => this.req<{ object: "map_run"; id: string; app: string; free: boolean; purpose: "map" | "drift"; max_cents: number; token: string; base_url: string; model: string; expires_in: number }>("POST", `/api/v1/apps/${encodeURIComponent(app)}/map_runs`, opts),
    runs: (app: string) => this.req<{ object: "list"; data: { object: "map_run"; id: string; status: string; free: boolean; charged_cents: number | null; created_at: string }[] }>("GET", `/api/v1/apps/${encodeURIComponent(app)}/map_runs`),
    /** While mapping, which files the coding agent is reading, shown live on the map page. File names only. npx plures map does this. */
    progress: (app: string, p: { session: string; phase?: "reading" | "drawing" | "done" | "failed"; source?: "cli" | "github"; events?: { path: string; tool?: string }[] }) =>
      this.req<{ object: "map_progress"; app: string; session: string; phase: string; received: number }>("POST", `/api/v1/apps/${encodeURIComponent(app)}/map/progress`, p),
    /** After npx plures check add pushed a branch with the check in it: Plures opens the pull request. Pass error instead if adding it failed. */
    checkPr: (app: string, id: string, p: { branch: string } | { error: string }) =>
      this.req<{ object: "check_pr"; check: string; opened: boolean; pull_request?: string }>("POST", `/api/v1/apps/${encodeURIComponent(app)}/checks/${encodeURIComponent(id)}/pr`, p),
    /** The GitHub Actions workflow that maps a repo on every push to its main branch. */
    workflow: async (app: string, branch = "main") => { const r = await fetch(`${this.base}/api/v1/map_workflow?app=${encodeURIComponent(app)}&branch=${encodeURIComponent(branch)}`); return r.text(); },
  };

  /**
   * Map with GitHub: Plures adds a workflow to your repo by pull request and keeps the app's map
   * current on every push. Installing the Plures GitHub App needs a browser once (installUrl);
   * everything after that works here.
   */
  github = {
    /** Repos the Plures GitHub App can reach. installed is false until you install it at install_url. */
    repos: () => this.req<{ object: "list"; installed: boolean; install_url: string; data: { object: "github_repo"; repo: string; private: boolean; account: string; default_branch: string }[] }>("GET", "/api/v1/github/repos"),
    /** Where an app's GitHub link stands: repo, pull request, mapping on, latest run, last map. */
    status: (app: string) => this.req<GitHubLink>("GET", `/api/v1/apps/${encodeURIComponent(app)}/github`),
    /** Connects a repo ("owner/name"): sets its map key secret and opens the pull request. */
    connect: (app: string, repo: string) => this.req<GitHubLink>("POST", `/api/v1/apps/${encodeURIComponent(app)}/github`, { repo }),
    /** Turns mapping on by merging the pull request. The repo's own rules (reviews, checks) still apply. */
    /** Map now: runs the app's map workflow on GitHub. { update: true } first updates an older workflow. Watch it on the map page. */
    run: (app: string, opts: { update?: boolean } = {}) => this.req<{ object: "map_run_request"; app: string; started: true; updated_workflow: boolean }>("POST", `/api/v1/apps/${encodeURIComponent(app)}/github/run`, opts),
    turnOn: (app: string) => this.req<{ object: "github_merge"; app: string; merged: true; already_merged: boolean; sha: string | null }>("POST", `/api/v1/apps/${encodeURIComponent(app)}/github/merge`, {}),
    /** Revokes the repo's map key. Delete the workflow file in the repo to stop runs. */
    disconnect: (app: string) => this.req<{ object: "github_link"; app: string; connected: false; deleted: true }>("DELETE", `/api/v1/apps/${encodeURIComponent(app)}/github`),
  };

  /**
   * Quality: people grade a sample of your agent's outputs against a rubric, so you see drift
   * early, and compare two versions blind before you ship. Personal details are taken out first.
   */
  quality = {
    /** Rubrics the Plures engine suggests for an app: from what graders found in its answers (source "grades", with
     * evidence) and from its agent map (source "map", with the step and file). Add one with rubrics.create. */
    suggestions: (app: string) => this.req<{ object: "list"; app: string; data: RubricSuggestion[] }>("GET", `/api/v1/apps/${encodeURIComponent(app)}/rubric_suggestions`),
    /** Send every output; the rubric's sample rate decides which ones people grade. */
    sample: (p: { rubric: string; output: string; input?: string; /** What produced it, like "prompt v14". */ version?: string; app?: string; metadata?: Record<string, unknown>; force?: boolean }) => this.req<Sample>("POST", "/api/v1/samples", p),
    /** A blind release check: a is the current version's output, b the new one's, for the same input. */
    compare: (p: { release: string; a: string; b: string; input?: string; question?: string; instructions?: string; verifiers?: 1 | 3 | 5; app?: string; metadata?: Record<string, unknown> }) =>
      this.req<{ object: "comparison"; release: string; task: Task }>("POST", "/api/v1/comparisons", p),
    /** How often people preferred the new version, with a 95% range and a verdict. */
    release: (name: string, opts: { app?: string } = {}) => this.req<Release>("GET", `/api/v1/releases/${encodeURIComponent(name)}${opts.app ? `?app=${encodeURIComponent(opts.app)}` : ""}`),
    rubrics: {
      list: (opts: { app?: string } = {}) => this.req<{ object: "list"; data: Rubric[]; has_more: boolean }>("GET", `/api/v1/rubrics${opts.app ? `?app=${encodeURIComponent(opts.app)}` : ""}`),
      /** { name: "reply_quality", question: "Is this reply correct and kind?", options: ["Good", "Okay", "Bad"], sample_rate: 0.05 } */
      create: (p: RubricParams & { name: string; question: string; options: string[] }) => this.req<Rubric>("POST", "/api/v1/rubrics", p),
      retrieve: (name: string, opts: { app?: string } = {}) => this.req<Rubric>("GET", `/api/v1/rubrics/${encodeURIComponent(name)}${opts.app ? `?app=${encodeURIComponent(opts.app)}` : ""}`),
      update: (name: string, p: RubricParams) => this.req<Rubric>("PATCH", `/api/v1/rubrics/${encodeURIComponent(name)}${p.app ? `?app=${encodeURIComponent(p.app)}` : ""}`, p),
      del: (name: string, opts: { app?: string } = {}) => this.req<{ deleted: true }>("DELETE", `/api/v1/rubrics/${encodeURIComponent(name)}${opts.app ? `?app=${encodeURIComponent(opts.app)}` : ""}`),
    },
    /** Graded samples as JSON lines (input, output, grade, score, agreement), for fine tuning or an eval set. */
    export: async (rubric: string, opts: { app?: string; since?: string } = {}) => {
      const q = new URLSearchParams(Object.entries({ app: opts.app ?? this.app ?? undefined, since: opts.since }).filter(([, v]) => v) as [string, string][]);
      const r = await fetch(`${this.base}/api/v1/rubrics/${encodeURIComponent(rubric)}/export${q.size ? `?${q}` : ""}`, { headers: { authorization: `Bearer ${this.apiKey}`, "user-agent": this.ua } });
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw new PluresError(d?.error?.message ?? `HTTP ${r.status}`, r.status, d?.error?.type ?? "api_error"); }
      return (await r.text()).split("\n").filter(Boolean).map((l) => JSON.parse(l) as { task_id: string; rubric: string; input: string | null; output: string; grade: string | null; score: number | null; agreement: number | null; graders: number; graded_at: string; metadata: Record<string, unknown> });
    },
  };

  /**
   * Answer reviews: send each turn your assistant answers, with where it routed and what it
   * retrieved. Plures picks the ones worth a look (rerouted, refused, empty, no sources, asked
   * again, plus a few at random) and your team grades them. Free, and nothing waits on it: call
   * it after the reply and don't await it in the user's path.
   */
  turns = {
    log: (t: TurnParams) => this.req<{ object: "turn"; id: string; app: string; picked: boolean; reason: string | null; signals: string[]; asked_again_of?: string }>("POST", "/api/v1/turns", t),
    /** Grade a turn from your own tools. */
    grade: (id: string, g: { intent_ok?: boolean; right_intent?: string; grounded?: "yes" | "partly" | "no" | "should_refuse" | "should_answer"; complete?: boolean; missed?: string; fact?: string; doc?: string; note?: string; email?: string }) =>
      this.req<{ object: "turn_grade"; turn: string }>("POST", `/api/v1/turns/${encodeURIComponent(id)}/grade`, g),
    /** What the grades say: per intent, misroutes, retrieval misses and missed asks. */
    insights: (app: string, opts: { days?: number } = {}) => this.req<Record<string, unknown>>("GET", `/api/v1/apps/${encodeURIComponent(app)}/turns/insights${opts.days ? `?days=${opts.days}` : ""}`),
    /** Graded turns as eval data: routes (routing examples), qa ({ question, must_cover, sources_only } or { question, unanswerable: true }), missed. */
    export: async (app: string, kind: "routes" | "qa" | "missed", opts: { since?: string } = {}) => {
      const q = new URLSearchParams({ kind, ...(opts.since ? { since: opts.since } : {}) });
      const r = await fetch(`${this.base}/api/v1/apps/${encodeURIComponent(app)}/turns/export?${q}`, { headers: { authorization: `Bearer ${this.apiKey}`, "user-agent": this.ua } });
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw new PluresError(d?.error?.message ?? `HTTP ${r.status}`, r.status, d?.error?.type ?? "api_error"); }
      return (await r.text()).split("\n").filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>);
    },
  };

  /**
   * Drift: when a rubric's grades or an answer intent's grades fall, Plures opens a case, the repo's
   * runner reads the code with the examples that got worse and opens a fix, and Plures checks the
   * fix brings quality back. npx plures drift fix does the reading in your repo.
   */
  drift = {
    list: (app: string) => this.req<{ object: "list"; data: DriftCase[] }>("GET", `/api/v1/apps/${encodeURIComponent(app)}/drift`),
    /** Runs the fix on GitHub through the repo's Plures workflow. */
    fix: (app: string, id: string) => this.req<{ object: "drift_fix"; case: string; status: string; session: string }>("POST", `/api/v1/apps/${encodeURIComponent(app)}/drift/${encodeURIComponent(id)}/fix`, {}),
    /** What got worse: graded examples, the change that started it, and the steps on the map. */
    packet: (app: string, id: string) => this.req<Record<string, unknown> & { case: string; label: string; session: string | null; kind: "rubric" | "answers" }>("GET", `/api/v1/apps/${encodeURIComponent(app)}/drift/${encodeURIComponent(id)}/packet`),
    /** After reading the code: the diagnosis, and the branch with the fix if there is one. Plures opens the pull request. */
    report: (app: string, id: string, p: { diagnosis: DriftDiagnosis; branch?: string | null } | { error: string }) =>
      this.req<{ object: "drift_fix"; case: string; status: string; pull_request?: string }>("POST", `/api/v1/apps/${encodeURIComponent(app)}/drift/${encodeURIComponent(id)}/report`, p),
  };

  /**
   * Your judgment graph: every decision people made for you, kept per account and mode. search
   * returns the closest past decisions and, when the case is settled, a suggestion. Free. To have
   * a task decided by precedent when it's settled, send it with use_precedent: true instead.
   */
  /**
   * An audit: up to 50 decisions your agent already made, graded so you see which were wrong.
   * The first one an account sends is free. Once it has finished you can send another, paid from
   * your credit when it is sent: $0.20 a decision, or $0.50 for a judgment audit. One at a time:
   * a second while one is running throws with code audit_in_progress, and one you cannot pay for
   * throws PaymentRequiredError. kind "check" (default) asks whether each call was right;
   * "judgment" asks whether a customer would be happy with it. The dashboard calls these the
   * accuracy audit and the quality audit. Rows are text: a quality audit with images, video or
   * audio is sent from the dashboard, and the API refuses a row with a media field. status starts as in_review; get()
   * returns every row's verdict once grading starts.
   */
  audits = {
    create: (p: { rows?: { input: string; decision: string }[]; csv?: string; kind?: "check" | "judgment"; about?: string; question?: string }) =>
      this.req<Audit>("POST", "/api/v1/audits", p),
    get: (id?: string) => this.req<Audit>("GET", id ? `/api/v1/audits/${encodeURIComponent(id)}` : "/api/v1/audits"),
  };

  precedents = {
    search: (p: { question: string; context?: string; category?: string; app?: string; options?: (string | Option)[]; limit?: number }) =>
      this.req<PrecedentSearch>("POST", "/api/v1/precedents", p),
  };

  /**
   * Is it working. The numbers from the Judgment graph page for this key's mode: precedent accuracy,
   * share answered by precedent, right the first time, standards false alarms, and the time and cost of
   * a decision, each for the last 30 days and the 30 before with how many decisions it rests on.
   * Also the account's precedent settings and any change Plures is suggesting. Free, and read
   * only: a person changes settings and answers suggestions.
   */
  scorecard = {
    get: (p: { app?: string } = {}) => this.req<Scorecard>("GET", `/api/v1/scorecard${p.app ? `?app=${encodeURIComponent(p.app)}` : ""}`),
  };

  /**
   * Standards: what a team wants its agents' work to look like. get() returns the rules in force and
   * recent examples for a category (plus those for all work); add guidance to your agent's
   * instructions. check() holds a draft up against them before a person sees it and says which
   * rules it breaks and why. Rules are written directly, or drafted by Plures from the team's notes
   * and approved by a team member first. Free. The same for test and live keys.
   * (Called Taste before 1.32; plures.taste still works.)
   */
  standards = {
    get: (p: { category?: string; examples?: number } = {}) => {
      const q = new URLSearchParams();
      if (p.category) q.set("category", p.category);
      if (p.examples != null) q.set("examples", String(p.examples));
      return this.req<Standards>("GET", `/api/v1/standards${q.size ? `?${q}` : ""}`);
    },
    /** bending: the rule_id that standards.bend told this work to break on purpose (reported as bent, not counted). */
    check: (p: { draft?: string; image_url?: string; category?: string; bending?: string }) => this.req<StandardsCheck>("POST", "/api/v1/standards/check", p),
    /** Before making a piece of work: follow the team's preferences, or break one on purpose as a test. Hard rules are never bent.
     *  metric: the number that decides the test (replies, click_rate...); left out, the team's verdicts decide. */
    bend: (p: { category: string; metric?: string }) => this.req<StandardsBend>("POST", "/api/v1/standards/bend", p),
    rules: {
      list: (p: { status?: StandardsRule["status"] | "all"; category?: string } = {}) => {
        const q = new URLSearchParams();
        if (p.status) q.set("status", p.status);
        if (p.category) q.set("category", p.category);
        return this.req<{ object: "list"; data: StandardsRule[] }>("GET", `/api/v1/standards/rules${q.size ? `?${q}` : ""}`);
      },
      /** In force at once. firmness left out: Plures decides from what the rule is about (money, facts, safety, the law: hard). */
      add: (p: { text: string; category?: string; firmness?: "hard" | "preference"; explore_rate?: number }) => this.req<StandardsRule>("POST", "/api/v1/standards/rules", p),
      /** Make a rule hard or a preference; explore_rate (0 to 0.5) is how often a preference is tested. Hard stops its test. */
      setFirmness: (id: string, p: { firmness: "hard" | "preference"; explore_rate?: number }) =>
        this.req<StandardsRule & { test: { status: string; verdict: string; follow: number; vary: number; winner: string | null } | null }>("PATCH", `/api/v1/standards/rules/${encodeURIComponent(id)}`, p),
      retire: (id: string) => this.req<StandardsRule>("DELETE", `/api/v1/standards/rules/${encodeURIComponent(id)}`),
    },
    examples: {
      list: (p: { category?: string; limit?: number } = {}) => {
        const q = new URLSearchParams();
        if (p.category) q.set("category", p.category);
        if (p.limit != null) q.set("limit", String(p.limit));
        return this.req<{ object: "list"; data: StandardsExample[] }>("GET", `/api/v1/standards/examples${q.size ? `?${q}` : ""}`);
      },
      /** Needs image_url (a public https image) or text. */
      add: (p: { verdict: "like" | "dislike"; image_url?: string; text?: string; note?: string; category?: string }) => this.req<StandardsExample>("POST", "/api/v1/standards/examples", p),
      remove: (id: string) => this.req<{ object: "standards_example"; id: string; deleted: true }>("DELETE", `/api/v1/standards/examples/${encodeURIComponent(id)}`),
    },
  };

  /**
   * Plures Learn: what people thought of your agent's work, kept so the agent improves. Free.
   * record() keeps one verdict (good, forgettable, redo, skip) with an optional 1 to 5 score and note;
   * put anything you measure (replies, refunds) in outcome, and tag an experiment's work with
   * outcome.experiment and outcome.arm. summary() is how each category was judged lately: read it
   * before your agent's next run.
   */
  feedback = {
    record: (p: { category: string; verdict: FeedbackVerdict; score?: number; note?: string; subject_id?: string; agent?: string; outcome?: Record<string, unknown> }) =>
      this.req<{ object: "feedback"; recorded: true }>("POST", "/api/v1/feedback", p),
    summary: (p: { category?: string; days?: number } = {}) => {
      const q = new URLSearchParams();
      if (p.category) q.set("category", p.category);
      if (p.days != null) q.set("days", String(p.days));
      return this.req<{ object: "list"; data: FeedbackSummary[] }>("GET", `/api/v1/feedback${q.size ? `?${q}` : ""}`);
    },
  };

  /**
   * Plures Learn: score 1 to 6 drafts the way your reviewers have judged past work in this category
   * (the feedback recorded above and your Standards rules). Show `best` to the person; when `torn` is
   * true, ask them to pick between the top two instead, since that answer teaches the most.
   */
  rank = (p: { category: string; candidates: { id: string; text: string }[]; context?: string }) => this.req<Ranking>("POST", "/api/v1/rank", p);

  /**
   * Plures Learn: controlled experiments. start() declares two to four arms (at most two experiments
   * run per category); tag each piece of work's feedback with outcome.experiment and outcome.arm.
   * list() compares the arms; a winner is called only once every arm has enough answers and the gap
   * is clear.
   */
  experiments = {
    start: (p: { category: string; name: string; arms: string[]; hypothesis?: string }) =>
      this.req<{ object: "experiment"; name: string; category: string; arms: string[]; status: string }>("POST", "/api/v1/experiments", p),
    list: (p: { category?: string } = {}) =>
      this.req<{ object: "list"; data: ExperimentReport[] }>("GET", `/api/v1/experiments${p.category ? `?category=${encodeURIComponent(p.category)}` : ""}`),
  };

  /**
   * @deprecated Taste is now Standards: use plures.standards, which has the same methods. This keeps
   * working and answers with the old object names ("taste", "taste_rule", ...).
   *
   * What a team wants its agents' work to look like. get() returns the rules in force and
   * recent examples for a category (plus those for all work); add guidance to your agent's
   * instructions. check() holds a draft up against them before a person sees it and says which
   * rules it breaks and why. Rules are written directly, or drafted by Plures from the team's notes
   * and approved by a team member first. Free. The same for test and live keys.
   */
  taste = {
    get: (p: { category?: string; examples?: number } = {}) => {
      const q = new URLSearchParams();
      if (p.category) q.set("category", p.category);
      if (p.examples != null) q.set("examples", String(p.examples));
      return this.req<Taste>("GET", `/api/v1/taste${q.size ? `?${q}` : ""}`);
    },
    check: (p: { draft?: string; image_url?: string; category?: string }) => this.req<TasteCheck>("POST", "/api/v1/taste/check", p),
    rules: {
      list: (p: { status?: TasteRule["status"] | "all"; category?: string } = {}) => {
        const q = new URLSearchParams();
        if (p.status) q.set("status", p.status);
        if (p.category) q.set("category", p.category);
        return this.req<{ object: "list"; data: TasteRule[] }>("GET", `/api/v1/taste/rules${q.size ? `?${q}` : ""}`);
      },
      /** In force at once. */
      add: (p: { text: string; category?: string }) => this.req<TasteRule>("POST", "/api/v1/taste/rules", p),
      retire: (id: string) => this.req<TasteRule>("DELETE", `/api/v1/taste/rules/${encodeURIComponent(id)}`),
    },
    examples: {
      list: (p: { category?: string; limit?: number } = {}) => {
        const q = new URLSearchParams();
        if (p.category) q.set("category", p.category);
        if (p.limit != null) q.set("limit", String(p.limit));
        return this.req<{ object: "list"; data: TasteExample[] }>("GET", `/api/v1/taste/examples${q.size ? `?${q}` : ""}`);
      },
      /** Needs image_url (a public https image) or text. */
      add: (p: { verdict: "like" | "dislike"; image_url?: string; text?: string; note?: string; category?: string }) => this.req<TasteExample>("POST", "/api/v1/taste/examples", p),
      remove: (id: string) => this.req<{ object: "taste_example"; id: string; deleted: true }>("DELETE", `/api/v1/taste/examples/${encodeURIComponent(id)}`),
    },
  };

  /** Your prepaid credit. A live task that could cost more than available_cents is refused with a 402 insufficient_credits error. */
  balance = () => this.req<Balance>("GET", "/api/v1/balance");

  /**
   * Plures Pulse, our LLM as a judge, decides a judgment call the way your team would: approve,
   * edit (with the corrected amount), reject or ask_person. It reads your written policy (if you
   * send it), your team's closest past decisions, your playbook and the rules it learned from them.
   * Call it right before your agent acts. When `unsure` is true, send the case to people with
   * verify() or judge(); their answer teaches Pulse. Answers in about three seconds. $0.03 per live
   * decision after your first 500; free with a test key.
   */
  pulse(params: AskPulse): Promise<PulseDecision> {
    return this.req<PulseDecision>("POST", "/api/v1/pulse", params);
  }

  /**
   * Runs a check from your app's map and waits for the decision. Send the data by name; the check
   * saved on Plures supplies the question, options, guidance, which fields people see (the rest
   * never leave Plures), who decides, how often and what happens on a timeout. Any of those can be
   * overridden for this call. `answer` is the option to act on: what people chose, the first option
   * when the check wasn't needed (a sample or a condition) or timed out set to go ahead, and null
   * when it timed out set to hold.
   */
  async check(id: string, data: Record<string, unknown> = {}, overrides: CheckOverrides = {}, opts: { timeoutMs?: number; idempotencyKey?: string } = {}): Promise<CheckResult> {
    const t = await this.req<Task & CheckExtra>("POST", `/api/v1/checks/${encodeURIComponent(id)}`, { data, ...overrides }, opts.idempotencyKey ? { "idempotency-key": opts.idempotencyKey } : {});
    const final = t.status === "pending" ? await this.tasks.waitFor(t.id, { timeoutMs: opts.timeoutMs }) : t;
    const opt = (k: string | null | undefined) => final.options.find((o) => o.id === k)?.label ?? k ?? null;
    const first = final.options[0]?.label ?? null;
    const timedOut = final.status === "expired" || final.status === "pending";
    const answer = final.status === "completed" ? opt(final.result?.answer) : final.status === "skipped" ? first : timedOut && t.on_timeout === "proceed" ? first : null;
    return { ...final, check: t.check, on_timeout: t.on_timeout, kept_private: t.kept_private ?? [], skipped_because: t.skipped_because ?? null,
      answer, checked: final.status !== "skipped", timed_out: timedOut };
  }

  /** Creates a task and waits for people to answer it. */
  async verify(params: CreateTask, opts: { timeoutMs?: number; idempotencyKey?: string } = {}) {
    const t = await this.tasks.create(params, { idempotencyKey: opts.idempotencyKey });
    return t.status === "pending" ? this.tasks.waitFor(t.id, { timeoutMs: opts.timeoutMs }) : t;
  }

  /**
   * Asks a panel for their judgment and waits: no fixed right answer. Defaults to format "accept"
   * (yes, changes, no). The result has contested, reasons, and mean and spread for "rate".
   * For an A or B comparison: judge({ format: "compare", question, compare: { a, b } }).
   */
  judge(params: Omit<CreateTask, "kind">, opts: { timeoutMs?: number; idempotencyKey?: string } = {}) {
    return this.verify({ ...params, kind: "judgment" }, opts);
  }

  /**
   * Coming soon (test keys now; live keys get an error). One top rated verified person approves or rejects, after a fresh Face ID,
   * fingerprint or Touch ID check, and says why. Waits for it. result.signoff has who signed.
   */
  signoff(params: Omit<CreateTask, "kind" | "format" | "options" | "verifiers">, opts: { timeoutMs?: number; idempotencyKey?: string } = {}) {
    return this.verify({ ...params, kind: "judgment", format: "signoff" }, opts);
  }

  /**
   * Checks the Plures-Signature header on a webhook and returns the parsed event.
   * Pass the raw request body exactly as received. Throws if the signature is wrong
   * or older than toleranceSec.
   */
  static async verifyWebhook(rawBody: string, signatureHeader: string | null, secret: string, toleranceSec = 300): Promise<WebhookEvent> {
    const parts = Object.fromEntries((signatureHeader ?? "").split(",").map((p) => p.split("=", 2) as [string, string]));
    const t = Number(parts.t);
    if (!t || !parts.v1) throw new Error("Missing Plures-Signature header");
    if (Math.abs(Date.now() / 1000 - t) > toleranceSec) throw new Error("Webhook timestamp is too old");
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${rawBody}`)));
    const expected = Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
    if (!timingSafeEqual(expected, parts.v1)) throw new Error("Webhook signature does not match");
    return JSON.parse(rawBody) as WebhookEvent;
  }
}

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default Plures;
