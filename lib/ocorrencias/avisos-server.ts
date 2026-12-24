/**
 * A34 — OCORRÊNCIAS: os avisos a quem trata.
 *  - na abertura: push (se a regra do tipo manda), depois da gravação;
 *  - a rotina diária (/api/cron/ocorrencias): regrava as etapas (o orçamento mudou por fora), ESCALONA a que passou dos N
 *    dias do tipo (soma o papel do escalonamento e avisa), manda o LEMBRETE da etapa parada (A orçar, Enviado sem
 *    resposta, Aprovado sem corretiva, Recusado) e o RESUMO DIÁRIO por e-mail de quem pediu (regra com "Resumo diário").
 * Só empresas com Ocorrências ligadas. Idempotente: o escalonamento e o lembrete de cada etapa saem uma vez; o resumo,
 * uma vez por pessoa por dia.
 */
import { prisma } from "@/lib/prisma";
import { filaDoDia } from "@/lib/rotinas/tempo";
import { comResumoDePush, enviarPush } from "@/lib/push/servidor";
import { agendarPush } from "@/lib/push/eventos";
import { clienteNoAviso, msgOcorrencia } from "@/lib/push/tipos";
import { baseUrl, enviarEmailInterno, type ResultadoEmail } from "@/lib/email";
import { partesBR } from "@/lib/fuso";
import { montarEmailHtml } from "@/lib/email-templates";
import { SELECT_EMPRESA_EMAIL, empresaDoEmail } from "@/lib/email-empresa";
import { rotuloDoEquipamento } from "@/lib/pmoc-ocorrencias";
import {
  ROTULO_LEMBRETE, ROTULO_PAPEL, ROTULO_TIPO, diasEntre, escalonamentoDevido, lembreteDevido, linhaDoResumo,
  type EtapaComLembrete, type EtapaOcorrencia, type TipoOcorrencia,
} from "@/lib/ocorrencias/regras";
import { configOcorrencias, pessoasDaEmpresa, quemTrata, regrasDaEmpresa } from "@/lib/ocorrencias/quem-trata-server";
import { ABERTA, atualizarEtapas, registrarEvento, semDerrubarOcorrencias } from "@/lib/ocorrencias/servidor";
import { desligaramEmail } from "@/lib/notificacoes-email/servidor";
import { acertoNaRotina, falhaNaRotina, soAtivas } from "@/lib/rotinas/servidor";
import { plural } from "@/lib/texto/plural";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const curto = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

const SELECT_AVISO = {
  id: true, empresaId: true, tipo: true, descricao: true, responsaveis: true, criadoPorId: true,
  cliente: { select: { nome: true, nomeFantasia: true } },
  equipamento: { select: { nome: true, marca: true, modelo: true, patrimonio: true } },
} as const;

/** O título curto: o equipamento ou o começo da descrição */
function tituloDe(o: { descricao: string; equipamento: Parameters<typeof rotuloDoEquipamento>[0] | null }): string {
  return o.equipamento ? rotuloDoEquipamento(o.equipamento) : curto(o.descricao.trim(), 80);
}

/** Um push às pessoas da ocorrência (a chave não repete para a mesma pessoa) */
async function pushDa(id: string, motivo: string, chave: string, usuarios?: string[], menosQuemRegistrou = false) {
  const o = await prisma.pmocOcorrencia.findUnique({ where: { id }, select: SELECT_AVISO });
  if (!o?.tipo) return;
  const para = (usuarios ?? o.responsaveis).filter((u) => !menosQuemRegistrou || u !== o.criadoPorId);
  if (!para.length) return;
  await enviarPush({
    empresaId: o.empresaId, tipo: "OCORRENCIA", alcance: "pessoal", usuarios: para, chave,
    mensagem: (q) => msgOcorrencia({ id: o.id, motivo, tipo: ROTULO_TIPO[o.tipo as TipoOcorrencia], titulo: tituloDe(o), cliente: clienteNoAviso(q, o.cliente ? o.cliente.nomeFantasia || o.cliente.nome : null) }),
  });
}

/** O push da abertura (depois da resposta; nunca lança). Quem registrou já sabe: não recebe o próprio aviso */
export function avisarAbertura(id: string): void {
  agendarPush(() => pushDa(id, "Nova pendência", `ocorrencia-aberta:${id}`, undefined, true));
}

/* ───────── a rotina diária ───────── */

export interface ResumoRotina { empresas: number; etapas: number; escalonadas: number; lembretes: number; resumos: number }

