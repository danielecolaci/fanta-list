// Run before first paint; this file is only executed by the browser.
// The app always starts in the dark theme (ThemeService): apply it now so nothing flashes light.
document.documentElement.classList.add('dark');
