/**
 * Quem confere se as rotinas rodaram (docs/rotinas/README.md). A Vercel não avisa quando um agendamento não dispara nem
 * quando corta a rodada no limite de tempo; aqui a falta aparece na tela do dono do Frivo (/admin/rotinas), no sino dele e
 * num e-mail por dia:
 *  - NAO_RODOU: passou a folga depois do horário e nenhuma rodada começou;
 *  - INTERROMPIDA: a rodada começou e não terminou (o prazo da trava passou);
 *  - FALHOU: a rodada inteira deu erro (a falha de uma empresa só já avisa o administrador dela).
 * Confere no fim das rodadas, de qualquer rotina (uma vez por hora), e pelo sino de quem usa o sistema (se o agendador inteiro parar).
 * A rotina nova, ou com horário novo, só conta a partir do primeiro dia em que foi vista.
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { cronsDaRotina, ROTINAS, type DefRotina, type IdRotina } from "@/lib/rotinas/catalogo";
import { ultimoHorarioPrevisto } from "@/lib/rotinas/horario";
import { devolverMarca, DIAS_HISTORICO, mensagemDoErro, PRAZO_TRAVA_MS, reservarMarca } from "@/lib/rotinas/servidor";
import { formatarDataHora } from "@/lib/utils";

/** Depois do horário, quanto se espera antes de dizer que não rodou */
export const FOLGA_MS = 2 * 60 * 60 * 1000;
/** A marca é do Frivo, não de uma empresa (rotina_marcas não tem chave estrangeira) */
const DO_FRIVO = "frivo";
const VIGIA = "vigia";

export type TipoFalta = "NAO_RODOU" | "INTERROMPIDA" | "FALHOU";
export interface FaltaRotina { id: IdRotina; nome: string; tipo: TipoFalta; quando: Date; texto: string }

const TEXTO: Record<TipoFalta, (d: Date) => string> = {
  NAO_RODOU: (d) => `Não rodou em ${formatarDataHora(d)}.`,
  INTERROMPIDA: (d) => `A rodada de ${formatarDataHora(d)} parou antes do fim.`,
  FALHOU: (d) => `A rodada de ${formatarDataHora(d)} deu erro.`,
};

const chaveVista = (d: DefRotina) => `vista:${cronsDaRotina(d).join("|")}`.slice(0, 120);

/** A rotina dos boletos sem resposta só roda com a chave do ambiente e uma empresa com o pedido confirmado: sem isso, não falta */
async function deveriaRodar(id: IdRotina): Promise<boolean> {
  if (id !== "boletos-pendentes") return true;
  const { pedidoConfirmadoNoAmbiente } = await import("@/lib/financeiro/boleto-pedido");
  if (!pedidoConfirmadoNoAmbiente()) return false;
  const { empresasComPedidoConfirmado } = await import("@/lib/financeiro/boleto-pedido-server");
  return (await empresasComPedidoConfirmado()).length > 0;
}

/** O que faltou, rotina por rotina (só lê). A rodada que terminou, mesmo com falha em alguma empresa, não é falta */
export async function rotinasComFalta(agora: Date = new Date()): Promise<FaltaRotina[]> {
  const agendadas = (Object.entries(ROTINAS) as [IdRotina, DefRotina][]).filter(([, d]) => cronsDaRotina(d).length);
  const ids = agendadas.map(([id]) => id);
  const [ultimas, vistas] = await Promise.all([
    prisma.rotinaExecucao.findMany({
      where: { rotina: { in: ids }, empresaId: null, origem: "AGENDADA", situacao: { not: "PULADA" } },
      orderBy: [{ rotina: "asc" }, { iniciadaEm: "desc" }], distinct: ["rotina"],
      select: { rotina: true, situacao: true, iniciadaEm: true, resumo: true },
    }),
    prisma.rotinaMarca.findMany({ where: { rotina: { in: ids }, empresaId: DO_FRIVO, chave: { startsWith: "vista:" } }, select: { rotina: true, chave: true, criadaEm: true } }),
  ]);
  const ultimaDe = new Map(ultimas.map((u) => [u.rotina, u]));
  const faltas: FaltaRotina[] = [];
  for (const [id, def] of agendadas) {
    const falta = (tipo: TipoFalta, quando: Date) => faltas.push({ id, nome: def.nome, tipo, quando, texto: TEXTO[tipo](quando) });
    const u = ultimaDe.get(id);
    const vista = vistas.find((v) => v.rotina === id && v.chave === chaveVista(def));
    const previsto = ultimoHorarioPrevisto(def, new Date(agora.getTime() - FOLGA_MS));
    if (vista && previsto && vista.criadaEm < previsto && (!u || u.iniciadaEm < previsto) && await deveriaRodar(id)) falta("NAO_RODOU", previsto);
    else if (u?.situacao === "RODANDO" && agora.getTime() - u.iniciadaEm.getTime() > PRAZO_TRAVA_MS) falta("INTERROMPIDA", u.iniciadaEm);
    else if (u?.situacao === "FALHOU" && !(u.resumo as { resultado?: unknown } | null)?.resultado) falta("FALHOU", u.iniciadaEm);
  }
  return faltas;
}

