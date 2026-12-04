import { useEffect, useRef, useState } from "react";
import { BookOpen, Check, ClipboardCheck, Play } from "lucide-react";
import type { Language } from "./WorkspacePages";
export type OnboardingMode = "quick" | "placement" | "manual" | "scratch";
export type OnboardingProfile = {
  language: Language;
  explanation: string;
  goals: string[];
  priorities: string[];
  weekly: string;
  duration: string;
  start: OnboardingMode;
  level: string | null;
};
const card = "rounded-xl border border-[#e6e6e3] bg-white";
const muted = "text-[#777773]";
const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-[#292929] px-3.5 py-2 text-[12px] font-semibold text-white hover:bg-black focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40";
const secondary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-[#e6e6e3] bg-white px-3.5 py-2 text-[12px] font-medium hover:bg-[#f5f5f3] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40";
const goals = ["Everyday communication", "Travel", "Work", "Study", "Reading stories"];
const skillNames = ["Grammar", "Vocabulary", "Reading", "Listening", "Speaking", "Writing"];
const studyLanguages = ["English", "Spanish", "Irish", "Polish"] as const;
const explanationLanguages = ["English", "Spanish", "French", "German", "Italian", "Portuguese", "Polish", "Russian", "Belarusian", "Ukrainian", "Chinese", "Japanese", "Korean", "Turkish", "Irish"];
export function OnboardingPrototype({
  complete
}: {
  complete: (profile: OnboardingProfile) => void;
}) {
  const [step, setStep] = useState(0);
  const [language, setLanguage] = useState<Language>("English");
  const [explanation, setExplanation] = useState("Russian");
  const [selectedGoals, setSelectedGoals] = useState<string[]>(["Everyday communication"]);
  const [priorities, setPriorities] = useState<string[]>([]);
  const [weekly, setWeekly] = useState("3 hours");
  const [duration, setDuration] = useState("30 minutes");
  const [start, setStart] = useState<OnboardingMode>("scratch");
  const [level, setLevel] = useState("A1");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const quickAvailable = language === "English" || language === "Spanish";
  useEffect(() => { headingRef.current?.focus(); }, [step]);
  const toggle = (value: string, list: string[], save: (v: string[]) => void) => save(list.includes(value) ? list.filter(x => x !== value) : [...list, value]);
  return <div className="mx-auto max-w-[900px] space-y-5"><div><p className={`text-[11px] ${muted}`}>learning / Onboarding</p><h1 ref={headingRef} tabIndex={-1} className="mt-1 text-[23px] font-semibold focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#292929]">{step === 0 ? "Add your first language" : step === 1 ? "Which language do you want to learn?" : step === 2 ? "How should explanations be given?" : step === 3 ? "What are your learning goals?" : step === 4 ? "Set your study routine" : "Where do you want to start?"}</h1><p className={`mt-1 text-[13px] ${muted}`}>Create a language profile with its own goals, assessment, learning path and history.</p></div><div className="flex gap-1.5" role="progressbar" aria-label="Onboarding progress" aria-valuenow={step + 1} aria-valuemin={1} aria-valuemax={6} aria-valuetext={`Step ${step + 1} of 6`}>{[0, 1, 2, 3, 4, 5].map(i => <div key={i} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-[#5069ee]" : "bg-[#e5e5e5]"}`} />)}</div><section className={`${card} p-6`}>
    {step === 0 && <div><p className="max-w-[660px] text-[14px] leading-relaxed">learning is a personal workspace for studying languages. Each language gets its own AI Teacher: a learning context with separate goals, assessments, learning path, progress and history.</p><h2 className="mt-6 text-[15px] font-semibold">How setup works</h2><div className="mt-3 grid gap-3 sm:grid-cols-3">{[["1", "Choose a language", "Create an AI Teacher profile"], ["2", "Set your goals", "Choose skills and a routine"], ["3", "Start learning", "Assess or begin immediately"]].map(([n, t, d]) => <div key={n} className="rounded-lg bg-[#f6f6f5] p-4"><b className="text-[13px]">{n}. {t}</b><p className={`mt-1 text-[12px] ${muted}`}>{d}</p></div>)}</div><p className={`mt-5 text-[12px] ${muted}`}>You can begin studying before any assessment. You can review your choices before continuing.</p></div>}
    {step === 1 && <div><p className={`mb-4 text-[12px] ${muted}`}>Choose a language to study.</p><div role="group" aria-label="Languages to study" className="grid grid-cols-2 gap-3 lg:grid-cols-4">{studyLanguages.map(v => <button key={v} type="button" aria-pressed={language === v} className={`min-h-11 rounded-lg border p-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 ${language === v ? "border-[#333] bg-[#f5f5f3]" : "border-[#e6e6e3]"}`} onClick={() => { setLanguage(v); if (explanation === v) setExplanation(v === "English" ? "Russian" : "English"); if (start === "quick" || start === "placement") setStart(v === "English" || v === "Spanish" ? "quick" : "placement"); }}><span className="flex items-center justify-between gap-2"><b className="text-[14px]">{v}</b>{language === v && <Check size={16} aria-hidden="true" />}</span><span className={`mt-1 block text-[11px] ${muted}`}>AI Teacher profile</span></button>)}</div></div>}
    {step === 2 && <div><p className={`mb-4 text-[12px] ${muted}`}>This changes the language of explanations, not the learning content.</p><label className="block max-w-[320px] text-[13px]">Preferred explanation language<select value={explanation} onChange={e => setExplanation(e.target.value)} className="mt-2 block w-full rounded-md border p-3">{explanationLanguages.filter(v => v !== language).map(v => <option key={v}>{v}</option>)}</select></label><div className="mt-4 rounded-lg bg-[#f6f6f5] p-4 text-[12px]">Learning content: {language} · Explanations: {explanation}</div></div>}
    {step === 3 && <div><p className={`mb-4 text-[12px] ${muted}`}>Choose any goals that apply. No target level is required.</p><div className="grid gap-2 sm:grid-cols-2">{goals.map(v => <label key={v} className="flex min-h-11 items-center gap-3 rounded-md border border-[#e6e6e3] p-3 text-[13px]"><input type="checkbox" checked={selectedGoals.includes(v)} onChange={() => toggle(v, selectedGoals, setSelectedGoals)} />{v}</label>)}</div><h2 className="mt-5 text-[13px] font-semibold">Priority skills <span className={muted}>(optional)</span></h2><div className="mt-2 flex flex-wrap gap-2">{skillNames.map(v => <button key={v} type="button" aria-pressed={priorities.includes(v)} className={`min-h-11 rounded-full border px-3 py-1.5 text-[12px] focus-visible:outline-2 focus-visible:outline-offset-2 ${priorities.includes(v) ? "border-[#333] bg-[#f3f3f1]" : "border-[#ddd]"}`} onClick={() => toggle(v, priorities, setPriorities)}>{v}</button>)}</div></div>}
    {step === 4 && <div><p className={`mb-4 text-[12px] ${muted}`}>Choose a routine that fits your week. You can change it later.</p><div className="grid gap-4 sm:grid-cols-2"><label className="text-[13px]">Weekly study target<select value={weekly} onChange={e => setWeekly(e.target.value)} className="mt-2 block w-full rounded-md border p-3">{["1 hour", "3 hours", "5 hours", "8 hours"].map(v => <option key={v}>{v}</option>)}</select></label><label className="text-[13px]">Preferred session duration<select value={duration} onChange={e => setDuration(e.target.value)} className="mt-2 block w-full rounded-md border p-3">{["15 minutes", "30 minutes", "45 minutes", "60 minutes"].map(v => <option key={v}>{v}</option>)}</select></label></div><p className={`mt-5 text-[12px] ${muted}`}>The routine shapes recommendations; it does not measure proficiency.</p></div>}
    {step === 5 && <div><p className={`mb-4 text-[12px] ${muted}`}>You do not need to complete a long assessment before learning.</p><div className="grid gap-3 sm:grid-cols-3">{([
      { id: "scratch", title: "Start from scratch", description: "Begin at A1 with the fundamentals", icon: Play },
      { id: "manual", title: "Select a starting point", description: "Choose an approximate level", icon: BookOpen },
      { id: quickAvailable ? "quick" : "placement", title: quickAvailable ? "Take adaptive assessment" : "Take an AI-generated placement test", description: quickAvailable ? "Optional grammar screening" : "Requires a connected AI provider; this differs from Quick grammar screening.", icon: ClipboardCheck },
    ] as const).map(({ id, title, description, icon: Icon }) => <button key={id} type="button" aria-pressed={start === id} className={`rounded-lg border p-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 ${start === id ? "border-[#333] bg-[#f5f5f3]" : "border-[#e6e6e3]"}`} onClick={() => setStart(id)}><Icon size={18} /><b className="mt-2 block text-[13px]">{title}</b><span className={`mt-1 block text-[11px] ${muted}`}>{description}</span></button>)}</div>{start === "manual" && <label className="mt-4 block text-[12px]">Approximate level<select value={level} onChange={e => setLevel(e.target.value)} className="ml-3 min-h-11 rounded-md border p-2">{["A1", "A2", "B1", "B2", "C1"].map(v => <option key={v}>{v}</option>)}</select><span className={`mt-1 block ${muted}`}>Self-reported. No assessed skill estimate is created.</span></label>}<div className="mt-5 rounded-lg bg-[#f6f6f5] p-4 text-[12px] leading-relaxed"><b>Summary</b><p className="mt-1">{language} · explanations in {explanation} · {selectedGoals.join(", ") || "Goals can be added later"} · {weekly} per week · {duration} per session</p><p className="mt-1">Priority skills: {priorities.join(", ") || "None selected"} · Starting point: {start === "scratch" ? "A1 from scratch" : start === "manual" ? `Self-reported ${level}` : start === "placement" ? "AI-generated placement test" : "Quick grammar assessment"}</p></div></div>}
    <div className="mt-7 flex flex-wrap justify-between gap-2 border-t border-[#eee] pt-4"><button type="button" className={secondary} disabled={step === 0} onClick={() => setStep(v => Math.max(0, v - 1))}>Back</button><button type="button" className={button} onClick={() => step === 5 ? complete({ language, explanation, goals: [...selectedGoals], priorities: [...priorities], weekly, duration, start, level: start === "scratch" ? "A1" : start === "manual" ? level : null }) : setStep(v => v + 1)}>{step === 5 ? start === "quick" || start === "placement" ? "Continue to assessment" : "Continue to learning path" : "Continue"}</button></div>
  </section></div>;
}
