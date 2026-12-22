interface StepItem {
  num: string;
  title: string;
  desc: string;
  tag: string;
}

const STEPS: StepItem[] = [
  {
    num: "01",
    title: "Download free",
    desc: "Grab .dmg (Mac), .exe (Windows), .apk (Android), or open saydone.run/app on iPhone. Open source, MIT licensed.",
    tag: "MIT · $0 Forever",
  },
  {
    num: "02",
    title: "Pick model & voice",
    desc: "Plug in your own API key (Grok, OpenAI, Claude) or run 100% offline with Ollama. Choose from 10 studio cosmic voices & tone mode.",
    tag: "Bring your own key or local Ollama",
  },
  {
    num: "03",
    title: "Speak naturally",
    desc: "Talk over any app, browser, or folder — interrupt mid-sentence in under 150ms. Native OS APIs + Smart Screen Vision handle the clicks.",
    tag: "<150ms Barge-in",
  },
  {
    num: "04",
    title: "Approve on Confirm",
    desc: "Before sending any message, deleting files, or submitting a form, SayDone pauses on a clear Confirm card. Nothing leaves without your nod.",
    tag: "Esc × 2 Instant Kill",
  },
];

export function HowItWorksSection() {
  return (
    <section id="how-it-works" className="hiw-band" aria-labelledby="hiw-heading">
      <div className="wrap">
        <div className="hiw-head">
          <span className="eyebrow">How it works</span>
          <h2 id="hiw-heading" className="hiw-title">
            From download to hands-free in 60 seconds.
          </h2>
          <p className="hiw-sub">
            No cloud account, no subscription wall, no telemetry. Install once and
            run your computer by voice.
          </p>
        </div>

        <ol className="hiw-grid">
          {STEPS.map((step) => (
            <li key={step.num} className="hiw-card">
              <div className="hiw-top">
                <span className="hiw-num">{step.num}</span>
                <span className="hiw-line" aria-hidden="true" />
              </div>
              <h3 className="hiw-card-title">{step.title}</h3>
              <p className="hiw-card-desc">{step.desc}</p>
              <div className="hiw-foot">
                <span className="hiw-tag">{step.tag}</span>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
