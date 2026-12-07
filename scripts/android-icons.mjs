// Generates the Android launcher icons and splash screens from the app's dumbbell icon.
// Run: node scripts/android-icons.mjs  (uses sharp, already installed with the PWA asset generator)
import { readdirSync, existsSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'

const RES = 'android/app/src/main/res'
const BG = '#0f1012'
const GLYPH = `<g fill="#c6f432">
  <rect x="96" y="176" width="48" height="160" rx="16"/><rect x="368" y="176" width="48" height="160" rx="16"/>
  <rect x="152" y="144" width="56" height="224" rx="18"/><rect x="304" y="144" width="56" height="224" rx="18"/>
  <rect x="200" y="236" width="112" height="40" rx="8"/></g>`
const svg = (body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${body}</svg>`)

const legacy = svg(`<rect width="512" height="512" rx="112" fill="${BG}"/>${GLYPH}`)
const round = svg(`<circle cx="256" cy="256" r="256" fill="${BG}"/>${GLYPH}`)
// Adaptive icon foreground: glyph scaled into the 66/108 safe zone, transparent background.
const foreground = svg(`<g transform="translate(256 256) scale(0.62) translate(-256 -256)">${GLYPH}</g>`)

const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 }
for (const [d, k] of Object.entries(DENSITIES)) {
  const dir = `${RES}/mipmap-${d}`
  await sharp(legacy).resize(48 * k, 48 * k).png().toFile(`${dir}/ic_launcher.png`)
  await sharp(round).resize(48 * k, 48 * k).png().toFile(`${dir}/ic_launcher_round.png`)
  await sharp(foreground).resize(108 * k, 108 * k).png().toFile(`${dir}/ic_launcher_foreground.png`)
}
writeFileSync(
  `${RES}/values/ic_launcher_background.xml`,
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${BG}</color>\n</resources>\n`,
)

// Splash screens: same sizes as the template's, dark background with the icon in the middle.
for (const dir of readdirSync(RES).filter((n) => n.startsWith('drawable'))) {
  const file = `${RES}/${dir}/splash.png`
  if (!existsSync(file)) continue
  const { width, height } = await sharp(file).metadata()
  const size = Math.round(Math.min(width, height) * 0.28)
  const icon = await sharp(legacy).resize(size, size).png().toBuffer()
  await sharp({ create: { width, height, channels: 4, background: BG } })
    .composite([{ input: icon, gravity: 'center' }])
    .png()
    .toFile(file + '.tmp')
  const { renameSync } = await import('node:fs')
  renameSync(file + '.tmp', file)
}
console.log('icons and splash generated')
