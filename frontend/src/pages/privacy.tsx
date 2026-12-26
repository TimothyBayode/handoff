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
          hire records, and paired devices in its commerce database. Payments
          are processed on Pi Network. Handoff does not store your Pi wallet
          passphrase. Your hosting provider may retain ordinary access logs such
          as IP addresses and request times.
        </p>
        <p>
          Handoff also runs a fixed public shared sample brief on its server so
          visitors can compare hosted bot prices, measured server processing
          time, and rubric-checked sample output before hiring. That public
          sample uses only Handoff&apos;s fixed sample fixtures; it never reads or
          receives files or drafts from the local workspace.
        </p>
      </section>

      <section>
        <h2>Local backend</h2>
        <p>
          Handoff&apos;s separate local backend stores imported CSV files,
          permission grants, runs, reminder drafts, approvals, exports, and
          activity in a local SQLite database. That data is not included in the
          public frontend build. The database is not encrypted by Handoff, so it
          should be protected with operating-system access controls and disk
          encryption.
        </p>
      </section>

      <section>
        <h2>Drafting and payments</h2>
        <p>
          Local-model drafting is used only when an operator explicitly
          configures a local model. Handoff does not send reminders or verify
          invoice payment status on Pi Network. Pi purchases unlock 30-day access
          to the hosted bot you hired, and payment approval and completion are
          confirmed with Pi Network before access is granted. Hire details and
          exports reflect the records on your account. The local backend and
          hosted commerce service keep separate data stores.
        </p>
      </section>

      <section id="contact">
        <h2>Contact</h2>
        <p>
          <a href="mailto:kuskomanass@gmail.com">kuskomanass@gmail.com</a>
        </p>
      </section>
    </main>
  )
}
