import { Inter_Tight, Instrument_Serif } from "next/font/google";

/**
 * Fonts of the pages in the other languages: the files for extended Latin, Cyrillic, Greek and
 * Vietnamese letters are fetched ahead of time too. Arabic, Chinese, Japanese, Korean and Hindi are
 * not in these fonts: for them globals.css names the fonts of the visitor's system.
 */
const interTight = Inter_Tight({
  subsets: ["latin", "latin-ext", "cyrillic", "cyrillic-ext", "greek", "vietnamese"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-display",
  display: "swap",
});

/** The serif accent font has Latin letters only. */
const instrumentSerif = Instrument_Serif({
  subsets: ["latin", "latin-ext"],
  weight: ["400"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
});

export const fontClassName = `${interTight.variable} ${instrumentSerif.variable}`;
