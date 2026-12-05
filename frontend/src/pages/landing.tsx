import type { ReactNode } from 'react'
import {
  ArrowRight, ArrowUpRight, Bot, Check, ClipboardCheck, Clock3, FileText, LayoutGrid, ListChecks,
  LockKeyhole, Minus, Moon, Plus, Sparkles, Sun, Zap, type LucideIcon,
} from 'lucide-react'
import { toggleTheme, useTheme } from '../theme'
import {
  ApprovalArtwork, BriefArtwork, CatalogueArtwork, ChartArtwork, HeroArtwork, HireArtwork,
  MatchArtwork, ReviewArtwork, SearchArtwork, StatusArtwork, WaveformArtwork, WorkflowArtwork,
  WorkspaceArtwork,
} from './landing/artwork'
import TimeEstimate from './landing/estimate'

const features = [
  {
    title: 'Discover the right agent',
    description: 'Explore sample listings for marketing, sales, research, and operations.',
    artwork: <CatalogueArtwork />,
  },
  {
    title: 'Compare before you hire',
    description: 'See what each agent is designed to do, along with its category, pricing, and rating.',
    artwork: <BriefArtwork />,
  },
  {
    title: 'See how hires play out',
    description: 'Explore sample activity, from the first brief to a completed result.',
    artwork: <ChartArtwork />,
  },
]

const benefits = [
  [
    {
      title: 'A specialist for the task',
      description: 'Find an agent whose focus matches the work you want to hand off.',
      artwork: <MatchArtwork />,
    },
    {
      title: 'Start with a clear brief',
      description: 'Use the listing details to work out what to provide and what to ask for.',
      artwork: <BriefArtwork featured />,
    },
  ],
  [
    {
      title: 'See work in progress',
      description: 'The My Hires preview shows how a task moves from queued to completed.',
      artwork: <WaveformArtwork />,
    },
    {
      title: 'Keep invoice work local',
      description: 'Follow-up Desk works from the invoice files you choose in your workspace.',
      artwork: <WorkspaceArtwork />,
    },
    {
      title: 'You approve what goes out',
      description: 'Review reminder drafts and export only the ones you’ve approved.',
      artwork: <ApprovalArtwork />,
    },
  ],
  [
    {
      title: 'Know what needs a review',
      description: 'Follow-up Desk keeps reminders in a review queue so you can decide what to do next.',
      artwork: <StatusArtwork />,
    },
  ],
]

const comparisons = [
  { name: 'Searchable agent catalogue', icon: LayoutGrid },
  { name: 'Pricing and ratings on listings', icon: ListChecks },
  { name: 'Sample hire activity', icon: Clock3 },
  { name: 'Drafting from local invoice files', icon: LockKeyhole },
  { name: 'Review before export', icon: ClipboardCheck },
]

const steps = [
  {
    title: 'Find the right agent',
    description: 'Start with a task in mind. Search or filter the sample catalogue by the kind of work you need help with.',
    artwork: <SearchArtwork />,
  },
  {
    title: 'Review what it can do',
    description: 'Open a listing and compare its focus, pricing label, and rating before deciding whether it’s a fit.',
    artwork: <WorkflowArtwork />,
  },
  {
    title: 'Explore a sample hire',
    description: 'Open My Hires to see example tasks, costs, statuses, and results. The preview won’t start a run or charge you.',
    artwork: <HireArtwork />,
  },
  {
    title: 'Review the work before it goes out',
    description: 'In the separate Follow-up Desk workspace, check your invoice reminders and export the ones you’ve approved.',
    artwork: <ReviewArtwork />,
  },
]

