import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { TargetFollowerOverlay } from "./overlay/TargetFollowerOverlay";
import { SubtitlesOverlay } from "./overlay/SubtitlesOverlay";
import "./index.css";

const isOverlayMode =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("mode") === "overlay";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {isOverlayMode ? <><TargetFollowerOverlay /><SubtitlesOverlay /></> : <App />}
  </React.StrictMode>,
);
