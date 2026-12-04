import { useEffect, useRef, useState } from "react";
import { AssessmentPrototype } from "./AssessmentPrototype";
import { VocabularyAssessmentPrototype } from "./VocabularyAssessmentPrototype";
import { UnsupportedAssessmentPrototype } from "./UnsupportedAssessmentPrototype";
import { OnboardingPrototype } from "./OnboardingPrototype";
import type { OnboardingProfile } from "./OnboardingPrototype";
import { emptyProgress, starterActivities } from "./PracticePrototype";
import type { PracticeTarget, SampleProgress } from "./PracticePrototype";
import { LearningPathPage, KnowledgeBasePage, PracticePage, ProgressPage, TutorPage, SettingsPage, previewStates, withoutProgram } from "./WorkspacePages";
import type { Preview } from "./WorkspacePages";
import { BookOpen, CalendarDays, Check, ChevronDown, ClipboardCheck, Clock3, LayoutDashboard, Menu, MessageSquare, Play, RefreshCw, Settings, Sparkles, UserRound, X, Route, Zap, ChartNoAxesCombined, Headphones } from "lucide-react";
type Page = "Overview" | "Learning Path" | "Knowledge Base" | "Practice" | "Assessments" | "Progress" | "AI Tutor" | "Settings";
type Language = "English" | "Spanish" | "Irish" | "Polish" | "German" | "";
type Mode = "quick" | "full" | "skill" | "manual" | "scratch";
const card = "rounded-xl border border-[#e6e6e3] bg-white";
const muted = "text-[#777773]";
const btn = "inline-flex min-h-9 items-center justify-center gap-2 rounded-md bg-[#292929] px-3.5 py-2 text-[12px] font-semibold text-white hover:bg-black focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40";
const outline = "inline-flex min-h-9 items-center justify-center gap-2 rounded-md border border-[#e6e6e3] bg-white px-3.5 py-2 text-[12px] font-medium hover:bg-[#f5f5f3] focus-visible:outline-2 focus-visible:outline-offset-2";
const nav: {
  page: Page;
  icon: typeof LayoutDashboard;
}[] = [{
  page: "Overview",
  icon: LayoutDashboard
}, {
  page: "Learning Path",
  icon: Route
}, {
  page: "Knowledge Base",
  icon: BookOpen
}, {
  page: "Practice",
  icon: Zap
}, {
  page: "Assessments",
  icon: ClipboardCheck
}, {
  page: "Progress",
  icon: ChartNoAxesCombined
}, {
  page: "AI Tutor",
  icon: MessageSquare
}, {
  page: "Settings",
  icon: Settings
}];
const conceptSkills = [["Grammar", "B1", 2], ["Vocabulary", "B1", 2], ["Reading", "B2", 1], ["Listening", "A2", 1], ["Speaking", "Not assessed", 0], ["Writing", "Insufficient evidence", 0], ["Pronunciation", "Not assessed", 0]] as const;
function Metric({
  icon: Icon,
  label,
  value,
  unit,
  kind,
  pct,
  green
}: {
  icon: typeof Clock3;
  label: string;
  value: string;
  unit: string;
  kind: string;
  pct: number;
  green?: boolean;
}) {
  return <div className={card + " min-h-[128px] p-4"}>
    <p className={"flex items-center gap-1.5 text-[11px] " + muted}><Icon size={13} />{label}</p>
    <div className="mt-2"><b className="text-[21px]">{value}</b><span className={"ml-1 text-[11px] " + muted}>{unit}</span></div>
    <div className="mt-2 h-[4px] overflow-hidden rounded-full bg-[#ededeb]"><div className={"h-full " + (green ? "bg-[#299141]" : "bg-[#5069ee]")} style={{
        width: String(pct) + "%"
      }} /></div>
    <p className={"mt-1.5 text-[11px] " + muted}>{kind}</p>
  </div>;
}
function Overview({
  language,
  preview,
  go,
  concept,
  done,
  openActivity,
  progress,
  profile
}: {
  language: Language;
  preview: Preview;
  go: (page: Page) => void;
  concept: boolean;
  done: boolean;
  openActivity: (target: PracticeTarget) => void;
  progress: SampleProgress;
  profile?: OnboardingProfile;
}) {
  const [minutes, setMinutes] = useState(30);
  const [customizing, setCustomizing] = useState(false);
  const title = concept ? "Talking about past experiences" : language === "Spanish" ? "Ser and estar" : language === "German" ? "Verb sein" : "The verb to be: am, is, are";
  const nextActivity = concept ? "Learn Present Perfect" : starterActivities(language).find(name => !progress.completedExercises.includes(name));
  const goal = concept ? "Practise the difference between Past Simple and Present Perfect, review previous mistakes, and complete a short listening activity." : language === "Spanish" ? "Say who you are and where you are from using ser and estar." : language === "German" ? "Introduce yourself and describe simple states using sein." : "Say who you are, where you are from and how old you are, and ask other people the same questions.";
  const plan = concept ? [{
    type: "Review · 5 min",
    title: "Review previous mistakes",
    note: "Objective: Irregular verbs, 3 errors",
    status: "Completed",
    icon: RefreshCw
  }, {
    type: "Grammar · 10 min",
    title: "Learn Present Perfect",
    note: "Objective: Past experiences",
    status: done ? "Completed" : "In progress",
    icon: BookOpen
  }, {
    type: "Listening · 10 min",
    title: "Listening comprehension",
    note: "Objective: Travel stories, A2–B1",
    status: done ? "Completed" : "Not started",
    icon: Headphones
  }, {
    type: "Speaking · 5 min",
    title: "Speaking practice",
    note: "Objective: Describe past experiences",
    status: done ? "Completed" : "Not started",
    icon: MessageSquare
  }] : [{
    type: "Grammar",
    title,
    note: "Objective: " + goal,
    status: "Not started",
    icon: BookOpen
  }];
  const skillRows: ReadonlyArray<readonly [string, string, number]> = concept ? conceptSkills : [["Grammar", "0 / 4 topics", 0], ["Vocabulary", "Outside this program", 0], ["Reading", "0 / 1 topics", 0], ["Listening", "Outside this program", 0], ["Speaking", "Outside this program", 0], ["Writing", "0 / 1 topics", 0], ["Pronunciation", "Not assessed", 0]];
  return <div className="grid items-start gap-6 lg:grid-cols-2">
    <div className="flex min-w-0 flex-col gap-6">
      <section className={card + " p-6"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={"text-[11px] font-semibold tracking-[0.04em] " + muted}>{preview === "unavailable" ? "LAST KNOWN PLAN · SAMPLE" : done ? "PLAN COMPLETED" : concept ? "CONTINUE LEARNING · RESUME FROM LAST SESSION" : "CONTINUE LEARNING"}</span>
          <span className="rounded-full bg-[#eef1ff] px-2.5 py-0.5 text-[11px] font-medium text-[#4e69eb]">{concept ? "Learning · Intermediate path" : "Program · A1"}</span>
        </div>
        <h2 className="mt-5 text-[22px] font-semibold tracking-tight">{title}</h2>
        <p className={"mt-2 text-[13px] leading-[1.5] " + muted}>{goal}</p>
        <div className={"mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[12px] " + muted}>
          <span><b className="text-[#333]">Next activity</b> · {nextActivity || "All sample activities complete"}</span>
          <span><b className="text-[#333]">{concept ? "4" : "1"}</b> activities</span>
          <span><b className="text-[#333]">{minutes}</b> minutes</span>
        </div>
        <div className="mt-4 rounded-md bg-[#f2f2f3] px-3 py-3 text-[12px] leading-[1.45]">
          <b>{concept ? "Why this session?" : "Why this plan?"}</b>{" "}
          {concept ? "Your last session ended on Present Perfect, and 3 irregular-verb errors from this week are due for review." : "Your next topic is " + title + "."}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button className={btn} disabled={!done && preview !== "unavailable" && !nextActivity} onClick={() => preview === "unavailable" ? go("Learning Path") : openActivity(done ? { mode: "review", title: language === "English" ? "Past Simple: irregular verbs" : title } : { mode: "program", title: nextActivity! })}><Play size={13} fill="currentColor" />{preview === "unavailable" ? "View last plan" : done ? "Start extra practice" : concept ? "Start learning" : "Continue learning"}</button>
          {concept && <button className={outline} onClick={() => setCustomizing(!customizing)}>Customize session</button>}
          <div className="ml-auto flex rounded-md bg-[#f3f3f3] p-1" role="group" aria-label="Session length">
            {[15, 30, 45, 60].map(value => <button key={value} onClick={() => setMinutes(value)} className={"rounded px-2.5 py-1 text-[11px] " + (minutes === value ? "bg-white font-semibold shadow-sm" : "")}>{value}m</button>)}
          </div>
        </div>
        {customizing && <p className={"mt-3 text-[11px] " + muted}>Session length: {minutes} minutes. This preview does not change your real program.</p>}
      </section>
      <section aria-label="Learning summary" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Metric icon={Clock3} label="Weekly study time" value={concept ? "2h 15m" : "0m"} unit={profile ? `/ ${profile.weekly}` : concept ? "/ 5h" : "/ 3h"} kind="Learning activity" pct={concept ? 45 : 0} />
        <Metric icon={RefreshCw} label="Review due" value={concept ? "8" : "0"} unit="topics" kind="Learning activity" pct={concept ? 39 : 0} />
        <Metric icon={Check} label="Mastered topics" value={concept ? "24" : "0"} unit="items" kind="Knowledge mastery" pct={concept ? 60 : 0} green />
        <Metric icon={CalendarDays} label="Learning consistency" value={concept ? "5" : "0"} unit="active days" kind="Learning activity" pct={concept ? 70 : 0} />
      </section>
      <section className={card}>
        <div className="flex items-center justify-between border-b border-[#e8e8e8] px-5 py-4">
          <div><h2 className="text-[15px] font-semibold">Today's learning plan</h2><p className={"text-[11px] " + muted}>{done ? "4 of 4 completed · 30 min planned" : concept ? "1 of 4 completed · 30 min planned" : "0 of 6 program topics completed"}</p></div>
          <button className="text-[11px] underline" onClick={() => go("Learning Path")}>Edit plan</button>
        </div>
        <ol className="space-y-1.5 p-2">{plan.map((row, i) => <li key={row.title} className={"flex flex-wrap items-center gap-3 rounded-md px-3 py-3 " + (concept && !done && i === 1 ? "bg-[#f3f3f3]" : "")}>
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-[#f4f4f4]"><row.icon size={15} /></span>
          <div className="min-w-[180px] flex-1"><p className={"text-[11px] " + muted}>{row.type}</p><p className={"text-[13px] font-medium " + (row.status === "Completed" ? "line-through" : "")}>{row.title}</p><p className={"text-[11px] " + muted}>{row.note}</p></div>
          <span className={"rounded-full px-2 py-0.5 text-[11px] " + (row.status === "Completed" ? "bg-[#eaf7ec] text-[#24833b]" : row.status === "In progress" ? "bg-[#edf2ff] text-[#4668ee]" : "bg-[#f3f3f3] text-[#777]")}>{row.status}</span>
          <button className={outline + " min-h-8 px-2.5"} onClick={() => go("Learning Path")}>Open</button>
        </li>)}</ol>
      </section>
    </div>
    <div className="flex min-w-0 flex-col gap-6">
      <section className={card + " px-5 py-4"}>
        <div className="flex items-start justify-between"><div><h2 className="text-[15px] font-semibold">Language skills</h2><p className={"text-[11px] " + muted}>{concept ? "Based on assessment evidence" : "Completed topics by skill"}</p></div><button className="text-[11px] underline" onClick={() => go(concept ? "Progress" : "Assessments")}>{concept ? "Skill analytics" : "Assess skills"}</button></div>
        <ul className="mt-2">{skillRows.map(([skill, result, bars]) => <li key={skill} className="flex items-center justify-between gap-3 border-t border-[#e6e6e6] py-2.5 text-[13px]">
          <b className="font-medium">{skill}</b>
          <span className="flex items-center gap-3"><span className="flex gap-0.5" aria-hidden="true">{[0, 1, 2].map(i => <i key={i} className={"block h-1 w-3 rounded-full " + (i < bars ? "bg-[#318949]" : "bg-[#dfe0e3]")} />)}</span><span className={bars ? "min-w-[90px] text-right text-[11px] font-semibold" : "min-w-[90px] text-right text-[11px] " + muted}>{result}</span></span>
        </li>)}</ul>
        <p className={"mt-2 text-[11px] " + muted}>{concept ? "Illustrative confidence bars. Unassessed skills have no estimate." : "Skill estimates require assessment or enough practice."}</p>
      </section>
      <section className={card + " px-5 py-4"}>
        <div className="flex items-center justify-between"><h2 className="text-[15px] font-semibold">Review queue</h2>{concept && <button className={outline + " min-h-8"} onClick={() => openActivity({ mode: "review", title: "Past Simple: irregular verbs" })}>Start review</button>}</div>
        {concept ? <div className="mt-2">{[["Past Simple: irregular verbs", "3 repeated mistakes", "Last practised 6 days ago · ~5 min", "Overdue"], ["Articles: a, an, the", "Scheduled interval reached", "Last practised 9 days ago · ~4 min", "Due today"], ["Present Simple: third-person singular", "Low accuracy last attempt", "Last practised 12 days ago · ~3 min", "Due today"]].map(([title, reason, last, status]) => <div key={title} className="flex items-start justify-between gap-3 border-t border-[#e6e6e6] py-3.5"><div><p className="text-[12px] font-medium">{title}</p><p className={"text-[11px] " + muted}>{reason}</p><p className={"text-[11px] " + muted}>{last}</p></div><span className="whitespace-nowrap rounded-full bg-[#fff8e9] px-2 py-0.5 text-[10px] text-[#b56417]">{status}</span></div>)}</div> : <p className={"mt-4 text-[12px] " + muted}>You're up to date with your reviews.</p>}
      </section>
      <section className={card + " px-5 py-4"}>
        <h2 className="flex items-center gap-2 text-[15px] font-semibold"><Sparkles size={15} />Learning insights</h2>
        {concept ? <div className="mt-3 space-y-3">
          <div className="rounded-md bg-[#f3f3f3] p-3"><p className="text-[12px]">Your reading comprehension is improving, but you need more listening practice.</p><p className={"mt-1 text-[11px] " + muted}>Evidence: Reading 3 of last 4 texts above 80%; 1 listening activity this week.</p><button className="mt-1 text-[11px] underline" onClick={() => go("Learning Path")}>Add listening to plan</button></div>
          <div className="rounded-md bg-[#f3f3f3] p-3"><p className="text-[12px]">You have repeatedly made mistakes with irregular verb forms. Additional practice has been added to your learning plan.</p><p className={"mt-1 text-[11px] " + muted}>Evidence: 3 errors in the last 5 sessions.</p><button className="mt-1 text-[11px] underline" onClick={() => go("Progress")}>View mistakes</button></div>
        </div> : <p className={"mt-4 text-[12px] " + muted}>No insights yet.</p>}
      </section>
    </div>
  </div>;
}
function NewLearnerOverview({
  language,
  go,
  begin,
  profile,
  unfinished = false
}: {
  language: Language;
  go: (page: Page) => void;
  begin: (mode: Mode) => void;
  profile?: OnboardingProfile;
  unfinished?: boolean;
}) {
  const starts = [{
    title: "Start from scratch",
    description: "Begin with the fundamentals of " + language + ".",
    icon: Play,
    mode: "scratch" as Mode,
    available: true
  }, {
    title: "Select a starting point",
    description: "Pick an approximate level. You can change it later.",
    icon: BookOpen,
    mode: "manual" as Mode,
    available: true
  }, {
    title: "Take adaptive assessment",
    description: "Short and optional. Stop at any time.",
    icon: ClipboardCheck,
    mode: "quick" as Mode,
    available: language === "English" || language === "Spanish"
  }];
  const skills = ["Grammar", "Vocabulary", "Reading", "Listening", "Speaking", "Writing", "Pronunciation"];
  return <div className="grid items-start gap-6 lg:grid-cols-2">
    <div className="flex min-w-0 flex-col gap-6">
      <section className={card + " p-6"}>
        <p className={"text-[11px] font-semibold uppercase tracking-[0.04em] " + muted}>{unfinished ? "Assessment in progress" : `Get started with ${language}`}</p>
        <h2 className="mt-1.5 text-[20px] font-semibold">{unfinished ? "Resume your Quick grammar screening" : "Choose where to begin"}</h2>
        <p className={"mt-1 max-w-[560px] text-[13px] leading-[1.5] " + muted}>{unfinished ? "Your sample assessment is unfinished. Continue from the paused question; a result and learning path appear only after completion." : "You can start learning right away. Skill estimates appear after enough practice or an assessment."}</p>
        {unfinished ? <button className={btn + " mt-5"} onClick={() => go("Assessments")}>Resume assessment</button> : <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {starts.map(start => <button key={start.title} type="button" disabled={!start.available} onClick={() => begin(start.mode)} className={card + " flex min-h-[126px] flex-col items-start gap-1.5 p-4 text-left transition hover:bg-[#f5f5f3] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"}>
            <start.icon size={18} aria-hidden="true" />
            <b className="text-[13px] leading-[1.3]">{start.title}</b>
            <span className={"text-[12px] leading-[1.35] " + muted}>{start.available ? start.description : "Assessment is not available for this language yet."}</span>
          </button>)}
        </div>}
      </section>
      <section aria-label="Learning activity summary" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Metric icon={Clock3} label="Weekly study time" value="–" unit="" kind="No data yet" pct={0} />
        <Metric icon={RefreshCw} label="Review due" value="–" unit="" kind="No data yet" pct={0} />
        <Metric icon={Check} label="Mastered topics" value="–" unit="" kind="No data yet" pct={0} green />
        <Metric icon={CalendarDays} label="Learning consistency" value="–" unit="" kind="No data yet" pct={0} />
      </section>
      <section className={card}>
        <div className="flex items-center justify-between border-b border-[#e8e8e8] px-5 py-4">
          <div><h2 className="text-[15px] font-semibold">Today's learning plan</h2><p className={"text-[11px] " + muted}>Not created yet</p></div>
          <button className="text-[11px] underline" onClick={() => go("Learning Path")}>Edit plan</button>
        </div>
        <div className={"px-6 py-9 text-center text-[13px] " + muted}>Your plan is created after your first session or assessment.</div>
      </section>
      <section className={card + " px-5 py-4"}>
        <div className="flex items-start justify-between gap-3">
          <div><h2 className="text-[15px] font-semibold">Weekly activity</h2><p className={"text-[11px] " + muted}>Study time, not proficiency</p></div>
          <div className="text-right"><b className="text-[18px]">0m</b><span className={"text-[12px] " + muted}> / {profile?.weekly || "5h"}</span><p className={"text-[11px] " + muted}>No activity yet</p></div>
        </div>
        <div className="mt-5 flex h-[130px] items-end gap-3 border-b border-[#e6e6e6]" role="img" aria-label="No daily study minutes this week">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(day => <div key={day} className="flex-1 border-b-2 border-[#e5e5e5]" />)}</div>
        <div className="mt-1.5 flex gap-3">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(day => <span key={day} className={"flex-1 text-center text-[11px] " + muted}>{day}</span>)}</div>
      </section>
    </div>
    <div className="flex min-w-0 flex-col gap-6">
      <section className={card + " px-5 py-4"}>
        <div className="flex items-start justify-between"><div><h2 className="text-[15px] font-semibold">Language skills</h2><p className={"text-[11px] " + muted}>Based on assessment evidence</p></div><button className="text-[11px] underline" onClick={() => go("Progress")}>Skill analytics</button></div>
        <ul className="mt-2">{skills.map(skill => <li key={skill} className="flex items-center justify-between gap-3 border-t border-[#e6e6e6] py-2.5 text-[13px]">
          <b className="font-medium">{skill}</b>
          <span className="flex items-center gap-3"><span className="flex gap-0.5" aria-hidden="true">{[0, 1, 2].map(i => <i key={i} className="block h-1 w-3 rounded-full bg-[#dfe0e3]" />)}</span><span className={"min-w-[90px] text-right text-[11px] " + muted}>Not assessed</span></span>
        </li>)}</ul>
        <p className={"mt-2 text-[11px] " + muted}>Bars show assessment confidence. Unassessed skills have no estimate.</p>
      </section>
      <section className={card + " px-5 py-4"}>
        <div className="flex items-center justify-between"><h2 className="text-[15px] font-semibold">Review queue</h2><button className={outline + " min-h-8"} disabled title="Nothing to review yet">Start review</button></div>
        <p className={"mt-4 text-[12px] " + muted}>Nothing to review yet. Items appear as you practise.</p>
      </section>
      <section className={card + " px-5 py-4"}>
        <h2 className="flex items-center gap-2 text-[15px] font-semibold"><Sparkles size={15} />Learning insights</h2>
        <p className={"mt-4 text-[12px] " + muted}>Insights appear after a few completed activities.</p>
      </section>
    </div>
  </div>;
}
function SetupPreviewOverview({ preview, go }: { preview: Preview; go: (page: Page) => void }) {
  const vocabulary = preview === "vocabulary";
  const title = vocabulary ? "Explore the vocabulary sample" : preview === "ready" ? "Your starting point is ready" : preview === "generating" ? "Your learning path is being built" : "Your learning path could not be created";
  const detail = vocabulary ? "This design-only assessment shows English vocabulary with Russian prompts. It does not create a learning path or establish a level." : preview === "ready" ? "Your sample starting point is ready. Create a learning path to see its modules and activities." : preview === "generating" ? "This is a sample build. No modules or progress appear until a path is created." : "Your sample starting point and preferences are kept. Open Learning Path to retry.";
  return <section className={`${card} max-w-[760px] p-5 sm:p-6`}><h2 className="text-[22px] font-semibold">{title}</h2><p className={`mt-2 text-[13px] leading-relaxed ${muted}`}>{detail}</p><button className={`${btn} mt-5 min-h-11`} onClick={() => go(vocabulary ? "Assessments" : "Learning Path")}>{vocabulary ? "Open vocabulary sample" : "Open Learning Path"}</button></section>;
}

function UnsupportedPreviewOverview({ go }: { go: (page: Page) => void }) {
  return <section className={`${card} max-w-[760px] p-5 sm:p-6`}><h2 className="text-[22px] font-semibold">Assessment unavailable in this version</h2><p className={`mt-2 text-[13px] leading-relaxed ${muted}`}>You can return to the assessment message to try again.</p><button className={`${btn} mt-5 min-h-11`} onClick={() => go("Assessments")}>View assessment message</button></section>;
}

function UnreviewedLanguagePreview({ language, page }: { language: Language; page: Page }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [language, page]);
  const assessment = page === "Assessments";
  return <section className={`${card} max-w-[760px] space-y-3 p-5 sm:p-6`}>
    <h2 ref={heading} tabIndex={-1} className="text-[22px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-4">{assessment ? "AI-generated placement test" : `${language} content is not shown in this preview`}</h2>
    <p className={`text-[13px] leading-relaxed ${muted}`}>{assessment ? "Quick grammar screening is not available for this language. During setup, the application can start an AI-generated placement test if an AI provider is connected." : `This design preview has no reviewed ${language} lesson or progress examples. Other profiles and their history remain separate.`}</p>
    <p className={`text-[12px] ${muted}`}>Design preview only · No assessment, lesson or learner result is created here.</p>
  </section>;
}

