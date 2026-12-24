import type { Metadata } from "next";
import { PublicHeader } from "../../components/PublicHeader";
import { pageMeta } from "../../lib/seo";

export const metadata: Metadata = pageMeta({
  title: "Privacy",
  description: "What zeqqat.com stores, what it never shows an AI agent, and what stays on your own server when you self-host Zeqqat.",
  path: "/privacy",
});

// Plain-language privacy notice for the hosted zeqqat.com. A self-hosted
// install keeps everything on its own server and is governed by whoever runs it.
export default function Privacy() {
  return (
    <div className="zq">
      <PublicHeader />
      <main className="zq-body" style={{ maxWidth: 760 }}>
        <p className="zq-kicker">Legal</p>
        <h1 className="zq-h">
          Privacy<span className="dot">.</span>
        </h1>
        <p className="zq-sub">
          This covers the hosted service at zeqqat.com. If you self-host Zeqqat, your data stays on your own server
          and this page does not apply to it. The one thing it sends us is an{" "}
          <a href="/i/docs/self-host#ping">anonymous install ping</a>, which you can turn off.
        </p>

        <section className="zq-block">
          <h2 className="zq-block-t">What we store</h2>
          <ul className="zq-steps">
            <li>Your account: the name, email address and profile picture your sign-in provider shares with us, and your username.</li>
            <li>
              The email address you give an AI that asks to connect to Zeqqat for you. It is deleted within about a day if you
              don&rsquo;t finish.
            </li>
            <li>
              The API keys and sign-in tokens for the apps you connect, such as GitHub, Coolify, Google Analytics or
              Search Console. They are encrypted before they are stored and are never shown to you, to anyone else, or
              to any AI agent.
            </li>
            <li>
              A log of what your agents do through Zeqqat: which tool was called, when, by which agent, the reason it
              gave, and the request and response with secrets removed. This is the Activity log you see in the dashboard.
            </li>
          </ul>
        </section>

        <section className="zq-block">
          <h2 className="zq-block-t">What we do with it</h2>
          <ul className="zq-steps">
            <li>We use it only to run the service for you: sign you in, make the calls your agents ask for, and show you the log.</li>
            <li>We do not sell your data and we do not use it to train AI models.</li>
            <li>
              Website analytics use a self-hosted Umami instance that does not track you across sites. Your browser keeps the site you first came from and the first page you saw for up to 30
              days, and when you sign up, Umami records them with the AI app you connected, so we know which pages and links bring people in. It also records when your first tool call through
              Zeqqat works, under a code derived from your account, never your name or email. On the public pages, Umami records clicks and scrolling for heatmaps and session replays.
            </li>
            <li>
              The public pages (the home page, blog and docs) also use Google Analytics, which sets cookies, to measure
              which pages people find through search. Pages you see after signing in don&rsquo;t load it.
            </li>
          </ul>
        </section>

        <section className="zq-block">
          <h2 className="zq-block-t">Google Analytics and Search Console</h2>
          <ul className="zq-steps">
            <li>
              When you connect Google Analytics or Search Console, you sign in with Google and approve read-only access
              to your Analytics reports and access to Search Console for your verified sites. Zeqqat keeps the sign-in
              token, encrypted, and nothing else from your Google account.
            </li>
            <li>
              Zeqqat reads your Google data only when an AI agent you connected calls one of these apps&rsquo; tools,
              and only to answer that call for you. The request and response appear in your Activity log, which only
              you and the members of your account can see.
            </li>
            <li>
              We do not sell Google data, share it with anyone else, use it for advertising, or use it to train AI
              models. People at Zeqqat do not read it, except with your permission, for security, or where the law
              requires it.
            </li>
            <li>
              Zeqqat&rsquo;s use and transfer of information received from Google APIs follows the{" "}
              <a href="https://developers.google.com/terms/api-services-user-data-policy">
                Google API Services User Data Policy
              </a>
              , including the Limited Use requirements.
            </li>
            <li>
              You can remove the connection in Zeqqat at any time, which deletes the stored token, and you can also
              revoke Zeqqat&rsquo;s access in your Google Account settings.
            </li>
          </ul>
        </section>

        <section className="zq-block">
          <h2 className="zq-block-t">Your choices</h2>
          <ul className="zq-steps">
            <li>You can remove any connected app and its keys from the dashboard at any time.</li>
            <li>
              To delete your account and its data, or for any privacy question, open an issue at
              github.com/zeqqat/zeqqat or report it privately through the repository&rsquo;s Security tab.
            </li>
          </ul>
        </section>

        <p className="zq-note">Last updated December 2026. This page may change as Zeqqat grows.</p>
      </main>
    </div>
  );
}
