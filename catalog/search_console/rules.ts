// Zeqqat's custom logic for Search Console (@zeqqat/search_console): the
// same Google error words as Google Analytics (catalog/google_analytics/rules.ts).

import { googleRules } from "../google_analytics/rules";

export const searchConsoleRules = googleRules("Search Console", "access to Search Console");