/** A rotina de UMA empresa (o cron chama para cada uma com Ocorrências ligadas) */
export async function processarEmpresa(empresaId: string, agora = new Date()): Promise<Omit<ResumoRotina, "empresas"> & { resumoFalhou?: true }> {
  const r = { etapas: 0, escalonadas: 0, lembretes: 0, resumos: 0 };
  const [config, regras, pessoas] = await Promise.all([configOcorrencias(empresaId), regrasDaEmpresa(empresaId), pessoasDaEmpresa(empresaId)]);
  if (!config.ligadas) return r;
  const ctx = { config, regras, pessoas };
  r.etapas = await atualizarEtapas(empresaId, { ctx, agora });

  const abertas = await prisma.pmocOcorrencia.findMany({
    where: { empresaId, ...ABERTA },
    select: { id: true, tipo: true, etapa: true, etapaEm: true, lembreteEm: true, criadoEm: true, escalonadaEm: true, clienteId: true, atividade: { select: { tecnicoId: true } } },
  });
  // Escalonamentos e lembretes da mesma rodada saem juntos: muitos, um resumo por pessoa
  await comResumoDePush(async () => { for (const o of abertas) {
    const tipo = o.tipo as TipoOcorrencia;
    const regra = regras[tipo];

    // escalonamento: soma o papel do escalonamento a quem já trata
    if (escalonamentoDevido(o, regra, agora)) {
      const q = await quemTrata({ empresaId, tipo, tecnicoId: o.atividade?.tecnicoId ?? null, clienteId: o.clienteId }, regra, { etapa: o.etapa, escalonada: true }, pessoas);
      const { count } = await prisma.pmocOcorrencia.updateMany({ where: { id: o.id, escalonadaEm: null }, data: { escalonadaEm: agora, responsaveis: q.usuarios } });
      if (count) {
        r.escalonadas++;
        const dias = diasEntre(o.criadoEm, agora);
        await registrarEvento(prisma, { empresaId, ocorrenciaId: o.id, tipo: "ESCALONADA", texto: `Aberta há ${plural(dias, "dia", "dias")}: escalonada para ${ROTULO_PAPEL[regra.escalonaPapel!]}.` });
        if (regra.avisoPush) await semDerrubarOcorrencias("push do escalonamento", () => pushDa(o.id, `Escalonada (${plural(dias, "dia", "dias")})`, `ocorrencia-escalonada:${o.id}`));
      }
    }

    // lembrete da etapa parada (um por etapa)
    const parada = lembreteDevido(o, config, agora);
    if (parada !== null) {
      const { count } = await prisma.pmocOcorrencia.updateMany({ where: { id: o.id, etapa: o.etapa, lembreteEm: o.lembreteEm }, data: { lembreteEm: agora } });
      if (count) {
        r.lembretes++;
        const rotulo = ROTULO_LEMBRETE[o.etapa as EtapaComLembrete];
        await registrarEvento(prisma, { empresaId, ocorrenciaId: o.id, tipo: "LEMBRETE", texto: `Lembrete: ${rotulo} há ${parada} dias.` });
        if (regra.avisoPush) await semDerrubarOcorrencias("push do lembrete", () => pushDa(o.id, `${rotulo} há ${parada} dias`, `ocorrencia-lembrete:${o.id}:${o.etapa}:${o.etapaEm?.toISOString() ?? ""}`));
      }
    }
  } });

  const resumo = await enviarResumos(empresaId, regras, agora);
  r.resumos = resumo.enviados;
  return resumo.falhou ? { ...r, resumoFalhou: true } : r;
}

const REFERENCIA_RESUMO = "RESUMO_PENDENCIAS";

