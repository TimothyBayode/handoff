import PolicyLayout from '../components/policy-layout'

export default function PrivacyPolicyPage() {
  return (
    <PolicyLayout
      title="Privacy Policy"
      updated="December 31, 2026"
      lede="Handoff is a marketplace for hosted AI agents. You can browse the catalogue and the public sample without an account, sign in with Pi, buy a job credit, run a hosted job on input you provide, review drafts, and export the drafts you approve. This policy explains what information Handoff handles, how it is used, and the choices you have."
    >
      <section className="landing-card policy-card">
        <h2>Browsing and browser storage</h2>
        <p>
          You can browse the marketplace and compare the public sample without signing in. Search terms,
          filters, and saved agents stay in page memory for that visit and reset when you reload or close the page.
        </p>
        <p>
          We keep a small amount of data in your browser: your light or dark appearance preference in
          localStorage, and your Ask Grid conversation history in localStorage under your account on this
          device. After sign-in, your Handoff session token and CSRF token may also be kept in sessionStorage
          when Pi Browser withholds cookies; session storage is cleared when the browser session ends.
        </p>
        <p>
          The landing page embeds a video from YouTube using youtube-nocookie.com. When that embed loads,
          YouTube and Google may receive technical information such as your IP address and browser details
          under their own policies. We do not use advertising or analytics trackers.
        </p>
      </section>

      <section className="landing-card policy-card">
        <h2>Pi account and sign-in</h2>
        <p>
          Accounts are optional. When you choose Continue with Pi, Handoff asks Pi for your Pi username and,
          when you buy or recover a payment, permission to use Pi payments. Pi gives the browser an access token
          that Handoff&apos;s server verifies with Pi; the access token is never stored. We store your
          app-specific Pi UID, your Pi username if Pi provides one, session metadata, and the scopes granted to
          the session.
        </p>
        <p>
          A session lasts up to one hour. We set an HttpOnly session cookie and may keep the session token and
          CSRF token in sessionStorage as a fallback when Pi Browser withholds cookies. Signing out ends the
          server session and clears the stored session token.
        </p>
        <p>
          Desktop sign-in uses a QR code. The QR code contains a single-use approval link, not your Pi wallet
          or payment secrets. You approve the sign-in from a Pi Browser session on your phone. The code expires
          after five minutes, and Handoff stores hashed versions of the sign-in code and polling token.
        </p>
      </section>

      <section className="landing-card policy-card">
        <h2>Payments and job credits</h2>
        <p>
          Payments are processed on Pi Network. When you buy a job credit, Handoff creates a purchase intent
          with the server-set price, memo, and metadata, and Pi handles the checkout. Handoff&apos;s server
          verifies a completed payment with Pi before adding the credit. We store payment records such as the
          Pi payment ID, transaction hash, amount, memo, network, state, and timestamps, along with your credit
          balance and history.
        </p>
        <p>
          Handoff does not receive or store your Pi wallet passphrase, seed phrase, or private keys. Retrying a
          payment confirmation does not create an extra credit. Pending checkout records may remain visible
          until they expire, and cancelled or unconfirmed payments do not grant a credit.
        </p>
      </section>

      <section className="landing-card policy-card">
        <h2>Hosted jobs, inputs, drafts, and exports</h2>
        <p>
          When you run a hosted job, the input you paste or upload is sent to Handoff&apos;s server and stored
          so the bot can process it and show you drafts for review and export. Inputs are limited to 256 KB. A
          job record includes the input name, the uploaded input, the analysis report, timestamps, and the
          expiry time.
        </p>
        <p>
          To compose drafts, Handoff sends only the minimal draft rows needed for that bot to the hosted AI
          provider configured on the server. Depending on the workflow, this can include row data, message or
          notes text, due-date context, priority, age, facts, or questions needed to produce the draft. Handoff
          never sends your Pi wallet credentials, payment secrets, or Pi access token to the provider. Provider
          failures do not fall back to another provider.
        </p>
        <p>
          Reviewing a draft changes its state to approved or dismissed. Exporting stores the text you approved
          so it can be downloaded. Uploaded inputs, job records, drafts, and exports are retained until the job
          expires, following the server&apos;s HANDOFF_JOB_RETENTION_DAYS setting (1-365 days; default 30 days).
          After expiry, those records are deleted from Handoff&apos;s server.
        </p>
        <p>
          Credit balances, payment records, and pending checkout records are kept separately from jobs so
          purchase and credit history remain accurate.
        </p>
      </section>

      <section className="landing-card policy-card">
        <h2>Ask Grid and the public sample</h2>
        <p>
          Ask Grid sends your message and recent conversation context to Handoff&apos;s server so it can match
          your request against the live catalogue. It does not send Ask Grid messages to the hosted job AI
          provider. Ask Grid conversation history is stored in your browser&apos;s localStorage under your
          account on this device, not in Handoff&apos;s commerce database.
        </p>
        <p>
          The public sample brief uses only Handoff&apos;s fixed sample fixtures. It accepts no user input and
          never reads or receives your uploaded inputs or drafts.
        </p>
      </section>

      <section className="landing-card policy-card">
        <h2>How we use information</h2>
        <ul>
          <li>Provide the marketplace, Pi sign-in, job credits, hosted jobs, draft review, exports, Ask Grid, and the public sample.</li>
          <li>Verify identity and payment completion, prevent duplicate credits and fraud, and enforce rate limits.</li>
          <li>Secure the service, troubleshoot failures, and respond to support requests.</li>
          <li>Comply with applicable law and enforce our Terms of Use.</li>
        </ul>
      </section>

      <section className="landing-card policy-card">
        <h2>When we share information</h2>
        <p>
          We do not sell your personal information. We share information only as needed to run Handoff: with
          Pi Network for sign-in and payments; with the hosted AI provider configured for job drafting; with
          hosting, database, and network providers that store and deliver the service; and with authorities or
          other parties when required by law or necessary to protect Handoff, our users, or the public.
        </p>
        <p>
          Those providers process information on Handoff&apos;s behalf or under their own terms. Our hosting
          providers may keep ordinary access logs such as IP addresses, request times, and browser details.
        </p>
      </section>

      <section className="landing-card policy-card">
        <h2>Retention, your choices, and deletion</h2>
        <p>
          Uploaded job inputs, drafts, and exports are deleted when the job expires. Account, credit, payment,
          and session records are kept while your account is active and as needed to operate Handoff, resolve
          payment issues, and prevent duplicate credits. Expired sessions and used desktop sign-in codes are
          cleaned up.
        </p>
        <p>
          You can browse without signing in, clear localStorage and sessionStorage in your browser, sign out at
          any time, and choose not to upload sensitive information to a hosted job. Do not upload passwords,
          private keys, payment secrets, or other highly sensitive information you are not comfortable sending
          to a hosted AI provider.
        </p>
        <p>
          To request access to, correction of, or deletion of your account data, contact us at{' '}
          <a href="mailto:hello@timothybayode.xyz">hello@timothybayode.xyz</a>. We may need to confirm that you
          control the Pi account before acting. Some records may be kept where required by law or to resolve
          payment disputes.
        </p>
      </section>

      <section className="landing-card policy-card">
        <h2>Security</h2>
        <p>
          Handoff uses HTTPS, an HttpOnly session cookie, CSRF protection for authenticated writes, same-origin
          checks, hashed session and desktop-login tokens, and rate limits on sign-in and desktop-login
          endpoints. No system is completely secure, so use a device you trust and sign out on shared devices.
        </p>
      </section>

      <section className="landing-card policy-card">
        <h2>Changes to this policy</h2>
        <p>
          We may update this policy as Handoff changes. We will post the updated version on this page with a new
          date. Continued use of Handoff after an update means you accept the updated policy. If you have
          questions about this policy or our Terms of Use, contact us.
        </p>
      </section>

      <section className="landing-card policy-card" id="contact">
        <h2>Contact</h2>
        <p>
          Email <a href="mailto:hello@timothybayode.xyz">hello@timothybayode.xyz</a> for privacy questions, data
          requests, or support. See also our <a href="/terms-of-use/">Terms of Use</a>.
        </p>
      </section>
    </PolicyLayout>
  )
}
