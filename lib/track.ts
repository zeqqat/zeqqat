// Send one custom event to zeqqat.com's Umami from the browser. Does nothing
// when the Umami tag isn't on the page (local, self-hosted) or a blocker
// removed it. Event names stay under 50 characters and values under 500,
// Umami's own limits.
type Umami = { track: (event: string, data?: Record<string, string>) => Promise<unknown> | void };

export function track(event: string, data?: Record<string, string>): void {
  try {
    const umami = (window as unknown as { umami?: Umami }).umami;
    void umami?.track(event, data);
  } catch {}
}
