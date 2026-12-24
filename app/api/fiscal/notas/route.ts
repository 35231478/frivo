import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirAlgumaPermissao, exigirPermissao } from "@/lib/permissoes-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { osJaFaturada } from "@/lib/faturamento-os";
import { emitirNotas, ErroEmissao, listarNotas, previaEmissao } from "@/lib/nfse/emissao-server";
import { marcarAvisosVistos } from "@/lib/nfse/webhook-server";
import { lerRascunho } from "@/lib/nfse/rascunho-server";
import { limparDiscriminacoes } from "@/lib/nfse/rascunho";
import { MAX_EMAILS_NOTA } from "@/lib/nfse/emails";
import { emSomenteLeitura } from "@/lib/acesso/somente-leitura";

/**
 * NFS-e da medição (ou da OS concluída, pela medição dela).
 *   GET  ?medicaoId=… | ?osId=…  [&previa=1]  as notas (e, com previa, o que falta e as notas que vão sair)
 *   POST { medicaoId, origem, ordemServicoId?, discriminacoes?, emails? }  emite (Financeiro › Fiscal)
 *   Com previa, quem emite recebe também o rascunho salvo (rascunho/route.ts).
 * Ver: Fiscal ou Medições. Empresa sempre a da sessão; id de outra empresa = 404. Quem tem Fiscal e
 * abre as notas tira do sino o resultado delas (autorizada/rejeitada).
 */
const VER: [string, "fiscal" | "medicoes"][] = [["financeiro", "fiscal"], ["financeiro", "medicoes"]];

function erro(e: unknown) {
  if (e instanceof ErroEmissao) return NextResponse.json({ erro: e.message, ...(e.pendencias ? { pendencias: e.pendencias } : {}) }, { status: e.status });
  throw e;
}

export async function GET(req: NextRequest) {
  const guard = await exigirAlgumaPermissao(VER);
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!;
  const empresaId = user.empresaId;
  const sp = req.nextUrl.searchParams;
  const osId = sp.get("osId");
  let medicaoId = sp.get("medicaoId");
  if (!medicaoId && !osId) return NextResponse.json({ erro: "Informe a medição ou a OS." }, { status: 400 });

  if (osId) {
    const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { id: true, status: true } });
    if (!os) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
    medicaoId = (await osJaFaturada(os.id))?.id ?? null;
  } else {
    const existe = await prisma.medicao.count({ where: { id: medicaoId!, empresaId } });
    if (!existe) return NextResponse.json({ erro: "Medição não encontrada. Atualize a página." }, { status: 404 });
  }
  // Medição cancelada: a emissão recusa ("A medição … está cancelada."); a tela nem oferece o "Emitir NFS-e"
  const medicaoCancelada = !!medicaoId && (await prisma.medicao.count({ where: { id: medicaoId, empresaId, status: "CANCELADA" } })) > 0;
  // Loja de Módulos: com a NFS-e desligada, a lista (histórico) continua e o "Emitir NFS-e" some — a emissão
  // automática da tela (?nfse=emitir, depois do Faturar) também não abre
  const podeEmitir = pode(user.permissoes as Permissoes, "financeiro", "fiscal", user.role) && (await temModulo(empresaId, "fiscal"));
  try {
    const notas = await listarNotas(empresaId, osId ? { ordemServicoId: osId, faturaDaOs: medicaoId } : { medicaoId: medicaoId! });
    // Quem cuida do fiscal viu o resultado das notas: sai do sino
    // (o somente leitura, como o Contador, só olha: o aviso fica para quem cuida do fiscal)
    if (podeEmitir && !emSomenteLeitura(user)) await marcarAvisosVistos(empresaId, notas.map((n) => n.id));
    const previa = sp.get("previa") === "1" && medicaoId ? await previaEmissao(empresaId, medicaoId) : null;
    // Frente F, item 3b: o rascunho salvo da emissão (só as descrições das notas que a medição ainda tem)
    const salvo = previa && podeEmitir ? await lerRascunho(empresaId, medicaoId!) : null;
    const rascunho = salvo ? { ...salvo, discriminacoes: limparDiscriminacoes(salvo.discriminacoes, previa!.grupos) } : null;
    // "Excluir nota" da linha pronta: a fatura diz que a nota saiu da lista (emitir ou salvar o rascunho traz de volta)
    const notaExcluida = !!medicaoId && (await prisma.nfseRascunho.count({ where: { medicaoId, empresaId, excluidaEm: { not: null } } })) > 0;
    return NextResponse.json({ medicaoId, podeEmitir, medicaoCancelada, notaExcluida, notas, previa, rascunho });
  } catch (e) { return erro(e); }
}

const schema = z.object({
  medicaoId: z.string().min(1).max(40),
  origem: z.enum(["OS", "MEDICAO"]),
  ordemServicoId: z.string().max(40).nullish(),
  discriminacoes: z.record(z.string().max(500), z.string().max(4000)).optional(),
  // Frente F, item 3b: os e-mails que recebem a nota (guardados nela; não vão ao PlugNotas)
  emails: z.array(z.string().max(254)).max(MAX_EMAILS_NOTA).optional(),
  // O número e a data do RPS, só quando a pessoa mudou
  rps: z.object({ numero: z.number().optional(), data: z.string().max(10).optional() }).strict().optional(),
}).strict();

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Pedido inválido. Atualize a página e tente de novo." }, { status: 400 });
  const { medicaoId, ...opcoes } = parsed.data;
  try {
    const resultado = await emitirNotas({ id: user.id, empresaId: user.empresaId }, medicaoId, opcoes);
    return NextResponse.json({ notas: resultado }, { status: 201 });
  } catch (e) { return erro(e); }
}
