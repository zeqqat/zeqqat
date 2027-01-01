import type { Metadata } from "next";
import { PublicHeader } from "../../components/PublicHeader";
import { pageMeta } from "../../lib/seo";

export const metadata: Metadata = pageMeta({
  title: "Privacy",
  description: "What zeqqat.com stores, how it is protected and shared, how long it is kept, and how to delete it.",
  path: "/privacy",
});

// Plain-language privacy notice for the hosted zeqqat.com only. The Google
// section answers Google's OAuth review point by point: what is accessed,
// stored, shared, how it is protected, how long it is kept, how to delete it.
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
          This covers the hosted service at zeqqat.com.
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
              The API keys and sign-in tokens for the apps you connect, such as GitHub, Coolify, Google Analytics,
              Search Console or YouTube. They are encrypted before they are stored and are never shown to you, to anyone else, or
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
              If you have Zeqqat run a loop on a schedule, what its steps read in your apps goes to the AI model you pick for it, through{" "}
              <a href="https://openrouter.ai/privacy">OpenRouter</a>. Zeqqat asks OpenRouter to use only companies that don&rsquo;t collect it, except for free models, which may. Zeqqat itself removes
              what a lap read when the lap ends.
            </li>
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
              to your Analytics reports and access to Search Console for your verified sites. Zeqqat reads your Google
              data only when an AI app or a loop you set up calls one of these apps&rsquo; tools, and only to answer
              that call for you.
            </li>
            <li>
              <b>What we store.</b> We store your Google sign-in token in encrypted form. Your Activity log keeps a copy
              of the results Zeqqat provides to your AI app, with secrets removed, and your loops keep the results of
              their runs. These may include data from your Google account.
            </li>
            <li>
              <b>How your data is shared.</b> Your Google data is provided to the AI app you connect, at your request, and to
              the AI model you pick when you have Zeqqat run a loop on a schedule.
              Loops you set up can also pass data between the apps you choose, at your direction. We do not sell your
              Google data, use it for advertising, or use it to train AI models.
            </li>
            <li>
              <b>How we protect your data.</b> Sign-in tokens and keys are encrypted using AES-256, and data is sent over
              HTTPS. Your Activity log is available only to members of your account. We access your Google data only with
              your permission, for security purposes, or to comply with the law, and we will notify you each time, as
              permitted by law.
            </li>
            <li>
              <b>How long we keep your data.</b> We keep your data for as long as you have an account. You can disconnect
              Google at any time, which deletes your sign-in token. Your past activity remains available in your
              Activity log. When you delete a workspace, its activity stays there for 90 days and is then deleted.
              Deleting your organization or account deletes all the data in it. To delete your account,
              email <a href="mailto:gaita@zeqqat.com">gaita@zeqqat.com</a>.
            </li>
            <li>
              Zeqqat&rsquo;s use and transfer of information received from Google APIs follows the{" "}
              <a href="https://developers.google.com/terms/api-services-user-data-policy">
                Google API Services User Data Policy
              </a>
              , including the Limited Use requirements.
            </li>
            <li>You can also revoke Zeqqat&rsquo;s access in your Google Account settings.</li>
          </ul>
        </section>

        <section className="zq-block">
          <h2 className="zq-block-t">YouTube</h2>
          <ul className="zq-steps">
            <li>
              Zeqqat uses YouTube API Services to connect your channel. By connecting it you also agree to{" "}
              <a href="https://www.youtube.com/t/terms">YouTube&rsquo;s Terms of Service</a>. Google&rsquo;s own handling of
              your data is in the <a href="https://policies.google.com/privacy">Google Privacy Policy</a>.
            </li>
            <li>
              <b>What we access.</b> When you connect a channel, you sign in with Google and approve access to it. Zeqqat
              reads the channel&rsquo;s name, its videos, their details and their public numbers (views, likes, comment
              counts). It uploads videos, changes their title, description, thumbnail and who can see them, and deletes
              videos only if you turn that on. Zeqqat does this only when an AI app or a loop you set up asks for it.
            </li>
            <li>
              <b>Your videos.</b> A video you upload goes to YouTube, either straight from your computer or through Zeqqat
              from the link you give. We don&rsquo;t keep a copy.
            </li>
            <li>
              <b>What we store.</b> Your sign-in token, encrypted with AES-256, and the name and ID of your channel. Your
              Activity log keeps what your AI asked for, and YouTube&rsquo;s answers for 30 days. A loop that tracks a
              number from your channel, such as views, keeps that number for as long as the channel is connected. Notes your
              AI writes in a loop stay until you delete the loop.
            </li>
            <li>
              <b>How it is shared.</b> YouTube&rsquo;s answers go to the AI app you connect, at your request, to the
              apps you choose in your own loops, and to the AI model you pick when you have Zeqqat run a loop on a schedule. We don&rsquo;t sell them, use them for advertising, or use them to train AI
              models.
            </li>
            <li>
              <b>Disconnecting.</b> Remove the channel in your dashboard at any time. That deletes your sign-in token,
              YouTube&rsquo;s answers in your Activity log and the numbers your loops kept from it. You can also take Zeqqat&rsquo;s access away on Google&rsquo;s{" "}
              <a href="https://myaccount.google.com/connections">connections page</a>, or email{" "}
              <a href="mailto:gaita@zeqqat.com">gaita@zeqqat.com</a> and we delete your YouTube data within 7 days.
            </li>
            <li>
              Zeqqat&rsquo;s use and transfer of information received from Google APIs follows the{" "}
              <a href="https://developers.google.com/terms/api-services-user-data-policy">
                Google API Services User Data Policy
              </a>
              , including the Limited Use requirements.
            </li>
          </ul>
        </section>

        <section className="zq-block">
          <h2 className="zq-block-t">Your choices</h2>
          <ul className="zq-steps">
            <li>You can remove any connected app and its keys from the dashboard at any time.</li>
            <li>
              To delete your account and its data, or for any privacy question, email{" "}
              <a href="mailto:gaita@zeqqat.com">gaita@zeqqat.com</a>.
            </li>
          </ul>
        </section>

        <p className="zq-note">Last updated December 2026. This page may change as Zeqqat grows.</p>
      </main>
    </div>
  );
}
