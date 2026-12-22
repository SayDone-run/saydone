interface StepItem {
  num: string;
  title: string;
  desc: string;
  tag: string;
}

const STEPS: StepItem[] = [
  {
    num: "01",
    title: "Get it free",
    desc: "Open source under MIT. Public installers for Mac, Windows and Linux are coming soon; the code is on GitHub today.",
    tag: "MIT · Free",
  },
  {
    num: "02",
    title: "Pick model & voice",
    desc: "Use a local Ollama or LM Studio model, a free cloud tier like Gemini, or your own key. Pick a reply tone: Polite, Direct or Unfiltered.",
    tag: "Bring your own key or local Ollama",
  },
  {
    num: "03",
    title: "Speak naturally",
    desc: "Ask for a task in Chrome, your apps or your files. SayDone works step by step and answers out loud. Native-app clicks and screen vision are coming soon.",
    tag: "Chrome · Apps · Files",
  },
  {
    num: "04",
    title: "Approve on Confirm",
    desc: "Before sending, deleting or paying, SayDone pauses on a clear Confirm card and continues only after you approve.",
    tag: "Approve or Cancel",
  },
];

export function HowItWorksSection() {
  return (
    <section id="how-it-works" className="hiw-band" aria-labelledby="hiw-heading">
      <div className="wrap">
        <div className="hiw-head">
          <span className="eyebrow">How it works</span>
          <h2 id="hiw-heading" className="hiw-title">
            From setup to hands-free.
          </h2>
          <p className="hiw-sub">
            No SayDone account, no subscription, no analytics code. Run your
            computer by voice.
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
