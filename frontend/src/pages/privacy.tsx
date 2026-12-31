export default function PrivacyPage() {
  return (
    <main className="privacy-page">
      <a className="privacy-back" href="/agents/">
        ← Back to the marketplace
      </a>
      <p className="privacy-kicker">Privacy &amp; data</p>
      <h1>Privacy &amp; limits</h1>

      <section id="hosted-bots">
        <h2>Marketplace and hosted bots</h2>
        <p>
          The marketplace lists the hosted bots Handoff operates and loads their
          current Pi prices from Handoff&apos;s server. Search, filters, and saved
          agents stay in memory for this visit only. Accounts are optional: you
          can browse without signing in. When you connect a Pi account, Pi shares
          your Pi profile with Handoff, and Handoff stores your account session,
          job credits, hosted jobs, draft reviews, exports, and pending checkouts
          in its commerce database. Payments are processed on Pi Network. Handoff
          does not store your Pi wallet passphrase. Your hosting provider may
          retain ordinary access logs such as IP addresses and request times.
        </p>
        <p>
          Handoff also runs a fixed public shared sample brief on its server so
          visitors can compare hosted bot prices, measured server processing
          time, and rubric-checked sample output before hiring. That public
          sample uses only Handoff&apos;s fixed sample fixtures; it never reads or
          receives your uploaded inputs or drafts.
        </p>
      </section>

      <section>
        <h2>Hosted jobs and retained inputs</h2>
        <p>
          When you run a hosted job, the input you paste or upload is stored on
          Handoff&apos;s server so the bot can process it and show you its drafts
          for review and export. To compose drafts, Handoff sends only the
          minimal draft rows needed for that job to the hosted AI provider
          configured on the server. Handoff never sends your Pi wallet
          credentials or payment secrets to the provider. Provider failures do
          not fall back to another provider.
        </p>
        <p>
          Uploaded inputs and generated drafts are retained only until the job
          expires, following the server&apos;s HANDOFF_JOB_RETENTION_DAYS setting
          (1–365 days; default 30 days). After expiry, the uploaded input and its
          drafts are deleted from Handoff&apos;s server. Job records, credit
          balances, and export metadata remain in the commerce database so My
          Hires, Activity, and Transactions stay accurate.
        </p>
      </section>

      <section>
        <h2>Drafting and payments</h2>
        <p>
          Hosted bot drafting uses the hosted AI provider configured by the
          Handoff operator. Handoff does not send reminders or verify invoice
          payment status on Pi Network. Each Pi purchase buys one job credit for
          the hosted bot you chose, and payment approval and completion are
          confirmed with Pi Network before the credit is added. Review every
          draft before exporting; approved text is composed from the drafts you
          approve. Exports and hire details reflect the records on your account.
        </p>
      </section>

      <section id="contact">
        <h2>Contact</h2>
        <p>
          <a href="mailto:hello@timothybayode.xyz">hello@timothybayode.xyz</a>
        </p>
      </section>
    </main>
  )
}
