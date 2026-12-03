import { useEffect, useRef, useState } from "react";
import { Check, Pause } from "lucide-react";
import type { Language } from "./WorkspacePages";

type Step = "intro" | "question" | "paused" | "result";
type Outcome = "answered" | "skipped";
type Status = "new" | "active" | "paused" | "complete";
type SampleState = { outcomes: Outcome[]; status: Status };

const storageKey = "magicpath.learning.assessment.vocabulary-preview";
const card = "rounded-xl border border-[#e6e6e3] bg-white";
const muted = "text-[#646460]";
const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-[#292929] px-4 py-2 text-[13px] font-semibold text-white hover:bg-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#292929] disabled:cursor-not-allowed disabled:opacity-40";
const secondary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-[#d4d4d2] bg-white px-4 py-2 text-[13px] font-medium hover:bg-[#f5f5f3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#292929]";
const headingFocus = "focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#292929]";

// Examples only; these do not grade a response or model a real assessment length.
const questions = [
  { prompt: "Выберите английское слово: «сестра» (член семьи).", options: ["mother", "sister", "father", "brother"] },
  { prompt: "Напишите по-английски: «хлеб» (продукт питания).", options: undefined }
];

function readSample(): SampleState {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (saved && Array.isArray(saved.outcomes) && saved.outcomes.length <= questions.length &&
      saved.outcomes.every((item: unknown) => item === "answered" || item === "skipped") &&
      ["new", "active", "paused", "complete"].includes(saved.status) &&
      (saved.status === "complete") === (saved.outcomes.length === questions.length)) {
      return saved;
    }
  } catch {
    // Missing or malformed preview state starts a fresh sample.
  }
  return { outcomes: [], status: "new" };
}

export function VocabularyAssessmentPrototype({ language }: { language: Language }) {
  const [sample, setSample] = useState<SampleState>(readSample);
  const [step, setStep] = useState<Step>(() => {
    const saved = readSample();
    return saved.status === "complete" ? "result" : saved.status === "active" || saved.status === "paused" ? "paused" : "intro";
  });
  const [answer, setAnswer] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(sample));
    } catch {
      // The sample remains usable for the current page if storage is unavailable.
    }
  }, [sample]);

  useEffect(() => {
    headingRef.current?.focus();
  }, [step, sample.outcomes.length, language]);

  const completed = sample.status === "complete";
  const insufficient = completed && sample.outcomes.every(outcome => outcome === "skipped");
  const current = questions[sample.outcomes.length];

  const startOrResume = () => {
    if (completed) {
      setStep("result");
      return;
    }
    setAnswer("");
    setSample(previous => ({ ...previous, status: "active" }));
    setStep("question");
  };

  const submit = (skipped = false) => {
    const outcomes: Outcome[] = [...sample.outcomes, skipped ? "skipped" : "answered"];
    const finished = outcomes.length === questions.length;
    setSample({ outcomes, status: finished ? "complete" : "active" });
    setAnswer("");
    if (finished) setStep("result");
  };

  const reset = () => {
    setSample({ outcomes: [], status: "new" });
    setAnswer("");
    setStep("intro");
  };

  if (language !== "English") return (
    <section className={`${card} max-w-[720px] p-5 sm:p-6`}>
      <p className={`text-[12px] ${muted}`}>Design preview · Vocabulary sample</p>
      <h2 ref={headingRef} tabIndex={-1} className={`mt-1 text-[21px] font-semibold ${headingFocus}`}>This example uses English vocabulary</h2>
      <p className={`mt-2 text-[13px] leading-relaxed ${muted}`}>Select English in the language switcher to explore the sample with Russian prompts. Vocabulary assessment is not available to learners yet.</p>
    </section>
  );

  if (step === "intro") return (
    <div className="max-w-[760px] space-y-4">
      <section className={card}>
        <div className="border-b border-[#eee] p-5">
          <p className={`text-[13px] ${muted}`}>Design preview · English · Russian prompts</p>
          <h2 ref={headingRef} tabIndex={-1} className={`mt-1 text-[21px] font-semibold ${headingFocus}`}>Vocabulary assessment sample</h2>
        </div>
        <div className="space-y-5 p-5">
          <p className={`text-[13px] leading-relaxed ${muted}`}>Explore choosing and typing an answer, skipping, and pausing. These example questions demonstrate the interaction; vocabulary assessment is not available to learners yet.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            {[["Sample skill", "Vocabulary"], ["Other skills", "Not assessed"], ["Result", "Illustrative only"]].map(([label, value]) => <div key={label} className="rounded-md bg-[#f3f3f1] p-3"><p className={`text-[12px] ${muted}`}>{label}</p><b className="text-[13px]">{value}</b></div>)}
          </div>
          <div className="rounded-lg border border-[#e6e6e3] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-[14px] font-semibold">Vocabulary</h3><span className={`text-[13px] ${muted}`}>{completed ? insufficient ? "Not enough information" : "Completed" : sample.status === "new" ? "Not started" : "In progress"}</span></div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button className={button} onClick={startOrResume}>{completed ? "View sample result" : sample.status === "new" ? "Start sample assessment" : "Resume sample assessment"}</button>
              {completed && <button className={secondary} onClick={reset}>Reset sample</button>}
            </div>
          </div>
          <p className={`text-[12px] leading-relaxed ${muted}`}>This example does not calculate a CEFR level. Resetting it only clears the sample in this browser.</p>
        </div>
      </section>
    </div>
  );

  if (step === "paused") return (
    <section className={`${card} max-w-[680px] space-y-4 p-5 sm:p-6`}>
      <Pause size={22} aria-hidden="true" />
      <div><p className={`text-[12px] ${muted}`}>English vocabulary · Sample assessment</p><h2 ref={headingRef} tabIndex={-1} className={`mt-1 text-[20px] font-semibold ${headingFocus}`}>Assessment paused</h2></div>
      <p className={`text-[13px] leading-relaxed ${muted}`}>{sample.outcomes.length ? "Your submitted question count is saved in this browser. Resume when you’re ready." : "No answers submitted yet. You can resume when you’re ready."}</p>
      <div className="flex flex-wrap gap-2">
        <button className={button} onClick={startOrResume}>Resume assessment</button>
        {sample.outcomes.length > 0 && <button className={secondary} onClick={() => setStep("result")}>View progress so far</button>}
      </div>
    </section>
  );

  if (step === "question" && current) return (
    <div className="mx-auto max-w-[720px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className={`text-[13px] ${muted}`}>Vocabulary assessment sample · English</p>
        <button className={secondary} onClick={() => { setAnswer(""); setSample(previous => ({ ...previous, status: "paused" })); setStep("paused"); }}>Save and exit</button>
      </div>
      <section className={`${card} space-y-5 p-5 sm:p-6`}>
        <div className="flex flex-wrap justify-between gap-2"><p className={`text-[13px] ${muted}`}>Question {sample.outcomes.length + 1} of {questions.length}</p><span className={`text-[12px] ${muted}`}>Sample question</span></div>
        <h2 ref={headingRef} tabIndex={-1} lang="ru" className={`text-[20px] font-semibold ${headingFocus}`}>{current.prompt}</h2>
        {current.options ? <fieldset className="space-y-2"><legend className="mb-2 text-[13px] font-medium">Choose an answer</legend>{current.options.map(option => (
          <label key={option} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border p-3.5 text-[13px] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#292929] ${answer === option ? "border-[#333] bg-[#f4f4f2]" : "border-[#d4d4d2]"}`}>
            <input type="radio" name="vocabulary-answer" checked={answer === option} onChange={() => setAnswer(option)} />{option}
          </label>
        ))}</fieldset> : <label className="block text-[13px]">Your answer in English<input type="text" value={answer} onChange={event => setAnswer(event.target.value)} className="mt-1 min-h-11 w-full rounded-md border border-[#aaa] p-3 text-[13px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#292929]" placeholder="Type an English word" /></label>}
        <div className="flex flex-wrap justify-between gap-2"><button className={secondary} onClick={() => submit(true)}>I don't know</button><button className={button} disabled={!answer.trim()} onClick={() => submit()}>Continue</button></div>
        <p className={`text-[12px] leading-relaxed ${muted}`}>This preview records whether each sample question was answered or skipped in this browser. An unsubmitted answer is not saved.</p>
      </section>
    </div>
  );

  const partial = !completed;
  return (
    <div className="grid max-w-[1050px] items-start gap-5 lg:grid-cols-[minmax(0,1fr)_290px]">
      <section className={`${card} p-5 sm:p-6`}>
        {partial || insufficient ? <Pause size={23} aria-hidden="true" /> : <Check className="text-[#24833b]" size={23} aria-hidden="true" />}
        <p className={`mt-3 text-[12px] ${muted}`}>English vocabulary · Sample result</p>
        <h2 ref={headingRef} tabIndex={-1} className={`mt-1 text-[22px] font-semibold ${headingFocus}`}>{partial ? "Assessment in progress" : insufficient ? "Not enough information yet" : "Vocabulary sample completed"}</h2>
        <p className={`mt-2 text-[13px] leading-relaxed ${muted}`}>
          {partial ? "Your sample assessment is paused. There isn’t enough information for a starting point yet." : insufficient ? "This sample attempt has ended without enough information to suggest a starting point." : "You’ve completed the sample interaction. It does not certify a level or demonstrate mastery."}
        </p>
        <div className="mt-5 rounded-lg bg-[#f3f3f1] p-4">
          <p className={`text-[12px] ${muted}`}>Starting point</p>
          <p className="mt-1 text-[15px] font-semibold">{partial || insufficient ? "Not enough information" : "Not shown in this sample"}</p>
          <p className={`mt-1 text-[13px] leading-relaxed ${muted}`}>A starting point can be suggested when there is enough evidence. Two sample questions cannot establish a level.</p>
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          {partial ? <button className={button} onClick={startOrResume}>Resume assessment</button> : <><button className={button} onClick={() => setStep("intro")}>Back to sample overview</button><button className={secondary} onClick={reset}>Reset sample</button></>}
        </div>
        <h3 className="mt-6 text-[14px] font-semibold">Assessment coverage</h3>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-b border-[#e6e6e3] py-3 text-[13px]"><span>Vocabulary</span><span className="font-medium">{partial ? "In progress" : insufficient ? "Not enough information" : "Completed"}</span></div>
        <div className="py-3 text-[13px]"><p className="font-medium">Not assessed</p><p className={`mt-1 leading-relaxed ${muted}`}>Grammar, reading, listening, speaking, writing and pronunciation</p></div>
      </section>
      <aside className={`${card} p-5`}>
        <h3 className="text-[14px] font-semibold">What this means</h3>
        <p className={`mt-2 text-[13px] leading-relaxed ${muted}`}>This sample covers vocabulary only. Other skills remain unknown; missing evidence is not a skill gap.</p>
      </aside>
    </div>
  );
}
