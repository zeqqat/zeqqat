import type { Metadata } from "next";
import { PublicHeader } from "../../components/PublicHeader";
import { pageMeta } from "../../lib/seo";

export const metadata: Metadata = pageMeta({
  title: "Terms",
  description: "The terms for the hosted service at zeqqat.com, in plain language. The Zeqqat code itself is open source under Apache 2.0.",
  path: "/terms",
});

// Plain-language terms for the hosted zeqqat.com. The code itself is under
// the Apache License 2.0; these terms cover only the hosted service.
export default function Terms() {
  return (
    <div className="zq">
      <PublicHeader />
      <main className="zq-body" style={{ maxWidth: 760 }}>
        <p className="zq-kicker">Legal</p>
        <h1 className="zq-h">
          Terms<span className="dot">.</span>
        </h1>
        <p className="zq-sub">
          These terms cover the hosted service at zeqqat.com. The Zeqqat source code is open source under the Apache
          License 2.0, and self-hosted installs are run by whoever installs them.
        </p>

        <section className="zq-block">
          <h2 className="zq-block-t">The service</h2>
          <ul className="zq-steps">
            <li>
              It is provided as is, without warranties. We work to keep it available and secure, but we cannot promise
              it will never be down or never have bugs.
            </li>
            <li>
              Zeqqat acts on the apps you connect only through the keys you add and the permissions you set. You are
              responsible for what you allow your agents to do.
            </li>
          </ul>
        </section>

        <section className="zq-block">
          <h2 className="zq-block-t">Your use</h2>
          <ul className="zq-steps">
            <li>Only connect servers and keys you are allowed to use.</li>
            <li>Do not use Zeqqat to attack, overload or get unauthorized access to any system, including zeqqat.com itself.</li>
            <li>
              If you connect a YouTube channel, you also agree to{" "}
              <a href="https://www.youtube.com/t/terms">YouTube&rsquo;s Terms of Service</a>, and that the videos you upload
              are yours to publish and follow YouTube&rsquo;s rules.
            </li>
            <li>We may suspend accounts that break these terms or put other users at risk.</li>
          </ul>
        </section>

        <section className="zq-block">
          <h2 className="zq-block-t">If something goes wrong</h2>
          <ul className="zq-steps">
            <li>
              If you have a concern, please talk to us first. Most problems are solved quickly that way, and we will
              always try to make things right.
            </li>
            <li>
              If a dispute can&rsquo;t be settled informally, we both agree to try arbitration first, before going to
              court.
            </li>
            <li>
              Any dispute that still needs a court is handled in a jurisdiction of our choosing, and these terms are
              read under its laws.
            </li>
          </ul>
        </section>

        <section className="zq-block">
          <h2 className="zq-block-t">Leaving</h2>
          <ul className="zq-steps">
            <li>You can stop using zeqqat.com at any time, or move to your own self-hosted install.</li>
          </ul>
        </section>

        <p className="zq-note">Last updated December 2026. See also the <a href="/privacy">privacy notice</a>.</p>
      </main>
    </div>
  );
}
