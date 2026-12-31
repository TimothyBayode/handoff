import PolicyLayout from '../components/policy-layout'

export default function TermsOfUsePage() {
  return (
    <PolicyLayout
      title="Terms of Use"
      updated="December 31, 2026"
      lede="These Terms of Use govern your access to and use of Handoff, including the marketplace, hosted bots, Pi sign-in, job credits, hosted jobs, draft review, exports, Ask Grid, and the public sample. By using Handoff, you agree to these terms. If you do not agree, do not use Handoff."
    >
      <section className="landing-card policy-card">
        <h2>Using Handoff</h2>
        <p>
          Handoff lets you browse hosted bots, compare them, sign in with Pi, buy a job credit for a hosted bot,
          run one hosted job per credit on input you provide, review up to five generated drafts, and export
          text from drafts you approve. Reviewing and exporting drafts from that job is included. Running
          another job or revising the input requires another credit.
        </p>
        <p>
          Ask Grid helps you search and compare the live catalogue. It is a discovery tool, not a guarantee
          that a bot is suitable for a particular task. The public sample brief is a fixed demonstration; it is
          not a hosted job and does not process your input.
        </p>
      </section>

      <section className="landing-card policy-card">
        <h2>Accounts and sign-in</h2>
        <p>
          You need a Pi account to sign in, buy credits, and run hosted jobs. You must be authorized to use that
          Pi account and able to enter into these terms. You are responsible for activity under your Handoff
          account and for keeping your device and Pi account secure. Tell us promptly if you believe someone
          else has access to your account. Pi sign-in sessions last up to one hour, and you can sign out at any
          time.
        </p>
        <p>
          Pi sign-in and desktop QR approval work through Pi Browser and Pi Network. Your use of Pi is also
          subject to Pi&apos;s terms and policies.
        </p>
      </section>

      <section className="landing-card policy-card">
        <h2>Job credits and payments</h2>
        <p>
          Each hosted bot has a Pi price for one job. The price, memo, and payment metadata are set by
          Handoff&apos;s server and shown before checkout. Payments are processed on Pi Network. Handoff verifies
          a completed payment with Pi before adding a job credit. One completed payment buys one job credit for
          the selected bot on the selected network. Retrying a confirmation does not grant a second credit, and
          a cancelled or unconfirmed payment grants no credit.
        </p>
        <p>
          Credits are consumed when a hosted job starts. If the hosted AI provider fails or returns invalid
          output, Handoff marks the job failed and returns the reserved credit to your account. If your input is
          invalid or contains no qualifying items, no credit is used. Credits have no cash value, are not
          transferable, and can be used only for the bot and network shown on the credit. Price changes do not
          change credits you already bought.
        </p>
        <p>
          Except for the automatic credit return described here, payments are final unless applicable law or
          Pi&apos;s policies require otherwise. Pending checkout records may expire if a purchase is not
          completed. Handoff does not store your Pi wallet passphrase, seed phrase, or private keys; never share
          those with anyone, including someone claiming to represent Handoff.
        </p>
      </section>

      <section className="landing-card policy-card">
        <h2>Your inputs, drafts, and exports</h2>
        <p>
          You keep ownership of the input you upload or paste. You give Handoff permission to store and process
          that input, send the minimal draft rows needed for the selected bot to the hosted AI provider, and
          store the resulting drafts and exports so you can review and download them. Our{' '}
          <a href="/privacy-policy/">Privacy Policy</a> explains the retention period and the providers involved.
        </p>
        <p>
          Only upload input you have the right to use and share. Do not upload passwords, private keys, payment
          secrets, or other highly sensitive information you are not comfortable sending to a hosted AI
          provider. Do not upload another person&apos;s confidential information without permission.
        </p>
        <p>
          Hosted drafting uses an AI model and can produce inaccurate, incomplete, or inappropriate text. Review
          every draft before you export or rely on it. You are responsible for what you send, publish, or act
          on. Handoff does not send emails, messages, invoices, reminders, or payments on your behalf; it stores
          drafts and exports that you choose to approve and download.
        </p>
      </section>

      <section className="landing-card policy-card">
        <h2>Acceptable use</h2>
        <p>You agree not to:</p>
        <ul>
          <li>Violate any law or third-party rights, or use Handoff to send spam, phishing, fraud, harassment, or deceptive messages.</li>
          <li>Upload malware or content that is illegal, abusive, or infringing.</li>
          <li>Bypass sign-in, CSRF, origin, rate-limit, or other access controls, or probe, scan, or interfere with the service or other users&apos; accounts.</li>
          <li>Scrape or overload the service, or misrepresent your identity or affiliation with Handoff or another person.</li>
        </ul>
      </section>

      <section className="landing-card policy-card">
        <h2>AI and third-party services</h2>
        <p>
          Hosted job drafting depends on the hosted AI provider configured by Handoff&apos;s operator. Provider
          failures do not fall back to a different provider; the job fails and your credit is returned.
        </p>
        <p>
          Handoff also relies on Pi Network, hosting and database providers, and embedded services such as the
          YouTube video on the landing page. Those services are operated by third parties and governed by their
          own terms and privacy policies. We are not responsible for third-party services or for their
          availability or output. We do not control the Pi blockchain or wallet transactions.
        </p>
      </section>

      <section className="landing-card policy-card">
        <h2>Availability and changes</h2>
        <p>
          Handoff is provided on an as-available basis. We may change, suspend, or discontinue all or part of
          Handoff, including a hosted bot, workflow, price, retention period, or feature, when needed for
          operations, security, legal, or abuse reasons. We try to keep the service working, but we do not
          guarantee uninterrupted or error-free operation. Features may be unavailable in some regions or Pi
          environments.
        </p>
        <p>
          We may suspend or end your access if you violate these terms, create risk for Handoff or others, or
          if required by law. Unused credits have no cash value and may be forfeited if your account is
          terminated for a violation of these terms, to the extent permitted by law.
        </p>
      </section>

      <section className="landing-card policy-card">
        <h2>Disclaimers</h2>
        <p>
          To the fullest extent permitted by law, Handoff is provided &quot;as is&quot; and &quot;as
          available&quot; without warranties of any kind, whether express or implied, including warranties of
          merchantability, fitness for a particular purpose, accuracy, and non-infringement. AI-generated drafts
          may be wrong, incomplete, or unsuitable. Handoff does not provide legal, financial, tax, medical, or
          other professional advice. You are responsible for reviewing outputs and for decisions you make based
          on them.
        </p>
        <p>
          Some places do not allow certain warranty exclusions, so some of these exclusions may not apply to
          you. Nothing in these terms limits rights you have under mandatory consumer law.
        </p>
      </section>

      <section className="landing-card policy-card">
        <h2>Limitation of liability</h2>
        <p>
          To the fullest extent permitted by law, Handoff and its operator will not be liable for indirect,
          incidental, special, consequential, exemplary, or punitive damages, or for lost profits, revenues,
          data, goodwill, or business opportunities arising from or related to your use of Handoff. To the
          fullest extent permitted by law, the total liability of Handoff and its operator for any claim arising
          from or related to Handoff will not exceed the amount you paid to Handoff for the job credit or
          purchase giving rise to the claim. These limits do not apply where liability cannot be limited by law.
        </p>
      </section>

      <section className="landing-card policy-card">
        <h2>Changes to these terms</h2>
        <p>
          We may update these terms as Handoff changes. We will post the updated terms on this page with a new
          date. If you continue to use Handoff after an update, you accept the updated terms. If you do not
          agree, stop using Handoff and do not buy new credits.
        </p>
      </section>

      <section className="landing-card policy-card" id="contact">
        <h2>Contact</h2>
        <p>
          Email <a href="mailto:hello@timothybayode.xyz">hello@timothybayode.xyz</a> with questions about these
          terms or support requests. See also our <a href="/privacy-policy/">Privacy Policy</a>.
        </p>
      </section>
    </PolicyLayout>
  )
}
