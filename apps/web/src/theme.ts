// The look of the whole app, in one place (21 Dec trial, at the humans' request).
// 'winter': the painted winter scene behind every page, frosted-glass panels, Poppins, the
// snowflake logo with "Link" in light blue, and snow falling everywhere.
// 'black': the black design from 20 Dec. Switch back by changing the one word below.
export type Theme = 'winter' | 'black';

function chosenTheme(): Theme {
  return 'winter';
}

export const THEME: Theme = chosenTheme();
export const WINTER = THEME === 'winter';
