import { CanvasTexture, SRGBColorSpace } from 'three'

/**
 * Procedural textures drawn on canvas: no image downloads, crisp at any size,
 * and they match the product's real type and colours.
 */
const INK = '#1b1916', CREAM = '#fbf8f1', MUTED = '#8d867c', LINE = 'rgba(27,25,22,.10)'
export const SUBJECT = { calc: '#3445e8', bio: '#0f8f7e', chem: '#d0652a', hist: '#b8407a', lit: '#7458e8', phys: '#2b86c9' }
const SANS = '"Geist", ui-sans-serif, system-ui, sans-serif'
const SERIF = '"Instrument Serif", Georgia, serif'

function tex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w; canvas.height = h
  const c = canvas.getContext('2d')!
  draw(c)
  const t = new CanvasTexture(canvas)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}
function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) { c.beginPath(); c.roundRect(x, y, w, h, r) }

/** Left page: today's list. */
export function leftPageTexture() {
  return tex(1024, 1360, c => {
    c.fillStyle = CREAM; c.fillRect(0, 0, 1024, 1360)
    c.fillStyle = MUTED; c.font = `500 40px ${SANS}`; c.fillText('MONDAY', 90, 140)
    c.fillStyle = INK; c.font = `150px ${SERIF}`; c.fillText('14', 84, 290)
    c.font = `italic 64px ${SERIF}`; c.fillStyle = SUBJECT.calc; c.fillText('october', 260, 290)
    const items: [string, string, boolean][] = [['Problem set 7', SUBJECT.calc, true], ['Lab report', SUBJECT.bio, true], ['Read ch. 12', SUBJECT.chem, false], ['Essay outline', SUBJECT.hist, false], ['Journal entry', SUBJECT.lit, false]]
    items.forEach(([t, col, done], i) => {
      const y = 420 + i * 150
      c.strokeStyle = LINE; c.lineWidth = 3; c.beginPath(); c.moveTo(90, y + 80); c.lineTo(934, y + 80); c.stroke()
      rr(c, 90, y - 6, 52, 52, 12); c.lineWidth = 5; c.strokeStyle = done ? SUBJECT.calc : 'rgba(27,25,22,.3)'; c.stroke()
      if (done) { c.fillStyle = SUBJECT.calc; c.fill(); c.strokeStyle = CREAM; c.lineWidth = 7; c.beginPath(); c.moveTo(104, y + 20); c.lineTo(114, y + 32); c.lineTo(130, y + 8); c.stroke() }
      c.fillStyle = done ? MUTED : INK; c.font = `500 46px ${SANS}`; c.fillText(t, 172, y + 36)
      if (done) { c.strokeStyle = MUTED; c.lineWidth = 3; c.beginPath(); c.moveTo(172, y + 20); c.lineTo(172 + c.measureText(t).width, y + 20); c.stroke() }
      c.fillStyle = col; c.beginPath(); c.arc(920, y + 20, 14, 0, Math.PI * 2); c.fill()
    })
  })
}

/** Right page: an empty week grid the time blocks land on. */
export function rightPageTexture() {
  return tex(1024, 1360, c => {
    c.fillStyle = CREAM; c.fillRect(0, 0, 1024, 1360)
    c.fillStyle = MUTED; c.font = `500 40px ${SANS}`; c.fillText('THIS WEEK', 80, 140)
    const days = ['M', 'T', 'W', 'T', 'F']
    days.forEach((d, i) => { c.fillStyle = MUTED; c.font = `500 38px ${SANS}`; c.fillText(d, 150 + i * 170, 240) })
    c.strokeStyle = LINE; c.lineWidth = 3
    for (let r = 0; r <= 6; r++) { c.beginPath(); c.moveTo(80, 280 + r * 160); c.lineTo(960, 280 + r * 160); c.stroke() }
    for (let i = 0; i <= 5; i++) { c.beginPath(); c.moveTo(110 + i * 170, 280); c.lineTo(110 + i * 170, 1240); c.stroke() }
  })
}

/** Calendar tile faces. */
export function tileTexture(day: string, num: string, label: string, color: string) {
  return tex(512, 600, c => {
    c.fillStyle = CREAM; c.fillRect(0, 0, 512, 600)
    c.fillStyle = color; c.fillRect(0, 0, 512, 120)
    c.fillStyle = '#fff'; c.font = `600 54px ${SANS}`; c.fillText(day, 44, 82)
    c.fillStyle = INK; c.font = `250px ${SERIF}`; c.fillText(num, 40, 400)
    c.fillStyle = color; c.font = `600 44px ${SANS}`; c.fillText(label, 44, 520)
  })
}

export function clockTexture() {
  return tex(1024, 1024, c => {
    c.fillStyle = CREAM; c.beginPath(); c.arc(512, 512, 512, 0, Math.PI * 2); c.fill()
    for (let i = 0; i < 60; i++) {
      const a = i / 60 * Math.PI * 2, big = i % 5 === 0
      c.strokeStyle = big ? INK : 'rgba(27,25,22,.3)'; c.lineWidth = big ? 12 : 5
      c.beginPath(); c.moveTo(512 + Math.sin(a) * (big ? 400 : 420), 512 - Math.cos(a) * (big ? 400 : 420)); c.lineTo(512 + Math.sin(a) * 460, 512 - Math.cos(a) * 460); c.stroke()
    }
    c.fillStyle = INK; c.font = `150px ${SERIF}`; c.textAlign = 'center'; c.textBaseline = 'middle'
    ;[['12', 0], ['3', 90], ['6', 180], ['9', 270]].forEach(([t, deg]) => { const a = (deg as number) * Math.PI / 180; c.fillText(t as string, 512 + Math.sin(a) * 300, 518 - Math.cos(a) * 300) })
    c.fillStyle = SUBJECT.calc; c.font = `italic 60px ${SERIF}`; c.fillText('margin', 512, 690)
  })
}
