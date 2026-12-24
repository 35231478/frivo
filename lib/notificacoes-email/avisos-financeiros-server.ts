/**
 * Os dois avisos por e-mail que faltavam (lacunas do Conta Azul, 22/12, linha 131). Os dois vêm DESLIGADOS: só recebe
 * quem ligar em Meu perfil › Preferências › E-mails (lib/notificacoes-email/tipos, padrao: false).
 *  - Resumo financeiro do dia: de manhã, as contas a pagar e a receber que vencem hoje e as vencidas, contadas pelo
 *    MESMO filtro das listas que os links abrem (lib/financeiro/painel-links). Cada pessoa vê só o que o perfil dela
 *    alcança (a pagar: Financeiro › Visualizar; a receber: Financeiro › Contas a receber). Dia sem nada = sem e-mail.
 *  - Nota fiscal rejeitada: a NFS-e que a pessoa enviou foi rejeitada (ou interrompida), com o motivo.
 */
import { prisma } from "@/lib/prisma";
import { filaDoDia } from "@/lib/rotinas/tempo";
import { baseUrl } from "@/lib/email";
import { escaparHtml, montarEmailHtml } from "@/lib/email-templates";
import { formatarMoeda } from "@/lib/utils";
import { chaveDiaBR } from "@/lib/fuso";
import { empresasComModulo } from "@/lib/modulos/servidor";
import { acertoNaRotina, devolverMarca, falhaNaRotina, reservarMarca, soAtivas } from "@/lib/rotinas/servidor";
import { pode, permissoesDoUsuario } from "@/lib/permissoes";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { whereListaPagar, whereListaReceber } from "@/lib/listas/filtros";
import { lerPeriodo } from "@/lib/periodo";
import { filtrosPainel, linksPainel } from "@/lib/financeiro/painel-links";
import { saldoDoAgregado } from "@/lib/financeiro/parcelas-server";
import { CHAVE_PREFERENCIA_EMAIL, emailLigado, lerPreferenciaEmail } from "./tipos";
import { enviarEmailAoUsuario } from "./servidor";

export interface Numero { q: number; v: number }
export interface ResumoDoDia { pagar: { hoje: Numero; vencidas: Numero }; receber: { hoje: Numero; vencidas: Numero } }

/** Os quatro números da empresa, pelo filtro das listas */
export async function resumoDoDia(empresaId: string, agora = new Date()): Promise<ResumoDoDia> {
  const f = filtrosPainel(agora);
  const naLista = (sp: Record<string, string>) => ({ AND: [whereListaReceber(empresaId, sp, lerPeriodo(sp, agora, { permitirTodos: true }), agora)] });
  const naListaPagar = (sp: Record<string, string>) => ({ AND: [whereListaPagar(empresaId, sp, lerPeriodo(sp, agora, { permitirTodos: true }), agora)] });
  const [rh, rv, ph, pv] = await Promise.all([
    prisma.contaReceber.aggregate({ where: naLista(f.vencemHojeReceber), _sum: { valor: true, valorRecebido: true }, _count: true }),
    prisma.contaReceber.aggregate({ where: naLista(f.vencidoReceber), _sum: { valor: true, valorRecebido: true }, _count: true }),
    prisma.contaPagar.aggregate({ where: naListaPagar(f.vencemHojePagar), _sum: { saldoRestante: true }, _count: true }),
    prisma.contaPagar.aggregate({ where: naListaPagar(f.vencidoPagar), _sum: { saldoRestante: true }, _count: true }),
  ]);
  const pagar = (a: typeof ph): Numero => ({ q: a._count, v: Number(a._sum?.saldoRestante ?? 0) });
  const receber = (a: typeof rh): Numero => ({ q: a._count, v: saldoDoAgregado(a) });
  return { pagar: { hoje: pagar(ph), vencidas: pagar(pv) }, receber: { hoje: receber(rh), vencidas: receber(rv) } };
}

const linha = (rotulo: string, n: Numero, href: string) =>
  `<tr><td style="padding:6px 0;"><a href="${escaparHtml(href)}" style="color:#0f5f73;text-decoration:none;">${escaparHtml(rotulo)}</a></td>`
  + `<td style="padding:6px 0;text-align:right;white-space:nowrap;">${n.q} · ${escaparHtml(formatarMoeda(n.v))}</td></tr>`;

/** O corpo do resumo, só com as partes que a pessoa alcança; null = nada a mostrar (sem e-mail) */
export function corpoResumoDoDia(r: ResumoDoDia, ve: { pagar: boolean; receber: boolean }, base: string, agora = new Date()): string | null {
  const l = linksPainel(agora);
  const linhas: string[] = [];
  if (ve.receber && r.receber.hoje.q) linhas.push(linha("A receber hoje", r.receber.hoje, base + l.vencemHojeReceber));
  if (ve.receber && r.receber.vencidas.q) linhas.push(linha("A receber vencidas", r.receber.vencidas, base + l.vencidoReceber));
  if (ve.pagar && r.pagar.hoje.q) linhas.push(linha("A pagar hoje", r.pagar.hoje, base + l.vencemHojePagar));
  if (ve.pagar && r.pagar.vencidas.q) linhas.push(linha("A pagar vencidas", r.pagar.vencidas, base + l.vencidoPagar));
  if (!linhas.length) return null;
  return `<p>Contas do dia (quantidade e saldo):</p><table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px;">${linhas.join("")}</table>`;
}

/**
 * A rotina diária: em cada empresa ativa com o Financeiro ligado, para quem ligou o resumo e tem acesso. Uma vez por
 * pessoa e dia (a marca é gravada antes do envio e volta se ele falhar): a rotina repetida não manda de novo.
 */