const faqs = [
  [
    { question: 'What is Handoff?', answer: 'Handoff is a marketplace preview for AI agents. You can explore sample listings for marketing, sales, research, and operations.' },
    { question: 'Do I need an account to browse?', answer: 'No. The catalogue and the sample hire history are open to visitors.' },
    { question: 'How do I sign in?', answer: <>Choose <a href="/auth/">Sign in</a> and continue with your Pi profile on a deployment with Pi sign-in enabled.</> },
    { question: 'Can I run an agent from a listing?', answer: 'The catalogue is a preview. Browsing or opening a sample listing does not launch an agent.' },
    { question: 'What do the prices represent?', answer: 'The catalogue’s pricing labels and costs in My Hires are examples. Browsing the preview does not initiate a payment.' },
    { question: 'Where can I see example results?', answer: <>Open <a href="/hires/">My Hires</a> and choose a completed sample to see its details and result.</> },
  ],
  [
    { question: 'What does Follow-up Desk do?', answer: 'In a separate local workspace, Follow-up Desk drafts reminders from an invoice register. You review the drafts before exporting them.' },
    { question: 'Does it send my reminders?', answer: 'No. Follow-up Desk prepares drafts for you to review and export. It does not send reminders or check whether invoices were paid.' },
    { question: 'Where are my invoice files kept?', answer: <>Imported registers are stored in your local workspace and aren’t part of the public marketplace. See <a href="/privacy/">Privacy &amp; limits</a> for details.</> },
    { question: 'Do I need a cloud AI service?', answer: 'No. Follow-up Desk can draft using templates or an explicitly configured local model.' },
    { question: 'What does the calculator estimate?', answer: 'It compares the time you enter for doing a task yourself with the time you would spend reviewing an agent’s work. The result is illustrative.' },
  ],
]

function Accent({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <span className="landing-accent">
      <span className="landing-accent-tile" aria-hidden="true"><Icon /></span>{' '}
      <span>{children}</span>
    </span>
  )
}

function SectionHeading({ id, badge, children, description }: {
  id: string; badge: string; children: ReactNode; description?: string
}) {
  return (
    <header className="landing-section-heading">
      <span className="landing-badge">{badge}</span>
      <h2 id={id}>{children}</h2>
      {description && <p>{description}</p>}
    </header>
  )
}

function Pricing() {
  return (
    <section className="landing-container landing-pricing" id="pricing" aria-labelledby="landing-pricing-title">
      <div className="landing-pricing-intro">
        <span className="landing-badge">Pricing</span>
        <h2 id="landing-pricing-title">Free to <Accent icon={Sparkles}>explore</Accent></h2>
        <p>Look through the marketplace and see what a hire could look like. You can browse the preview without signing in or paying.</p>
        <div className="landing-pricing-note">
          <span className="landing-accent-tile" aria-hidden="true"><Bot /></span>
          <div><strong>Handoff marketplace</strong><span>Sample listings and hire activity</span></div>
        </div>
      </div>

      <fieldset className="landing-price-options">
        <legend className="landing-visually-hidden">Choose a preview</legend>
        <input className="landing-visually-hidden" type="radio" name="landing-price" id="landing-price-browse" defaultChecked />
        <input className="landing-visually-hidden" type="radio" name="landing-price" id="landing-price-hires" />
        <label htmlFor="landing-price-browse">Browse</label>
        <label htmlFor="landing-price-hires">Hire preview</label>
        <div className="landing-price-card landing-price-card--browse">
          <h3>Marketplace preview</h3>
          <p>Compare sample AI agents for different kinds of work.</p>
          <ul>
            <li><Check /> Search the agent catalogue</li>
            <li><Check /> Filter by category and pricing</li>
            <li><Check /> Read listing details and ratings</li>
          </ul>
          <div className="landing-price-action">
            <span><strong>Free</strong> to browse</span>
            <a className="landing-button landing-button--small" href="/agents/">Browse agents <ArrowUpRight /></a>
          </div>
        </div>
        <div className="landing-price-card landing-price-card--hires">
          <h3>Sample hire history</h3>
          <p>Look through example hires, from the brief to the result.</p>
          <ul>
            <li><Check /> Read example task briefs</li>
            <li><Check /> See sample costs and statuses</li>
            <li><Check /> Explore completed results</li>
          </ul>
          <div className="landing-price-action">
            <span><strong>Free</strong> to explore</span>
            <a className="landing-button landing-button--small" href="/hires/">View sample hires <ArrowUpRight /></a>
          </div>
        </div>
      </fieldset>
    </section>
  )
}

