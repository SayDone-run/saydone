import { Inter_Tight, Instrument_Serif } from "next/font/google";

/**
 * Fonts of the English pages. `subsets` only says which font files the page fetches ahead of time;
 * the files for every other alphabet are still published and are fetched when a page uses them.
 * English pages need Latin letters only, so they fetch ahead no more than before.
 */
const interTight = Inter_Tight({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-display",
  display: "swap",
});

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: ["400"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
});

export const fontClassName = `${interTight.variable} ${instrumentSerif.variable}`;
