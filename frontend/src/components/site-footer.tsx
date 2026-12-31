import { useEffect, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'

function getCurrentYear() {
  return String(new Date().getFullYear())
}

function FooterAttribution() {
  const [year, setYear] = useState(() => {
    // Start with the exported year so hydration agrees with the static page.
    return typeof document === 'undefined'
      ? getCurrentYear()
      : document.querySelector('.landing-footer-legal time')?.textContent ?? getCurrentYear()
  })
  useEffect(() => { setYear(getCurrentYear()) }, [])

  return (
    <div className="landing-footer-legal">Handoff ©️ <time dateTime={year}>{year}</time></div>
  )
}

export default function SiteFooter() {
  return (
    <footer className="landing-footer">
      <div className="landing-container">
        <div className="landing-footer-top">
          <a className="landing-wordmark" href="/" aria-label="Handoff home">Handoff</a>
        </div>
        <div className="landing-footer-links">
          <div className="landing-footer-contact">
            <strong>Reach out to us</strong>
            <a href="/privacy-policy/#contact"><span className="landing-accent-tile" aria-hidden="true"><ArrowUpRight /></span> Contact Handoff</a>
          </div>
          <nav aria-label="Footer navigation">
            <div><strong>Features</strong><a href="/#features">Overview</a><a href="/#benefits">Benefits</a></div>
            <div><strong>Explore</strong><a href="/agents/">Agents</a><a href="/hires/">My Hires</a><a href="/sample/">Compare bots</a></div>
            <div><strong>Help</strong><a href="/auth/">Sign in</a><a href="/privacy-policy/">Privacy Policy</a><a href="/terms-of-use/">Terms of Use</a></div>
          </nav>
        </div>
        <div className="landing-footer-watermark" aria-hidden="true">Handoff</div>
        <FooterAttribution />
      </div>
    </footer>
  )
}