export async function enviarResumosFinanceiros(agora = new Date()) {
  const prefs = await prisma.preferenciaUsuario.findMany({ where: { chave: CHAVE_PREFERENCIA_EMAIL }, select: { usuarioId: true, valor: true } });
  const ligados = prefs.filter((p) => emailLigado(lerPreferenciaEmail(p.valor), "RESUMO_FINANCEIRO")).map((p) => p.usuarioId);
  if (!ligados.length) return { empresas: 0, enviados: 0 };
  const usuarios = await prisma.usuario.findMany({
    where: { id: { in: ligados }, ativo: true, empresa: { ativo: true } },
    select: { id: true, email: true, empresaId: true, role: true, perfilAcesso: { select: { ativo: true, permissoes: true } } },
  });
  const porEmpresa = new Map<string, typeof usuarios>();
  for (const u of usuarios) if (u.email?.trim()) porEmpresa.set(u.empresaId, [...(porEmpresa.get(u.empresaId) ?? []), u]);
  const comFinanceiro = new Set(await empresasComModulo(await soAtivas(porEmpresa.keys()), "financeiro"));
  for (const id of [...porEmpresa.keys()]) if (!comFinanceiro.has(id)) porEmpresa.delete(id);
  const dia = chaveDiaBR(agora);
  let enviados = 0;
  for (const empresaId of await filaDoDia(porEmpresa.keys())) {
    const pessoas = porEmpresa.get(empresaId)!;
    let naoSaiu = false;
    try {
      const [r, empresa] = await Promise.all([
        resumoDoDia(empresaId, agora),
        prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, nomeFantasia: true, telefone: true, email: true, site: true, logo: true, endereco: true, cidade: true, estado: true } }),
      ]);
      if (!empresa) continue;
      for (const u of pessoas) {
        const p = permissoesDoUsuario(u);
        const ve = { pagar: pode(p, "financeiro", "visualizar", u.role), receber: pode(p, "financeiro", "contasReceber", u.role) };
        const corpo = corpoResumoDoDia(r, ve, baseUrl(), agora);
        if (!corpo) continue;
        const html = montarEmailHtml({ empresa: { ...empresa, nome: nomeExibido(empresa) }, corpoHtml: corpo, botaoLabel: "Abrir o financeiro", botaoUrl: `${baseUrl()}/financeiro` });
        const marca = `${dia}:${u.id}`;
        if (!(await reservarMarca("resumo-financeiro", empresaId, marca))) continue;
        const res = await enviarEmailAoUsuario(empresaId, { id: u.id, email: u.email.trim() }, "RESUMO_FINANCEIRO", "Resumo financeiro do dia", html).catch(() => ({ ok: false }));
        if (res.ok) enviados++;
        else { naoSaiu = true; await devolverMarca("resumo-financeiro", empresaId, marca); }
      }
      if (naoSaiu) await falhaNaRotina(empresaId, new Error("O resumo financeiro não saiu por e-mail."));
      else await acertoNaRotina(empresaId);
    } catch (e) {
      console.error("[resumo-financeiro]", empresaId, (e as Error)?.message);
      await falhaNaRotina(empresaId, e);
    }
  }
  return { empresas: porEmpresa.size, enviados };
}

/** A NFS-e foi rejeitada (ou interrompida): avisa quem a enviou, se ligou o aviso e ainda tem a permissão Fiscal */
export async function avisarNotaRejeitada(notaId: string) {
  const nota = await prisma.notaFiscal.findUnique({ where: { id: notaId }, select: { id: true, empresaId: true, numero: true, tomadorNome: true, valorServicos: true, motivo: true } });
  if (!nota) return { ok: false as const, motivo: "sem-nota" };
  const envio = await prisma.notaFiscalEvento.findFirst({ where: { notaId, tipo: "ENVIO", usuarioId: { not: null } }, orderBy: { criadoEm: "desc" }, select: { usuarioId: true } });
  if (!envio?.usuarioId) return { ok: false as const, motivo: "sem-autor" };
  const u = await prisma.usuario.findFirst({
    where: { id: envio.usuarioId, empresaId: nota.empresaId, ativo: true },
    select: { id: true, email: true, role: true, perfilAcesso: { select: { ativo: true, permissoes: true } } },
  });
  if (!u?.email?.trim() || !pode(permissoesDoUsuario(u), "financeiro", "fiscal", u.role)) return { ok: false as const, motivo: "sem-destino" };
  const empresa = await prisma.empresa.findUnique({ where: { id: nota.empresaId }, select: { nome: true, nomeFantasia: true, telefone: true, email: true, site: true, logo: true, endereco: true, cidade: true, estado: true } });
  if (!empresa) return { ok: false as const, motivo: "sem-empresa" };
  const corpo = `<p>A prefeitura rejeitou a NFS-e de <strong>${escaparHtml(nota.tomadorNome)}</strong> (${escaparHtml(formatarMoeda(Number(nota.valorServicos)))}).</p>`
    + `<p><strong>Motivo:</strong> ${escaparHtml(nota.motivo ?? "não informado")}</p><p>Corrija e emita de novo.</p>`;
  const html = montarEmailHtml({ empresa: { ...empresa, nome: nomeExibido(empresa) }, corpoHtml: corpo, botaoLabel: "Abrir as notas com falha", botaoUrl: `${baseUrl()}/financeiro/notas-fiscais?situacao=falha` });
  const r = await enviarEmailAoUsuario(nota.empresaId, { id: u.id, email: u.email.trim() }, "NFSE_REJEITADA", `NFS-e rejeitada: ${nota.tomadorNome}`, html);
  return r.ok ? { ok: true as const } : { ok: false as const, motivo: "desligado" in r && r.desligado ? "desligado" : "envio" };
}
