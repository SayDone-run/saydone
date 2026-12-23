import React, { useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import type { ProviderSetup } from "../../shared/providerSetup";

/** Shows what a local AI is, what the person gets, and the steps to install it. Nothing is installed from here. */
export const ProviderSetupCard: React.FC<{ name: string; setup: ProviderSetup }> = ({ name, setup }) => {
  const [copied, setCopied] = useState<number | null>(null);

  const copy = async (index: number, text: string) => {
    await navigator.clipboard.writeText(text).catch(() => undefined);
    setCopied(index);
    window.setTimeout(() => setCopied((now) => (now === index ? null : now)), 1600);
  };

  return (
    <details className="setup-card" data-testid="provider-setup">
      <summary>
        <Download size={15} strokeWidth={1.6} aria-hidden="true" />
        <span>How to install {name}, and what you get</span>
      </summary>
      <div className="setup-body">
        <p className="setup-about">{setup.about}</p>

        <div className="setup-label">You get</div>
        <ul className="setup-gives">
          {setup.gives.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>

        <div className="setup-label">You need</div>
        <p className="setup-text">{setup.needs}</p>

        <div className="setup-label">Steps</div>
        <ol className="setup-steps">
          {setup.steps.map((step, i) => (
            <li key={step.text}>
              <span>{step.text}</span>
              {step.copy && (
                <div className="setup-copy">
                  <pre>{step.copy}</pre>
                  <button type="button" className="choice-pill" onClick={() => void copy(i, step.copy!)}>
                    {copied === i ? <Check size={14} strokeWidth={1.8} /> : <Copy size={14} strokeWidth={1.6} />}
                    {copied === i ? "Copied" : "Copy"}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ol>

        {setup.note && <p className="setup-text">{setup.note}</p>}
        <p className="setup-text">
          SayDone does not install {name} for you and is not made by the same people. It comes from {setup.site}.
        </p>
      </div>
    </details>
  );
};
