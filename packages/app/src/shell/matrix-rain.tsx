import { onCleanup, onMount } from "solid-js"

export function MatrixRain() {
  let canvas!: HTMLCanvasElement
  onMount(() => {
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    let w = 0
    let h = 0
    let cols = 0
    let drops: number[] = []
    const chars = "アイウエオカキクケコサシスセソタチツテトナニヌネノ0123456789ABCDEF<>/{}[]#*+-$@"
    const resize = () => {
      const dpr = Math.max(1, window.devicePixelRatio || 1)
      w = window.innerWidth
      h = window.innerHeight
      canvas.width = Math.floor(w * dpr)
      canvas.height = Math.floor(h * dpr)
      canvas.style.width = w + "px"
      canvas.style.height = h + "px"
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      cols = Math.floor(w / 18)
      drops = Array.from({ length: cols }, () => Math.floor(Math.random() * -40))
    }
    resize()
    let raf = 0
    let last = 0
    const step = 55 // ms per row; higher = slower
    let acc = 0
    const draw = (t = 0) => {
      const dt = last ? t - last : 16
      last = t
      acc += dt
      if (acc >= step) {
        ctx.fillStyle = "rgba(0, 10, 0, 0.10)"
        ctx.fillRect(0, 0, w, h)
        ctx.font = "16px monospace"
        for (let i = 0; i < drops.length; i++) {
          const text = chars[Math.floor(Math.random() * chars.length)]
          const x = i * 18
          const y = drops[i] * 18
          ctx.fillStyle = Math.random() > 0.985 ? "#eaffea" : "#39ff14"
          ctx.shadowColor = "#39ff14"
          ctx.shadowBlur = 8
          ctx.fillText(text, x, y)
          ctx.shadowBlur = 0
          if (y > h && Math.random() > 0.975) drops[i] = Math.floor(Math.random() * -20)
          drops[i] += 1
        }
        acc = 0
      }
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    window.addEventListener("resize", resize)
    onCleanup(() => {
      cancelAnimationFrame(raf)
      window.removeEventListener("resize", resize)
    })
  })
  return <canvas ref={canvas} style="position:fixed;inset:0;z-index:0;opacity:0.55;pointer-events:none;" aria-hidden="true" />
}
