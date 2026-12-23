/**
 * Gera os ícones PWA do Frivo a partir do FrivoMark (acento sólido + floco de neve, sem degradê).
 * Rodar: node scripts/gen-pwa-icons.mjs
 */
import sharp from "sharp";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = join(__dirname, "..", "public", "icons");

// Acento do sistema de design (lib/ui/tokens.ts → acento.DEFAULT); o .mjs não importa o TS, então o
// valor é repetido aqui. Trocou o token? Troque aqui e rode o script de novo.
const ACENTO = "#0E7490";

// Floco de neve centrado, escala configurável (1 = 512 base)
function floco(scale = 1, cx = 256, cy = 256) {
  const s = scale;
  const p = (v) => cx + (v - 256) * s;
  const q = (v) => cy + (v - 256) * s;
  const sw = 26 * s;
  return `
  <g stroke="white" stroke-width="${sw}" stroke-linecap="round" fill="none">
    <line x1="${p(256)}" y1="${q(115)}" x2="${p(256)}" y2="${q(397)}"/>
    <line x1="${p(115)}" y1="${q(256)}" x2="${p(397)}" y2="${q(256)}"/>
    <line x1="${p(160)}" y1="${q(160)}" x2="${p(352)}" y2="${q(352)}"/>
    <line x1="${p(352)}" y1="${q(160)}" x2="${p(160)}" y2="${q(352)}"/>
    <path d="M ${p(211)} ${q(141)} L ${p(256)} ${q(115)} L ${p(301)} ${q(141)}"/>
    <path d="M ${p(211)} ${q(371)} L ${p(256)} ${q(397)} L ${p(301)} ${q(371)}"/>
    <path d="M ${p(141)} ${q(211)} L ${p(115)} ${q(256)} L ${p(141)} ${q(301)}"/>
    <path d="M ${p(371)} ${q(211)} L ${p(397)} ${q(256)} L ${p(371)} ${q(301)}"/>
  </g>`;
}

// Ícone normal: quadrado arredondado + floco
const iconSvg = `
<svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
  <rect width="512" height="512" rx="112" fill="${ACENTO}"/>
  ${floco(1)}
</svg>`;

// Ícone maskable: full-bleed (sem cantos) + floco em ~68% (safe zone)
const maskableSvg = `
<svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
  <rect width="512" height="512" fill="${ACENTO}"/>
  ${floco(0.68)}
</svg>`;

// Uma cor só (branco no transparente): o Android 13+ pinta o ícone com as cores do tema, e a barra de status mostra o
// aviso assim (o ícone cheio vira um quadrado branco)
const monocromaticoSvg = (escala) => `
<svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">${floco(escala)}</svg>`;

// Atalhos ao segurar o ícone (public/manifest.json › shortcuts): o desenho do lucide em branco, no círculo petróleo
const ATALHOS = { "nova-despesa": "camera", "nova-os": "clipboard-plus", atrasados: "hand-coins", agenda: "calendar-days" };
async function atalhoSvg(icone) {
  const fonte = await readFile(join(__dirname, "..", "node_modules/lucide-react/dist/esm/icons", `${icone}.js`), "utf8");
  // Os nós do lucide: ["path", { d: "…", key: "…" }], ["rect", { width: "…", … }]
  const nos = [...fonte.matchAll(/\[\s*"(path|rect|circle|line|polyline)",\s*\{([^}]*)\}/g)].map(([, tag, attrs]) => {
    const pares = [...attrs.matchAll(/(\w+):\s*"([^"]*)"/g)].filter(([, k]) => k !== "key").map(([, k, v]) => `${k}="${v}"`);
    return `<${tag} ${pares.join(" ")}/>`;
  });
  if (!nos.length) throw new Error(`Ícone ${icone} sem desenho`);
  return `<svg width="192" height="192" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg"><circle cx="24" cy="24" r="24" fill="${ACENTO}"/>
  <g transform="translate(12 12)" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${nos.join("")}</g></svg>`;
}

const SIZES = [72, 96, 128, 144, 152, 192, 384, 512];

async function main() {
  await mkdir(outDir, { recursive: true });

  for (const size of SIZES) {
    await sharp(Buffer.from(iconSvg)).resize(size, size).png().toFile(join(outDir, `icon-${size}.png`));
  }
  for (const size of [192, 512]) await sharp(Buffer.from(maskableSvg)).resize(size, size).png().toFile(join(outDir, `icon-maskable-${size}.png`));
  await sharp(Buffer.from(monocromaticoSvg(0.68))).resize(512, 512).png().toFile(join(outDir, "icon-monocromatico-512.png"));
  await sharp(Buffer.from(monocromaticoSvg(1.35))).resize(96, 96).png().toFile(join(outDir, "aviso-96.png"));
  for (const [nome, icone] of Object.entries(ATALHOS)) await sharp(Buffer.from(await atalhoSvg(icone))).resize(192, 192).png().toFile(join(outDir, `atalho-${nome}.png`));
  // apple-touch-icon: fundo sólido (sem transparência nos cantos) 180x180
  await sharp(Buffer.from(iconSvg)).resize(180, 180).flatten({ background: ACENTO }).png().toFile(join(outDir, "apple-touch-icon.png"));

  console.log(`Ícones gerados em ${outDir}: ${SIZES.length + 5 + Object.keys(ATALHOS).length} arquivos.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
