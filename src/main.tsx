import "@fontsource-variable/golos-text/wght.css";
import "@fontsource-variable/unbounded/wght.css";
import "./style.css";
import { MotionConfig } from "motion/react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { startMarble } from "./marble";

startMarble(document.querySelector<HTMLCanvasElement>("#marble")!);
createRoot(document.getElementById("root")!).render(
  <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 420, damping: 34 }}>
    <App />
  </MotionConfig>,
);
