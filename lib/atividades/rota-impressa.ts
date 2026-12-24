/**
 * IMPRIMIR A ROTA (auditoria de padrão Field, lote 7: docs/os-field/auditoria/lote7.md). O Otimizador de rotas monta a
 * folha da rota do dia de cada colaborador, na ordem sugerida, para o técnico levar no papel. Regra pura: só monta o
 * HTML (tudo escapado); quem abre a janela e chama a impressão é a tela.
 */
import type { PontoRota, RotaColaborador } from "@/lib/atividades/otimizador";
import { horaBR } from "@/lib/fuso";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const km = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`;

/** A hora marcada, ou "sem horário" */
export const horaDaParada = (p: Pick<PontoRota, "agendada" | "semHorario">) => (p.semHorario ? "sem horário" : horaBR(p.agendada));

/** "2026-12-22" → "22/12/2026" */
export const diaPorExtenso = (dia: string) => dia.split("-").reverse().join("/");

export function htmlDaRotaImpressa(rotas: RotaColaborador[], dia: string): string {
  const titulo = `Rotas de ${diaPorExtenso(dia)}`;
  const blocos = rotas.map((r) => {
    const paradas = r.sugerida.map((p) => `<li><strong>${esc(horaDaParada(p))}</strong> · ${esc(p.identificador)} · ${esc(p.cliente)}${p.localizacao ? ` · ${esc(p.localizacao)}` : ""}</li>`).join("");
    const sem = r.semPosicao.length
      ? `<p class="sem">Sem posição no cadastro do local: ${r.semPosicao.map((p) => `${esc(horaDaParada(p))} ${esc(p.identificador)} · ${esc(p.cliente)}`).join("; ")}</p>`
      : "";
    return `<section><h2>${esc(r.colaborador)}${r.kmSugerida > 0 ? ` <span>${esc(km(r.kmSugerida))} em linha reta</span>` : ""}</h2>${paradas ? `<ol>${paradas}</ol>` : ""}${sem}</section>`;
  }).join("");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>
body{font:13px/1.45 system-ui,sans-serif;color:#111;margin:24px}h1{font-size:18px;margin:0 0 16px}
section{break-inside:avoid;border-top:1px solid #ccc;padding:10px 0}h2{font-size:14px;margin:0 0 6px}h2 span{font-weight:400;color:#555}
ol{margin:0;padding-left:22px}li{margin:3px 0}.sem{color:#555;margin:6px 0 0}
</style></head><body><h1>${esc(titulo)}</h1>${blocos || "<p>Nenhuma visita por fazer neste dia.</p>"}</body></html>`;
}
