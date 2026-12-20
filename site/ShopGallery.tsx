import { useEffect, useState } from 'react'
import { BookOpen, Boxes, Pause, Play, WifiOff } from 'lucide-react'

const scenes = [
  {
    src: '/shop.webp',
    label: 'Works offline',
    icon: WifiOff,
    alt: 'Shopkeeper checking his phone beside an open ledger',
  },
  {
    src: '/stock.webp',
    label: 'Track stock',
    icon: Boxes,
    alt: 'Shopkeeper checking stock on the shelves',
  },
  {
    src: '/dues.webp',
    label: 'Track dues',
    icon: BookOpen,
    alt: 'Shopkeeper checking what customers owe',
  },
]

export function ShopGallery() {
  const [current, setCurrent] = useState(0)
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [ready, setReady] = useState(false)

  function checkImages(container: HTMLElement | null) {
    if (!container) return
    const images = Array.from(container.querySelectorAll('img'))
    if (images.every((image) => image.naturalWidth > 0)) setReady(true)
  }

  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    function stopMotion() {
      if (motion.matches) setPaused(true)
    }
    motion.addEventListener('change', stopMotion)
    return () => motion.removeEventListener('change', stopMotion)
  }, [])

  useEffect(() => {
    if (paused || !ready) return
    const timer = setInterval(() => {
      if (!document.hidden) setCurrent((index) => (index + 1) % scenes.length)
    }, 5000)
    return () => clearInterval(timer)
  }, [paused, ready])

  return (
    <figure aria-label="Using Lekha at work">
      <div className="shop">
        {scenes.map(({ src, alt }, index) => (
          <img
            key={src}
            src={src}
            alt={alt}
            width="1200"
            height="1200"
            aria-hidden={index !== current}
            fetchPriority={index === 0 ? 'high' : 'low'}
            onLoad={(event) => checkImages(event.currentTarget.parentElement)}
          />
        ))}
      </div>
      <svg className="rays" viewBox="0 0 100 90" aria-hidden="true">
        <path
          d="M12 36 Q14 19 12 8 M36 49 Q52 24 63 18 M50 73 Q72 66 90 68"
          fill="none"
          stroke="currentColor"
          strokeWidth="10"
          strokeLinecap="round"
        />
      </svg>
      {ready && (
        <div className="gallery-controls">
          {scenes.map(({ label }, index) => (
            <button
              key={label}
              aria-pressed={index === current}
              aria-label={'Show illustration ' + (index + 1) + ' of ' + scenes.length + ', ' + label}
              onClick={() => {
                setCurrent(index)
                setPaused(true)
              }}
            />
          ))}
          <button
            aria-label={paused ? 'Play slideshow' : 'Pause slideshow'}
            onClick={() => setPaused(!paused)}
          >
            {paused ? <Play /> : <Pause />}
          </button>
        </div>
      )}
      <figcaption data-scene={current}>
        {scenes.map(({ icon: Icon, label }, index) => (
          <span key={label} aria-hidden={index !== current}>
            <Icon />
            {label}
          </span>
        ))}
      </figcaption>
    </figure>
  )
}
