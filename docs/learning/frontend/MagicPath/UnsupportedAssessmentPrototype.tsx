import { useEffect, useId, useRef, useState } from "react";

const button = "inline-flex min-h-11 items-center justify-center rounded-md bg-[#292929] px-4 py-2 text-[13px] font-semibold text-white hover:bg-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#292929] aria-disabled:cursor-wait aria-disabled:opacity-50";
const secondary = "inline-flex min-h-11 items-center justify-center rounded-md border border-[#d4d4d2] bg-white px-4 py-2 text-[13px] font-medium hover:bg-[#f5f5f3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#292929]";

/** Design-only fallback. The parent owns navigation and the selected language. */
export function UnsupportedAssessmentPrototype({ onBack }: { onBack: () => void }) {
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    headingRef.current?.focus();
    return () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    };
  }, []);

  const retry = () => {
    if (timerRef.current !== null) return;
    setChecking(true);
    setMessage("Checking the assessment…");
    // Simulate a read-only refresh that still returns an unsupported response.
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setChecking(false);
      setMessage("This version still can’t open the assessment.");
    }, 400);
  };

  return (
    <section aria-labelledby={headingId} className="max-w-[720px] rounded-xl border border-[#e6e6e3] bg-white p-5 sm:p-6">
      <p className="text-[12px] text-[#646460]">Assessment</p>
      <h2 id={headingId} ref={headingRef} tabIndex={-1} className="mt-2 text-[21px] font-semibold focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#292929]">
        This assessment can’t be opened in this version
      </h2>
      <p className="mt-2 text-[13px] leading-relaxed text-[#646460]">
        Try again, or return to Overview. Leaving this screen will not submit another answer. If you recently submitted an answer, its status may be unknown.
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <button type="button" className={button} aria-disabled={checking} onClick={retry}>
          {checking ? "Checking…" : "Retry"}
        </button>
        <button type="button" className={secondary} onClick={onBack}>Back to Overview</button>
      </div>
      <p role="status" aria-live="polite" aria-atomic="true" className={`${message ? "mt-4" : ""} text-[13px] leading-relaxed text-[#646460]`}>
        {message}
      </p>
    </section>
  );
}