/** O e-mail ao dono do Frivo com as rotinas do dia */
export function emailDasFaltas(faltas: Pick<FaltaRotina, "nome" | "texto">[], link: string, escapar: (s: string) => string) {
  const assunto = faltas.length === 1 ? `Frivo: rotina com problema (${faltas[0].nome})` : `Frivo: ${faltas.length} rotinas com problema`;
  const html = [
    `<ul>${faltas.map((f) => `<li><b>${escapar(f.nome)}</b>: ${escapar(f.texto)}</li>`).join("")}</ul>`,
    `<p>A rodada seguinte retoma o que ficou.${link ? ` O detalhe está em <a href="${escapar(link)}">Rotinas</a>.` : ""}</p>`,
  ].join("");
  return { assunto, html };
}

type Enviar = (empresaId: string, para: string, assunto: string, html: string) => Promise<{ ok: boolean; erro?: string }>;

/**
 * Confere e avisa por e-mail quem administra o Frivo (cada SUPER_ADMIN ativo): cada rotina no máximo uma vez por dia.
 * E-mail que não saiu para ninguém devolve a marca, e a conferência seguinte tenta de novo. Nunca derruba quem chamou.
 */
export async function vigiarRotinas(agora: Date = new Date(), enviar?: Enviar): Promise<{ faltas: number; avisadas: number }> {
  try {
    await prisma.rotinaMarca.createMany({
      data: (Object.entries(ROTINAS) as [IdRotina, DefRotina][]).filter(([, d]) => cronsDaRotina(d).length)
        .map(([rotina, d]) => ({ rotina, empresaId: DO_FRIVO, chave: chaveVista(d), criadaEm: agora })),
      skipDuplicates: true,
    });
    const faltas = await rotinasComFalta(agora);
    if (!faltas.length) return { faltas: 0, avisadas: 0 };
    // sem-empresa: o SUPER_ADMIN é quem administra o Frivo, e o aviso é da rotina, sem dado de nenhuma empresa
    const donos = (await prisma.usuario.findMany({ where: { role: "SUPER_ADMIN", ativo: true }, select: { email: true, empresaId: true } })).filter((u) => u.email);
    if (!donos.length) return { faltas: faltas.length, avisadas: 0 };
    const chave = (f: FaltaRotina) => `aviso:${chaveDiaBR(agora)}:${f.id}`;
    const novas: FaltaRotina[] = [];
    for (const f of faltas) if (await reservarMarca(VIGIA, DO_FRIVO, chave(f))) novas.push(f);
    if (!novas.length) return { faltas: faltas.length, avisadas: 0 };
    await prisma.rotinaMarca.deleteMany({ where: { rotina: VIGIA, empresaId: DO_FRIVO, criadaEm: { lt: new Date(agora.getTime() - DIAS_HISTORICO * 86_400_000) } } });
    let saiu = false;
    try {
      const [{ baseUrl }, { escaparHtml }, mandar] = await Promise.all([
        import("@/lib/email"), import("@/lib/email-templates"),
        enviar ?? import("@/lib/assinatura/avisos-teste").then((m) => m.enviarEmailDoFrivo),
      ]);
      const { assunto, html } = emailDasFaltas(novas, baseUrl() ? `${baseUrl()}/admin/rotinas` : "", escaparHtml);
      for (const u of donos) if ((await mandar(u.empresaId, u.email, assunto, html)).ok) saiu = true;
    } finally {
      if (!saiu) for (const f of novas) await devolverMarca(VIGIA, DO_FRIVO, chave(f));
    }
    return { faltas: faltas.length, avisadas: saiu ? novas.length : 0 };
  } catch (e) {
    console.error("[rotinas] vigia", mensagemDoErro(e));
    return { faltas: 0, avisadas: 0 };
  }
}

/** As rotinas e o sino (de 2 em 2 min por pessoa) chamam: no máximo uma conferência por hora em cada instância */
let ultima = 0;
export function vezDaVigia(agora = Date.now()): boolean {
  if (Math.abs(agora - ultima) < 60 * 60_000) return false;
  ultima = agora;
  return true;
}