function readPreviewData<T>(key: string, fallback: T): T {
  try { const value = JSON.parse(localStorage.getItem(key) || "null"); return value === null ? fallback : value; } catch { return fallback; }
}

export const LearningOverviewAssessmentCenter = () => {
  const [page, setPage] = useState<Page>("Overview");
  const [language, setLanguage] = useState<Language>(() => {
    const saved = readPreviewData<Language>("learning.preview.language.v1", "English");
    return ["", "English", "Spanish", "Irish", "Polish", "German"].includes(saved) ? saved : "English";
  });
  const [menu, setMenu] = useState(false);
  const [preview, setPreview] = useState<Preview>(() => {
    const saved = readPreviewData<Preview>("learning.preview.state.v1", "concept");
    return previewStates.some(state => state.value === saved) ? saved : "concept";
  });
  const [startMode, setStartMode] = useState<Mode>("quick");
  const [assessmentLaunch, setAssessmentLaunch] = useState(0);
  const [directStart, setDirectStart] = useState(false);
  const [profiles, setProfiles] = useState<Record<string, OnboardingProfile>>(() => readPreviewData("learning.preview.profiles.v1", {}));
  const [progressByLanguage, setProgressByLanguage] = useState<Record<string, SampleProgress>>(() => readPreviewData("learning.preview.progress.v1", {}));
  const [practiceTarget, setPracticeTarget] = useState<PracticeTarget | null>(null);
  const [practiceLaunch, setPracticeLaunch] = useState(0);
  const [aiConnected, setAiConnected] = useState(false);
  const [returnToAction, setReturnToAction] = useState(false);
  const [resumeAfterSettings, setResumeAfterSettings] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeMenuButton = useRef<HTMLButtonElement>(null);
  const menuPanel = useRef<HTMLElement>(null);
  const pageHeading = useRef<HTMLHeadingElement>(null);
  const profile = profiles[language];
  const progress = progressByLanguage[language] || emptyProgress();
  useEffect(() => { localStorage.setItem("learning.preview.language.v1", JSON.stringify(language)); }, [language]);
  useEffect(() => { localStorage.setItem("learning.preview.state.v1", JSON.stringify(preview)); }, [preview]);
  useEffect(() => { localStorage.setItem("learning.preview.profiles.v1", JSON.stringify(profiles)); }, [profiles]);
  useEffect(() => { localStorage.setItem("learning.preview.progress.v1", JSON.stringify(progressByLanguage)); }, [progressByLanguage]);
  const closeMenu = () => {
    setMenu(false);
    requestAnimationFrame(() => menuButton.current?.focus());
  };
  useEffect(() => {
    if (!menu) return;
    closeMenuButton.current?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); closeMenu(); return; }
      if (event.key !== "Tab") return;
      const controls = [...(menuPanel.current?.querySelectorAll<HTMLElement>('button:not([disabled]), select:not([disabled]), a[href], input:not([disabled])') || [])];
      if (!controls.length) return;
      if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls[controls.length - 1].focus(); }
      else if (!event.shiftKey && document.activeElement === controls[controls.length - 1]) { event.preventDefault(); controls[0].focus(); }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [menu]);
  const go = (next: Page) => {
    setPage(next);
    setMenu(false);
  };
  const concept = (preview === "concept" || preview === "due") && language === "English";
  const noLanguageSample = language === "Irish" || language === "Polish";
  const begin = (mode: Mode, direct = mode !== "manual") => {
    setStartMode(mode);
    setDirectStart(direct);
    setAssessmentLaunch(value => value + 1);
    go("Assessments");
  };
  const openActivity = (target: PracticeTarget) => {
    setPracticeTarget(target);
    setPracticeLaunch(value => value + 1);
    go("Practice");
  };
  const recordAttempt = (target: PracticeTarget, correct: boolean) => {
    if (target.mode === "free") return;
    setProgressByLanguage(current => {
      const old = current[language] || emptyProgress();
      const add = (values: string[], value: string) => values.includes(value) ? values : [...values, value];
      return { ...current, [language]: { ...old, trackedItems: add(old.trackedItems, target.title), completedExercises: correct && target.mode === "program" ? add(old.completedExercises, target.title) : old.completedExercises, evidenceTotal: old.evidenceTotal + 1, evidenceTimes: [...(old.evidenceTimes || []), new Date().toISOString()], resolvedReviews: correct && target.mode === "review" ? add(old.resolvedReviews, target.title) : old.resolvedReviews } };
    });
  };
  const startNewPlan = () => {
    setPreview("new");
    begin("quick", false);
  };
  const stateNotice: Partial<Record<Preview, { title: string; detail: string; action: string; destination: Page }>> = {
    unfinished: { title: "Assessment in progress", detail: "Sample state for a paused Quick grammar screening. Saved answers can be resumed in the application.", action: "Resume assessment", destination: "Assessments" },
    due: { title: "Reviews due", detail: "This preview shows a sample review queue. A real due item opens tracked review in the application.", action: "Open reviews", destination: "Practice" },
    insufficient: { title: "Not enough progress data yet", detail: "Skill levels and trends remain unknown until the application has enough evidence.", action: "See progress", destination: "Progress" },
    unavailable: { title: "Learning service unavailable", detail: "Keep the current language and activity visible, then retry when the service returns.", action: "Return to Overview", destination: "Overview" },
    ready: { title: "Ready to create a path", detail: "This sample has a starting point but no learning path yet.", action: "Open Learning Path", destination: "Learning Path" },
    generating: { title: "Learning path in progress", detail: "The build shown here is a preview; no program exists until it succeeds.", action: "Open Learning Path", destination: "Learning Path" },
    genfail: { title: "Learning path creation failed", detail: "The sample starting point is retained. Open Learning Path to retry.", action: "Open Learning Path", destination: "Learning Path" },
    vocabulary: { title: "Vocabulary assessment · design only", detail: "An English vocabulary sample with Russian explanations; this flow is not available in the application.", action: "Open assessment", destination: "Assessments" }
  };
  const notice = stateNotice[preview];
  return <div className="min-h-screen bg-[#f8f8f7] text-[#282828]" style={{
    fontFamily: "Geist, Inter, system-ui, sans-serif"
  }}>
    <div className="flex min-h-screen">
      <aside id="learning-menu" ref={menuPanel} role={menu ? "dialog" : undefined} aria-modal={menu ? true : undefined} aria-label={menu ? "Learning menu" : undefined} className={(menu ? "flex " : "hidden ") + "fixed inset-y-0 left-0 z-30 w-[232px] flex-col border-r border-[#e7e7e5] bg-white px-4 py-5 md:sticky md:top-0 md:flex md:h-screen"}>
        <div className="mb-5 flex items-center gap-2.5 px-2"><span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#161616] text-[14px] font-bold text-white">l</span><b className="text-[14px]">learning</b><button ref={closeMenuButton} className="ml-auto md:hidden" aria-label="Close menu" onClick={closeMenu}><X size={18} /></button></div>
        <div className="relative mb-3 rounded-lg border border-[#e7e7e5] px-2 py-2"><div className="flex items-center gap-2"><span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#f3f3f1] text-[10px] font-semibold">{language ? language.slice(0, 2).toUpperCase() : "+"}</span><span className="min-w-0 flex-1"><b className="block text-[12px]">{language || "Add language"}</b><span className={"block text-[10px] " + muted}>{language ? "AI teacher" : "No profile"}</span></span><ChevronDown size={13} /></div><label className="sr-only" htmlFor="language-select">Learning language</label><select id="language-select" className="absolute inset-0 h-full w-full cursor-pointer opacity-0" value={language} onChange={event => {
            setLanguage(event.target.value as Language);
            go("Overview");
          }}><option value="">No language profile</option><option>English</option><option>Spanish</option><option>Irish</option><option>Polish</option><option value="German">German · existing profile</option></select></div>
        <nav aria-label="Learning navigation" className="space-y-0.5">{nav.map(({
            page: item,
            icon: Icon
          }) => <button key={item} onClick={() => { if (item === "Practice") { setPracticeTarget(null); setPracticeLaunch(value => value + 1); } if (item === "Assessments") setDirectStart(false); go(item); }} aria-current={page === item ? "page" : undefined} className={"flex h-9 w-full items-center gap-2.5 rounded-md px-3 text-left text-[12px] font-medium transition " + (page === item ? "border border-[#cececb] bg-[#f0f0ee]" : "text-[#686864] hover:bg-[#f5f5f3]")}><Icon size={15} />{item}</button>)}</nav>
        <div className="mt-auto border-t border-[#efefed] pt-3"><p className="text-[12px] font-medium">Demo learner</p><p className={"text-[11px] " + muted}>Design preview</p></div>
      </aside>
      {menu && <button className="fixed inset-0 z-20 bg-black/20 md:hidden" aria-label="Close navigation" tabIndex={-1} onClick={closeMenu} />}
      <main className="min-w-0 flex-1"><div className="mx-auto max-w-[1490px] px-4 pb-16 pt-5 sm:px-6 md:pt-6">
        <div className="mb-4 flex items-center gap-2 md:hidden"><button ref={menuButton} className={outline + " px-2"} aria-label="Open menu" aria-controls="learning-menu" aria-expanded={menu} onClick={() => setMenu(true)}><Menu size={17} /></button><b className="text-[13px]">learning</b></div>
        {page !== "Knowledge Base" && <header className="mb-6 flex flex-wrap items-start justify-between gap-4"><div><p className={"text-[11px] " + muted}>learning / {page}</p><h1 ref={pageHeading} tabIndex={-1} className="mt-0.5 text-[23px] font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4">{page === "Overview" ? "Your learning overview" : page}</h1><p className={"mt-1 text-[13px] " + muted}>{page === "Overview" ? "Continue your personalized learning journey." : page === "Assessments" ? (preview === "unsupported" ? "Assessment compatibility preview." : "Choose a starting point or assess your knowledge.") : "Learning workspace"}</p><p className={"mt-1 text-[11px] " + muted}>Design preview · statistics, levels, answers and insights are sample content</p></div>{language && page !== "Knowledge Base" && <div className="flex flex-wrap items-center gap-2"><label className={"text-[11px] " + muted} htmlFor="preview-state">Preview state</label><select id="preview-state" className="rounded-md border border-[#e7e7e5] bg-white px-2.5 py-1.5 text-[11px]" value={preview} onChange={event => setPreview(event.target.value as Preview)}>{previewStates.map(state => <option key={state.value} value={state.value}>{state.label}</option>)}</select><div className="rounded-md border border-[#e7e7e5] bg-white px-2.5 py-1.5 text-[11px]">{language} · {preview === "vocabulary" && page === "Assessments" ? "Russian sample prompts" : `explanations in ${profile?.explanation || "English"}`} <button className={"ml-1 underline " + muted} onClick={() => go("Settings")}>Language settings</button></div></div>}</header>}
        {language && !noLanguageSample && notice && !(page === "Overview" && ["ready", "generating", "genfail", "vocabulary"].includes(preview)) && !(page === "Learning Path" && ["ready", "generating", "genfail"].includes(preview)) && <section role="status" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e6e6e3] bg-white p-4"><div><h2 className="text-[13px] font-semibold">{notice.title}</h2><p className={"mt-1 text-[12px] " + muted}>{notice.detail}</p></div>{page !== notice.destination && <button className={outline} onClick={() => preview === "due" ? openActivity({ mode: "review", title: language === "English" ? "Past Simple: irregular verbs" : language === "Spanish" ? "Ser and estar" : "The verb sein" }) : go(notice.destination)}>{notice.action}</button>}</section>}
        {!language ? <OnboardingPrototype complete={selected => {
          setProfiles(current => ({ ...current, [selected.language]: selected }));
          setLanguage(selected.language);
          if (selected.start === "quick") { setPreview("new"); begin("quick", true); }
          else if (selected.start === "placement") { setPreview("new"); go("Assessments"); }
          else { setPreview("ready"); go("Learning Path"); }
        }} /> : noLanguageSample && page !== "Settings" && !(page === "Learning Path" && ["ready", "generating", "genfail"].includes(preview)) ? <UnreviewedLanguagePreview language={language} page={page} /> : page === "Overview" ? (
          preview === "unsupported" ? <UnsupportedPreviewOverview go={go} /> : ["ready", "generating", "genfail", "vocabulary"].includes(preview) ? <SetupPreviewOverview preview={preview} go={go} /> : withoutProgram(preview) ? <NewLearnerOverview language={language} go={go} begin={begin} profile={profile} unfinished={preview === "unfinished"} /> : <Overview language={language} preview={preview} go={go} concept={concept || preview === "done"} done={preview === "done"} openActivity={openActivity} progress={progress} profile={profile} />
        ) : page === "Assessments" ? (
          preview === "unsupported" ? <UnsupportedAssessmentPrototype onBack={() => { go("Overview"); requestAnimationFrame(() => pageHeading.current?.focus()); }} /> : preview === "vocabulary" ? <VocabularyAssessmentPrototype key={language} language={language} /> : preview === "unavailable" ? <section className={card + " max-w-[760px] p-6"}><h2 className="text-[22px] font-semibold">Assessment service unavailable</h2><p className={"mt-2 text-[13px] " + muted}>The assessment cannot start while the service is unavailable. Existing attempts remain in history.</p><button className={btn + " mt-5"} onClick={() => go("Overview")}>Return to Overview</button></section> : <AssessmentPrototype key={language + "-" + preview + "-" + assessmentLaunch} language={language} initialMode={startMode} preview={preview} go={go} directStart={directStart} profile={profile} aiConnected={aiConnected} onOpenSettings={() => { setReturnToAction(true); go("Settings"); }} resumeAfterSettings={resumeAfterSettings} onConsumeResume={() => setResumeAfterSettings(false)} onPathCreated={(mode, level) => { setProfiles(current => current[language] ? { ...current, [language]: { ...current[language], start: mode, level } } : current); setPreview("generating"); }} />
        ) : page === "Learning Path" ? <LearningPathPage key={language} preview={preview} setPreview={setPreview} language={language} go={go} startNewPlan={startNewPlan} begin={mode => begin(mode, false)} profile={profile} openActivity={openActivity} progress={progress} onSavePlanPreferences={(goals, weekly, duration) => setProfiles(current => ({ ...current, [language]: { ...(current[language] || { language, explanation: "English", goals, priorities: [], weekly, duration, start: "quick", level: null }), goals, weekly, duration } }))} />
        : page === "Knowledge Base" ? <KnowledgeBasePage key={language} preview={preview} setPreview={setPreview} language={language} go={go} explanation={profile?.explanation || "English"} openActivity={openActivity} />
        : page === "Practice" ? <PracticePage key={language + "-" + preview + "-" + practiceLaunch} preview={preview} language={language} go={go} target={practiceTarget} onOpen={openActivity} onRecord={recordAttempt} progress={progress} />
        : page === "Progress" ? <ProgressPage preview={preview} language={language} go={go} progress={progress} hasProfile={Boolean(profile)} />
        : page === "AI Tutor" ? <TutorPage key={language + "-" + preview} preview={preview === "missing-ai" && aiConnected ? "current" : preview} language={language} go={go} />
        : <SettingsPage key={language} language={language} preview={preview} setPreview={setPreview} setLanguage={setLanguage} go={go} profile={profile} aiConnected={aiConnected} onConnect={setAiConnected} returnToAction={returnToAction} onReturnToAction={() => { setReturnToAction(false); setResumeAfterSettings(true); go("Assessments"); }} onSavePreferences={(explanation, weekly) => setProfiles(current => ({ ...current, [language]: { ...(current[language] || { language, goals: [], priorities: [], weekly, duration: "30 minutes", start: noLanguageSample ? "placement" : "quick", level: null }), explanation, weekly } }))} onReset={() => {
          ["English", "Spanish", "Irish", "Polish", "German"].forEach(name => { const key = `magicpath.learning.assessment.${name}`; localStorage.removeItem(key); sessionStorage.removeItem(`${key}.unfinished-preview`); });
          localStorage.removeItem("magicpath.learning.assessment.vocabulary-preview");
          setProfiles({}); setProgressByLanguage({}); setPracticeTarget(null); setAiConnected(false); setReturnToAction(false); setResumeAfterSettings(false);
          setLanguage(""); setPreview("new"); go("Overview");
        }} />}

      </div></main>
    </div>
  </div>;
};