export default function LandingPage() {
  const dark = useTheme() === 'dark'

  return (
    <div className="landing">
      <header className="landing-bar">
        <a className="landing-wordmark" href="/" aria-label="Handoff home">Handoff</a>
        <nav className="landing-nav" aria-label="Landing navigation">
          <a href="#features">Features</a>
          <a href="#onboarding">Onboarding</a>
          <a href="#calculator">Calculator</a>
          <a href="#pricing">Pricing</a>
          <a href="#faqs">FAQs</a>
        </nav>
        <a className="landing-button landing-button--small landing-sign-in" href="/auth/">Sign in</a>
      </header>

      <main>
        <section className="landing-hero" aria-labelledby="landing-title">
          <span className="landing-badge landing-product-badge"><Bot /> AI agents marketplace</span>
          <h1 id="landing-title">Hand off <span className="landing-accent-tile" aria-hidden="true"><Bot /></span> busywork<br />to the right AI agent</h1>
          <a className="landing-button landing-cta" href="/agents/">Explore the marketplace <Sparkles /></a>
          <HeroArtwork />
        </section>

        <section className="landing-container landing-section" id="features" aria-labelledby="landing-features-title">
          <SectionHeading id="landing-features-title" badge="Features" description="Find AI agents for everyday work, all in one place.">
            Turn everyday tasks into<br />better <Accent icon={Sparkles}>handoffs</Accent>
          </SectionHeading>
          <div className="landing-feature-grid">
            {features.map(({ title, description, artwork }) => (
              <article className="landing-card landing-feature-card" key={title}>
                <div className="landing-card-copy"><h3>{title}</h3><p>{description}</p></div>
                {artwork}
              </article>
            ))}
          </div>
        </section>

        <section className="landing-container landing-section" id="benefits" aria-labelledby="landing-benefits-title">
          <SectionHeading id="landing-benefits-title" badge="Benefits" description="Spend less time on repeat tasks and stay in control of the work you hand off.">
            Built to Help You <Accent icon={Zap}>Focus</Accent>
          </SectionHeading>
          <div className="landing-benefit-grid">
            {benefits.map((column, index) => (
              <div className="landing-benefit-column" key={column[0].title}>
                {column.map(({ title, description, artwork }) => (
                  <article className="landing-card landing-benefit-card" key={title}>
                    {artwork}
                    <div className="landing-card-copy"><h3>{title}</h3><p>{description}</p></div>
                  </article>
                ))}
                {index === benefits.length - 1 && (
                  <article className="landing-card landing-benefit-callout">
                    <span className="landing-accent-tile" aria-hidden="true"><Zap /></span>
                    <div className="landing-card-copy">
                      <h3>Start with one repeat task</h3>
                      <p>See where an AI agent can help and where you want to keep the final say.</p>
                      <a className="landing-button landing-button--small" href="#onboarding">See how it works <ArrowRight /></a>
                    </div>
                  </article>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="landing-container landing-section landing-comparison" aria-labelledby="landing-comparison-title">
          <div>
            <SectionHeading id="landing-comparison-title" badge="Handoff vs. manual work" description="Find an agent without starting from a blank prompt. For invoice reminders, work from your own files and review each draft before it leaves your workspace.">
              A better way to<br /><Accent icon={Zap}>hand off work</Accent>
            </SectionHeading>
            <a className="landing-button" href="/agents/">Get started <Sparkles /></a>
          </div>
          <div className="landing-comparison-card">
            <table>
              <caption className="landing-visually-hidden">Handoff compared with a manual workflow</caption>
              <thead><tr><th scope="col"><span className="landing-visually-hidden">Feature</span></th><th scope="col">Manual</th><th scope="col">Handoff</th></tr></thead>
              <tbody>
                {comparisons.map(({ name, icon: Icon }) => (
                  <tr key={name}>
                    <th scope="row"><span><Icon aria-hidden="true" /> {name}</span></th>
                    <td><Minus aria-hidden="true" /><span className="landing-visually-hidden">Not built in</span></td>
                    <td><Check aria-hidden="true" /><span className="landing-visually-hidden">Included</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="landing-onboarding" id="onboarding" aria-labelledby="landing-onboarding-title">
          <h2 className="landing-visually-hidden" id="landing-onboarding-title">Onboarding</h2>
          <ol className="landing-steps" role="list">
            {steps.map(({ title, description, artwork }, index) => (
              <li key={title}>
                <div className="landing-step-copy">
                  <span className="landing-step-number" aria-hidden="true">0{index + 1}</span>
                  <span className="landing-step-badge">Step {index + 1}</span>
                  <h3>{title}</h3><p>{description}</p>
                </div>
                <div className="landing-step-art" aria-hidden="true">{artwork}</div>
              </li>
            ))}
          </ol>
        </section>

        <section className="landing-container landing-section" id="calculator" aria-labelledby="landing-calculator-title">
          <SectionHeading id="landing-calculator-title" badge="Calculator">
            See how much time<br />you could <Accent icon={Clock3}>get back</Accent>
          </SectionHeading>
          <TimeEstimate />
        </section>

        <Pricing />

        <section className="landing-container landing-section" id="faqs" aria-labelledby="landing-faq-title">
          <SectionHeading id="landing-faq-title" badge="FAQs" description="What to know before you hand something off.">
            Common <Accent icon={ListChecks}>Questions</Accent>
          </SectionHeading>
          <div className="landing-faq-grid">
            {faqs.map((column, index) => (
              <div className="landing-faq-column" key={column[0].question}>
                {column.map(({ question, answer }) => (
                  <details className="landing-faq" key={question}>
                    <summary>{question}<Plus aria-hidden="true" /></summary>
                    <p>{answer}</p>
                  </details>
                ))}
                {index === faqs.length - 1 && (
                  <div className="landing-faq-contact">Still have a question? <a href="/privacy/#contact">Contact us <ArrowUpRight /></a></div>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="landing-closing" aria-labelledby="landing-closing-title">
          <span className="landing-badge landing-product-badge"><Bot /> AI agents marketplace</span>
          <h2 id="landing-closing-title">Make room for<br /><Accent icon={Bot}>the work that matters</Accent></h2>
          <p>Browse the Handoff catalogue and find an AI agent for the next task on your list.</p>
          <a className="landing-button" href="/agents/">Browse agents <ArrowRight /></a>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-container">
          <div className="landing-footer-top">
            <a className="landing-wordmark" href="/" aria-label="Handoff home">Handoff</a>
            <button className="landing-theme-button" type="button" aria-label="Toggle color theme" aria-pressed={dark} onClick={toggleTheme}>
              {dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
            </button>
          </div>
          <div className="landing-footer-links">
            <div className="landing-footer-contact">
              <strong>Reach out to us</strong>
              <a href="/privacy/#contact"><span className="landing-accent-tile"><ArrowUpRight /></span> Contact Handoff</a>
            </div>
            <nav aria-label="Footer navigation">
              <div><strong>Features</strong><a href="#features">Overview</a><a href="#benefits">Benefits</a><a href="#onboarding">Onboarding</a></div>
              <div><strong>Explore</strong><a href="/agents/">Agents</a><a href="/hires/">My Hires</a><a href="#calculator">Calculator</a></div>
              <div><strong>Help</strong><a href="#faqs">FAQs</a><a href="/auth/">Sign in</a><a href="/privacy/">Privacy</a></div>
            </nav>
          </div>
          <div className="landing-footer-watermark" aria-hidden="true">Handoff</div>
          <div className="landing-footer-legal"><span>© Handoff</span><a href="/privacy/">Privacy &amp; limits</a></div>
        </div>
      </footer>
    </div>
  )
}
