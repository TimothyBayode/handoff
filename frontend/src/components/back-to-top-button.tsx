import { useEffect, useState } from 'react'
import { ChevronUp } from 'lucide-react'

export default function BackToTopButton() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    function updateVisibility() {
      const { scrollHeight, clientHeight } = document.documentElement
      const scrollableHeight = scrollHeight - clientHeight
      setVisible(scrollableHeight > 0 && window.scrollY >= scrollableHeight / 3)
    }

    const resizeObserver = new ResizeObserver(updateVisibility)
    resizeObserver.observe(document.body)
    window.addEventListener('scroll', updateVisibility, { passive: true })
    window.addEventListener('resize', updateVisibility)
    updateVisibility()

    return () => {
      resizeObserver.disconnect()
      window.removeEventListener('scroll', updateVisibility)
      window.removeEventListener('resize', updateVisibility)
    }
  }, [])

  function scrollToTop() {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document.querySelector<HTMLElement>('.landing-wordmark--header')?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' })
  }

  return (
    <button className="landing-back-to-top" type="button" aria-label="Back to top" disabled={!visible} onClick={scrollToTop}>
      <ChevronUp size={24} strokeWidth={3} aria-hidden="true" />
    </button>
  )
}
