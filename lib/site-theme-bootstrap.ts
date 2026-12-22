export const SITE_THEME_KEY = "dfa-site-theme";

/** Runs before the first paint, so a visitor who chose dark never sees a white flash. Light is the default. */
export const SITE_THEME_BOOTSTRAP = `try{if(localStorage.getItem("${SITE_THEME_KEY}")==="dark")document.documentElement.dataset.theme="dark"}catch{}`;