/** Um resumo por pessoa por dia (de Brasília), reservado no registro de e-mails antes de enviar. A falha não conta. */
async function reservarResumoDoDia(empresaId: string, usuarioId: string, para: string, assunto: string, agora: Date): Promise<string | null> {
  const p = partesBR(agora);
  const inicioDoDia = new Date(Date.UTC(p.ano, p.mes, p.dia, 3));
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`resumo-pendencias:${usuarioId}`}))`;
    const ja = await tx.emailLog.count({ where: { empresaId, referenciaId: usuarioId, referenciaTipo: REFERENCIA_RESUMO, status: "ENVIADO", enviadoEm: { gte: inicioDoDia } } });
    if (ja) return null;
    return (await tx.emailLog.create({ data: { empresaId, para, assunto, referenciaId: usuarioId, referenciaTipo: REFERENCIA_RESUMO, status: "ENVIADO", enviadoEm: agora }, select: { id: true } })).id;
  });
}

/** O resumo diário por e-mail: a cada responsável, as abertas dos tipos cuja regra pede o resumo */
async function enviarResumos(empresaId: string, regras: Awaited<ReturnType<typeof regrasDaEmpresa>>, agora: Date): Promise<{ enviados: number; falhou: boolean }> {
  const nada = { enviados: 0, falhou: false };
  const tipos = (Object.keys(regras) as TipoOcorrencia[]).filter((t) => regras[t].avisoResumo);
  if (!tipos.length) return nada;
  const linhas = await prisma.pmocOcorrencia.findMany({
    where: { empresaId, ...ABERTA, tipo: { in: tipos } },
    orderBy: { criadoEm: "asc" },
    select: { ...SELECT_AVISO, etapa: true, etapaEm: true, criadoEm: true },
  });
  if (!linhas.length) return nada;
  // O resumo é diário, por pessoa (reservarResumoDoDia): a rodada repetida não manda de novo, e a que parou no meio manda
  // só a quem ainda não recebeu
  const porPessoa = new Map<string, typeof linhas>();
  for (const l of linhas) for (const u of l.responsaveis) porPessoa.set(u, [...(porPessoa.get(u) ?? []), l]);
  const [usuarios, empresa] = await Promise.all([
    prisma.usuario.findMany({ where: { id: { in: [...porPessoa.keys()] }, empresaId, ativo: true }, select: { id: true, nome: true, email: true } }),
    prisma.empresa.findUnique({ where: { id: empresaId }, select: SELECT_EMPRESA_EMAIL }),
  ]);
  if (!empresa) return nada;
  // Quem desligou o resumo por e-mail (Meu perfil › Preferências) fica de fora; o sino e o push seguem iguais
  const desligados = await desligaramEmail(usuarios.map((u) => u.id), "OCORRENCIAS");
  let enviados = 0;
  let falhou = false;
  for (const u of usuarios) {
    const delas = porPessoa.get(u.id) ?? [];
    if (!delas.length || !u.email.trim() || desligados.has(u.id)) continue;
    const itens = delas.map((l) => {
      const cliente = l.cliente ? l.cliente.nomeFantasia || l.cliente.nome : "";
      const linha = linhaDoResumo({ tipo: l.tipo as TipoOcorrencia, titulo: tituloDe(l), etapa: (l.etapa as EtapaOcorrencia) ?? "A_ORCAR", diasNaEtapa: diasEntre(l.etapaEm ?? l.criadoEm, agora) });
      return `<li style="margin:0 0 6px;">${esc(linha)}${cliente ? ` <span style="color:#6b7280;">(${esc(cliente)})</span>` : ""}</li>`;
    }).join("");
    const n = delas.length;
    const corpo = `<p>${n} ${n === 1 ? "pendência aberta" : "pendências abertas"} para tratar:</p><ul style="padding-left:18px;">${itens}</ul>`;
    const html = montarEmailHtml({ empresa: empresaDoEmail(empresa), corpoHtml: corpo, botaoLabel: "Abrir Pendências técnicas", botaoUrl: `${baseUrl()}/ocorrencias` });
    const para = u.email.trim(), assunto = `Pendências técnicas abertas: ${n}`;
    const reserva = await reservarResumoDoDia(empresaId, u.id, para, assunto, agora);
    if (!reserva) continue; // o resumo de hoje já saiu (ou outra rodada está mandando)
    const res: ResultadoEmail = await enviarEmailInterno(empresaId, para, assunto, html).catch(() => ({ ok: false, erro: "Não foi possível enviar o e-mail. Confira Configurações › E-mail." }));
    if (res.ok) enviados++;
    else {
      await prisma.emailLog.update({ where: { id: reserva }, data: { status: "ERRO", erro: res.erro ?? "Não foi possível enviar o e-mail. Confira Configurações › E-mail." } });
      falhou = true;
    }
  }
  return { enviados, falhou };
}

/** A rotina diária de todas as empresas com Ocorrências ligadas (uma empresa que falha não derruba as outras) */
export async function processarOcorrencias(agora = new Date()): Promise<ResumoRotina> {
  const empresas = await prisma.pmocOcorrencia.findMany({ where: ABERTA, distinct: ["empresaId"], select: { empresaId: true } });
  const ligadas = await prisma.configuracao.findMany({ where: { empresaId: { in: empresas.map((e) => e.empresaId) }, ocorrenciasLigadas: false }, select: { empresaId: true } });
  const fora = new Set(ligadas.map((l) => l.empresaId));
  const total: ResumoRotina = { empresas: 0, etapas: 0, escalonadas: 0, lembretes: 0, resumos: 0 };
  // Rotinas: empresa inativa fica de fora; a falha de uma empresa fica registrada (aviso ao administrador)
  for (const empresaId of await filaDoDia(await soAtivas(empresas.map((e) => e.empresaId)))) {
    if (fora.has(empresaId)) continue;
    let falha: unknown = null;
    const r = await semDerrubarOcorrencias(`rotina ${empresaId}`, () => processarEmpresa(empresaId, agora).catch((e) => { falha = e; throw e; }));
    if (!r) { await falhaNaRotina(empresaId, falha ?? new Error("Falha nas ocorrências da empresa.")); continue; }
    // Quem ficou sem o resumo por erro de envio recebe na próxima rodada; o administrador vê a falha
    if (r.resumoFalhou) await falhaNaRotina(empresaId, new Error("O resumo das pendências técnicas não saiu por e-mail."));
    else await acertoNaRotina(empresaId);
    total.empresas++;
    total.etapas += r.etapas; total.escalonadas += r.escalonadas; total.lembretes += r.lembretes; total.resumos += r.resumos;
  }
  return total;
}
