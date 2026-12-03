import { useEffect, useRef, useState } from "react";
import { BookOpen, Play, RefreshCw } from "lucide-react";
import type { Language, Page, Preview } from "./WorkspacePages";

export type PracticeMode = "program" | "review" | "free";
export type PracticeTarget = { mode: PracticeMode; title: string; description?: string; distractor?: string };
export type SampleSkillEstimate = { skill: string; evidenceSufficiency: "insufficient" | "preliminary" | "sufficient_for_screening"; difficultyRange: { lower: string; upper: string } | null };
export type SampleProgress = {
  trackedItems: string[];
  completedExercises: string[];
  evidenceTotal: number;
  evidenceTimes: string[];
  resolvedReviews: string[];
  skillEstimate?: SampleSkillEstimate;
};
export const emptyProgress = (): SampleProgress => ({ trackedItems: [], completedExercises: [], evidenceTotal: 0, evidenceTimes: [], resolvedReviews: [] });
export const starterActivities = (language: Language) => [language === "Spanish" ? "Ser and estar" : language === "German" ? "The verb sein" : "The verb to be: am, is, are", "Introduce yourself", "Ask simple questions", "Read a short introduction", "Find key details"];

const card = "rounded-xl border border-[#e6e6e3] bg-white";
const muted = "text-[#646460]";
const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-[#292929] px-4 py-2 text-[13px] font-semibold text-white hover:bg-black focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40";
const secondary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-[#d4d4d2] bg-white px-4 py-2 text-[13px] font-medium hover:bg-[#f5f5f3] focus-visible:outline-2 focus-visible:outline-offset-2";
const modeLabel: Record<PracticeMode, string> = { program: "Program activity", review: "Review", free: "Free rule practice" };

type SampleQuestion = { prompt: string; expected: string; options?: string[] };
function questionFor(target: PracticeTarget, language: Language): SampleQuestion | null {
  const title = target.title.toLowerCase();
  const ruleQuestion = (): SampleQuestion | null => target.mode === "free" && target.description && target.distractor ? { prompt: `Choose the description of ${target.title}.`, options: [target.description, target.distractor], expected: target.description } : null;
  if (language === "Spanish" && /ser and estar/.test(title)) return { prompt: "Choose the correct introduction.", options: ["Yo soy estudiante.", "Yo es estudiante.", "Yo ser estudiante."], expected: "Yo soy estudiante." };
  if (language === "German" && /verb sein/.test(title)) return { prompt: "Choose the correct introduction.", options: ["Ich bin Anna.", "Ich ist Anna.", "Ich bist Anna."], expected: "Ich bin Anna." };
  if (language === "Spanish" && /introduce yourself/.test(title)) return { prompt: "How would you answer: ¿Cómo te llamas?", options: ["Me llamo Ana.", "Yo llama Ana.", "Tú soy Ana."], expected: "Me llamo Ana." };
  if (language === "German" && /introduce yourself/.test(title)) return { prompt: "How would you answer: Wie heißt du?", options: ["Ich heiße Anna.", "Ich heißen Anna.", "Du bin Anna."], expected: "Ich heiße Anna." };
  if (language === "Spanish" && /ask simple questions/.test(title)) return { prompt: "Choose the question.", options: ["¿De dónde eres?", "Tú eres España.", "Yo soy estudiante."], expected: "¿De dónde eres?" };
  if (language === "German" && /ask simple questions/.test(title)) return { prompt: "Choose the question.", options: ["Woher kommst du?", "Du kommst aus Berlin.", "Ich bin Anna."], expected: "Woher kommst du?" };
  if (language === "Spanish" && /read a short introduction|find key details/.test(title)) return { prompt: "Ana vive en Madrid. ¿Dónde vive Ana?", options: ["En Madrid.", "En Lima.", "En Bogotá."], expected: "En Madrid." };
  if (language === "German" && /read a short introduction|find key details/.test(title)) return { prompt: "Anna wohnt in Berlin. Wo wohnt Anna?", options: ["In Berlin.", "In Wien.", "In Bern."], expected: "In Berlin." };
  if (language !== "English") return ruleQuestion();
  if (/introduce yourself/.test(title)) return { prompt: "How would you answer: What is your name?", options: ["I'm Anna.", "My name Anna.", "I Anna are."], expected: "I'm Anna." };
  if (/verb to be|first conversations/.test(title)) return { prompt: "Choose the correct introduction.", options: ["I am Anna.", "I is Anna.", "I be Anna."], expected: "I am Anna." };
  if (/ask simple questions/.test(title)) return { prompt: "Choose the question.", options: ["Where are you from?", "Where you are from.", "You are from where."], expected: "Where are you from?" };
  if (/read a short introduction/.test(title)) return { prompt: "Anna says: ‘I'm Anna. I'm from Spain.’ Where is Anna from?", options: ["Spain", "Canada", "Brazil"], expected: "Spain" };
  if (/find key details/.test(title)) return { prompt: "Maya studies English on Mondays. When does she study?", options: ["On Mondays", "On Fridays", "On Sundays"], expected: "On Mondays" };
  if (/present perfect vs past simple/.test(title)) return { prompt: "Which sentence uses the correct tense with ‘yesterday’?", options: ["I visited London yesterday.", "I have visited London yesterday.", "I visit London yesterday."], expected: "I visited London yesterday." };
  if (/present perfect/.test(title)) return { prompt: "I have ___ London twice.", expected: "visited" };
  if (/irregular verbs|past simple/.test(title)) return { prompt: "Yesterday I ___ to school.", expected: "went" };
  if (/articles/.test(title)) return { prompt: "She is ___ teacher.", options: ["a", "an", "the"], expected: "a" };
  return ruleQuestion();
}

export function PracticePage({ preview, language, go, target, onOpen, onRecord, progress }: {
  preview: Preview;
  language: Language;
  go: (page: Page) => void;
  target: PracticeTarget | null;
  onOpen: (target: PracticeTarget) => void;
  onRecord: (target: PracticeTarget, correct: boolean) => void;
  progress: SampleProgress;
}) {
  const [answer, setAnswer] = useState("");
  const [checked, setChecked] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const hasProgram = !["new", "unfinished", "ready", "generating", "genfail", "vocabulary"].includes(preview);
  const hasDue = preview === "due" || (language === "English" && ["concept", "done"].includes(preview));
  const starterTitle = language === "Spanish" ? "Ser and estar" : language === "German" ? "The verb sein" : "The verb to be: am, is, are";
  const defaultProgram = preview === "concept" || preview === "due" ? "Learn Present Perfect" : starterTitle;
  const defaultReview = language === "Spanish" ? "Ser and estar" : language === "German" ? "The verb sein" : "Past Simple: irregular verbs";
  const question = target ? questionFor(target, language) : null;
  const correct = Boolean(question && answer.trim().toLowerCase() === question.expected.toLowerCase());
  const nextStarter = starterActivities(language).find(title => !progress.completedExercises.includes(title));
  const nextTarget: PracticeTarget | null = target?.mode === "program" && starterActivities(language).includes(target.title) && correct && nextStarter && questionFor({ mode: "program", title: nextStarter }, language) ? { mode: "program", title: nextStarter } : null;

  useEffect(() => { if (target) heading.current?.focus(); }, [target, checked]);

  if (preview === "unavailable") return <section className={`${card} max-w-[760px] p-6`}><h2 className="text-[22px] font-semibold">Practice cannot load right now</h2><p className={`mt-2 text-[13px] ${muted}`}>Your previous learning history remains available. Try again when the service returns.</p><button className={`${button} mt-5`} onClick={() => go("Overview")}>Return to Overview</button></section>;

  if (target) return <div className="grid max-w-[1050px] items-start gap-5 lg:grid-cols-[minmax(0,1fr)_290px]">
    <section className={`${card} p-5 sm:p-6`}>
      <p className={`text-[12px] ${muted}`}>{modeLabel[target.mode]} · {language}</p>
      <h2 ref={heading} tabIndex={-1} className="mt-2 text-[22px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-4">{checked ? correct ? "Exercise completed" : "Answer saved" : target.title}</h2>
      {checked ? <>
        <p className={`mt-2 text-[13px] leading-relaxed ${muted}`}>{correct ? `You completed the sample exercise for ${target.title}.` : "That answer did not match this sample. You can try the same exercise again."}</p>
        <div role="status" className={`mt-5 rounded-lg p-4 text-[13px] ${correct ? "bg-[#eaf7ec] text-[#236b35]" : "bg-[#fff8e9] text-[#805112]"}`}>
          {target.mode === "free" ? "Free practice is not added to tracked progress." : "This sample attempt is recorded in this preview's progress."}
        </div>
        <div className="mt-5 flex flex-wrap gap-2">{!correct && <button className={button} onClick={() => { setAnswer(""); setChecked(false); }}>Try again</button>}{nextTarget && <button className={button} onClick={() => onOpen(nextTarget)}>Continue to {nextTarget.title}</button>}{target.mode !== "free" && <button className={correct && !nextTarget ? button : secondary} onClick={() => go("Progress")}>View progress</button>}<button className={secondary} onClick={() => go(target.mode === "free" ? "Knowledge Base" : "Learning Path")}>{target.mode === "free" ? "Back to Knowledge Base" : "Back to Learning Path"}</button></div>
      </> : question ? <>
        <p className={`mt-1 text-[12px] ${muted}`}>Sample exercise · {target.mode === "free" ? "not tracked" : "tracked in this preview"}</p>
        <h3 className="mt-6 text-[18px] font-semibold">{question.prompt}</h3>
        {question.options ? <fieldset className="mt-4 space-y-2"><legend className="mb-2 text-[13px]">Choose an answer</legend>{question.options.map(option => <label key={option} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-[#d4d4d2] p-3 text-[13px] focus-within:outline-2 focus-within:outline-offset-2"><input type="radio" name="practice-answer" checked={answer === option} onChange={() => setAnswer(option)} />{option}</label>)}</fieldset> : <label className="mt-4 block text-[13px]">Your answer<input value={answer} onChange={event => setAnswer(event.target.value)} className="mt-2 min-h-11 w-full rounded-md border border-[#aaa] p-3 text-[13px] focus-visible:outline-2 focus-visible:outline-offset-2" placeholder="Type your answer" /></label>}
        <div className="mt-5 flex flex-wrap gap-2"><button className={button} disabled={!answer.trim()} onClick={() => { onRecord(target, correct); setChecked(true); }}>Check sample answer</button><button className={secondary} onClick={() => go(target.mode === "free" ? "Knowledge Base" : "Learning Path")}>Exit exercise</button></div>
      </> : <><p className={`mt-3 text-[13px] leading-relaxed ${muted}`}>A sample exercise for this selected item is not available in the preview yet.</p><button className={`${secondary} mt-5`} onClick={() => go(target.mode === "free" ? "Knowledge Base" : "Learning Path")}>Go back</button></>}
    </section>
    <aside className={`${card} p-5`}><h2 className="text-[14px] font-semibold">{modeLabel[target.mode]}</h2><p className={`mt-2 text-[13px] leading-relaxed ${muted}`}>{target.mode === "free" ? "This practice stays separate from your learning path and tracked progress." : target.mode === "review" ? "This is the selected review activity." : "This is the selected activity from your learning path."}</p><p className={`mt-3 text-[12px] ${muted}`}>Design preview · no application data is changed.</p></aside>
  </div>;

  if (!hasProgram) return <section className={`${card} max-w-[760px] p-6`}><h2 className="text-[22px] font-semibold">Choose how to start practising</h2><p className={`mt-2 text-[13px] ${muted}`}>Program activities and scheduled reviews appear after a learning path is created. Free rule practice remains available separately.</p><div className="mt-5 flex flex-wrap gap-2"><button className={button} onClick={() => go(preview === "unfinished" ? "Assessments" : "Overview")}>{preview === "unfinished" ? "Resume assessment" : "Choose a starting point"}</button><button className={secondary} onClick={() => go("Knowledge Base")}>Browse rules</button></div></section>;

  return <section className={`${card} max-w-[860px] p-6`}><h2 className="text-[22px] font-semibold">Choose an activity</h2><p className={`mt-2 text-[13px] ${muted}`}>Choose a sample activity. Free practice is separate from tracked program and review work.</p><div className="mt-5 grid gap-3 sm:grid-cols-3">{([
    ["review", "Due reviews", "Recall a scheduled item", RefreshCw, defaultReview],
    ["free", "Free rule practice", "Practise without tracked progress", BookOpen, "Present Perfect vs Past Simple"],
    ["program", "Program activity", "Continue the current path", Play, defaultProgram],
  ] as const).map(([mode, title, note, Icon, activity]) => <button key={mode} disabled={mode === "review" && !hasDue} className={`rounded-lg border border-[#e6e6e3] p-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40 ${mode === "free" && language !== "English" ? "opacity-60" : ""}`} onClick={() => onOpen({ mode, title: activity })}><Icon size={18} /><b className="mt-2 block text-[13px]">{title}</b><span className={`mt-1 block text-[12px] ${muted}`}>{note}</span></button>)}</div></section>;
}

export function ProgressPage({ preview, language, go, progress, hasProfile }: { preview: Preview; language: Language; go: (page: Page) => void; progress: SampleProgress; hasProfile: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [language, preview]);
  if (preview === "unavailable") return <section className={`${card} max-w-[760px] p-6`}><h2 className="text-[22px] font-semibold">Progress cannot load right now</h2><p className={`mt-2 text-[13px] ${muted}`}>Your previous learning history is not deleted.</p><button className={`${button} mt-5`} onClick={() => go("Overview")}>Return to Overview</button></section>;
  const hasProgram = !["new", "unfinished", "ready", "generating", "genfail", "vocabulary"].includes(preview);
  const known = hasProfile || progress.evidenceTotal > 0;
  const due = preview === "due" && !progress.resolvedReviews.length ? 1 : 0;
  const firstTopicDone = starterActivities(language).slice(0, 3).every(title => progress.completedExercises.includes(title));
  const secondTopicDone = starterActivities(language).slice(3).every(title => progress.completedExercises.includes(title));
  const topics = hasProgram && known && preview !== "concept" && preview !== "due" ? `${Number(firstTopicDone) + Number(secondTopicDone)} / 2` : "—";
  const recent = progress.evidenceTimes ? progress.evidenceTimes.filter(time => Date.now() - Date.parse(time) <= 7 * 24 * 60 * 60 * 1000).length : "—";
  const metrics = [["Program topics", topics], ["Tracked items", known ? String(progress.trackedItems.length) : "—"], ["Mastered items", known ? "0" : "—"], ["Due reviews", known ? String(due) : "—"]];
  const sampleResult: SampleSkillEstimate | undefined = preview === "concept" && language === "English" && !hasProfile ? { skill: "Grammar", evidenceSufficiency: "sufficient_for_screening", difficultyRange: { lower: "A2", upper: "B1" } } : undefined;
  const estimate = progress.skillEstimate || sampleResult;
  const range = estimate?.evidenceSufficiency !== "insufficient" ? estimate?.difficultyRange : null;
  return <div className="max-w-[1050px] space-y-5"><section className={`${card} p-5 sm:p-6`}><h2 ref={heading} tabIndex={-1} className="text-[22px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-4">Your {language} learning progress</h2><p className={`mt-2 text-[13px] ${muted}`}>These counters show sample activity in this preview.</p><div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">{metrics.map(([label, value]) => <div key={label} className="rounded-lg bg-[#f5f5f4] p-4"><p className={`text-[12px] ${muted}`}>{label}</p><b className="mt-1 block text-[20px]">{value}</b></div>)}</div></section><section className={`${card} p-5 sm:p-6`}><h2 className="text-[15px] font-semibold">Learning evidence</h2><p className="mt-3 text-[13px]">{known ? `${progress.evidenceTotal} total · ${recent} in the last 7 days` : sampleResult ? "Sample assessment evidence available" : "Not enough data yet"}</p><p className={`mt-2 text-[12px] ${muted}`}>Tracked program and review answers contribute evidence. Free practice does not.</p></section><section className={`${card} p-5 sm:p-6`}><h2 className="text-[15px] font-semibold">Preliminary skill estimates</h2>{estimate && range ? <><div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[13px]"><span>{estimate.skill}</span><b>Sample {range.lower === range.upper ? range.lower : `${range.lower}–${range.upper}`}</b></div><p className={`mt-2 text-[12px] ${muted}`}>Illustrative screening range from a sample assessment; it is not a certificate or proof of mastery.</p></> : <p className={`mt-2 text-[13px] ${muted}`}>Not available yet. Estimates appear separately when sufficient assessment or practice evidence supports them.</p>}</section><button className={secondary} onClick={() => go("Learning Path")}>Open learning path</button></div>;
}
