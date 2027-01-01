/**
 * EQUIPAMENTO QUE MUDA DE LOCAL OU DE CLIENTE: o que acontece com o que já existe.
 *  - o histórico vai junto na ficha dele; cada OS continua no cliente e no local em que foi feita (lib/equipamento/local-na-data-server);
 *  - OS futuras dos planos: outro local do mesmo cliente, passam para o local novo; outro cliente, ele sai delas;
 *  - condensadora que vai para outro cliente: as evaporadoras que ficaram deixam de estar ligadas a ela.
 * `avisosDaMudanca` diz antes; `aplicarMudanca` faz, depois de gravado o cadastro.
 */
import { nomeOuFabricante } from "@/lib/equipamento-descricao";
import { prisma } from "@/lib/prisma";
import { plural } from "@/lib/texto/plural";
import { futurasComEquipamento, recolocarEquipamentoNasFuturas, retirarEquipamentoDasFuturas, textoRetirada, type Ator } from "@/lib/pmoc-futuras-server";
import { registrarAlteracaoEquipamento } from "@/lib/equipamento/historico-cadastro-server";

const ABERTAS_DO_PLANO = ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA"] as const;
const numeros = (l: { numero: string; chamadoNumero: string | null }[]) => l.slice(0, 3).map((o) => o.chamadoNumero ?? o.numero).join(", ") + (l.length > 3 ? ` e mais ${l.length - 3}` : "");

/** null = equipamento ou local não é da empresa; [] = o local é o mesmo */
export async function avisosDaMudanca(empresaId: string, equipamentoId: string, unidadeId: string): Promise<string[] | null> {
  const [eq, nova] = await Promise.all([
    prisma.equipamento.findFirst({ where: { id: equipamentoId, empresaId }, select: { unidadeId: true, ligadaA: { select: { nome: true, tipo: true, marca: true, modelo: true, capacidade: true, ativo: true, unidadeId: true, tipoEquipamento: { select: { nome: true } }, unidade: { select: { nome: true, clienteId: true } } } }, unidade: { select: { nome: true, clienteId: true } } } }),
    prisma.unidade.findFirst({ where: { id: unidadeId, empresaId }, select: { clienteId: true } }),
  ]);
  if (!eq || !nova) return null;
  if (eq.unidadeId === unidadeId) return [];
  const outroCliente = eq.unidade.clienteId !== nova.clienteId;
  const dele = { OR: [{ equipamentoId }, { atividades: { some: { equipamentos: { some: { equipamentoId } } } } }] };
  const [feitas, abertas, futuras, ligadas] = await Promise.all([
    prisma.ordemServico.count({ where: { empresaId, status: "CONCLUIDA", ...dele } }),
    prisma.ordemServico.findMany({
      where: { empresaId, status: { notIn: ["CONCLUIDA", "CANCELADA"] }, NOT: { status: { in: [...ABERTAS_DO_PLANO] }, pmocExecucoes: { some: {} } }, ...dele },
      select: { numero: true, chamadoNumero: true }, orderBy: { criadoEm: "desc" },
    }),
    futurasComEquipamento(equipamentoId, empresaId),
    prisma.equipamento.count({ where: { empresaId, ligadaAId: equipamentoId, ativo: true, ...(outroCliente ? { unidade: { clienteId: { not: nova.clienteId } } } : { unidadeId: { not: unidadeId } }) } }),
  ]);
  const a: string[] = [];
  const [feita, continua] = feitas === 1 ? ["OS concluída", "continua"] : ["OS concluídas", "continuam"];
  if (feitas) a.push(`${feitas} ${feita} ${continua} em ${eq.unidade.nome}, e o histórico segue nesta ficha.`);
  if (abertas.length) a.push(`Está em ${abertas.length} OS em aberto (${numeros(abertas)}), que não ${abertas.length === 1 ? "muda" : "mudam"} de local.`);
  for (const p of futuras) {
    const quais = `${plural(p.n, "OS futura", "OS futuras")} do ${p.nome}`;
    a.push(outroCliente ? `Sai de ${quais}.` : `Leva ${quais} para o novo local.`);
  }
  if (outroCliente && ligadas) a.push(`${plural(ligadas, "evaporadora deixa", "evaporadoras deixam")} de estar ligada${ligadas === 1 ? "" : "s"} a esta unidade externa.`);
  // No mesmo cliente a ligação fica (a externa pode servir dois locais): quem muda fica sabendo e decide
  else if (ligadas) a.push(`${plural(ligadas, "evaporadora ligada continua", "evaporadoras ligadas continuam")} em outro local. Conferir a ligação.`);
  const externa = eq.ligadaA;
  if (externa?.ativo && externa.unidade.clienteId === nova.clienteId && externa.unidadeId !== unidadeId) a.push(`Continua ligada à unidade externa ${nomeOuFabricante(externa)}, em ${externa.unidade.nome}. Conferir a ligação.`);
  return a;
}

/** Depois de gravar o local novo. Devolve o aviso de quem salvou (null = nada a dizer) */
export async function aplicarMudanca(equipamentoId: string, ator: Ator & { usuarioNome?: string | null }, de: string, para: { unidadeId: string; clienteId: string }): Promise<string | null> {
  if (de === para.unidadeId) return null;
  // sem-empresa: é o local de antes do equipamento, lido com a empresa por quem chama
  const clienteAntes = (await prisma.unidade.findUnique({ where: { id: de }, select: { clienteId: true } }))?.clienteId;
  if (!clienteAntes) return null;
  // PMOC B-1: levado para a unidade de OUTRO cliente: sai sozinho das OS futuras dos planos do cliente antigo
  if (clienteAntes !== para.clienteId) {
    const retirada = textoRetirada(await retirarEquipamentoDasFuturas(equipamentoId, ator, "mudou de cliente"));
    const soltas = await soltarEvaporadoras(equipamentoId, ator, para.clienteId);
    return [retirada, soltas && `${plural(soltas, "evaporadora deixou", "evaporadoras deixaram")} de estar ligada${soltas === 1 ? "" : "s"}.`].filter(Boolean).join(" ") || null;
  }
  // Outro local do mesmo cliente: sai das OS futuras do local antigo e entra nas do novo
  const saiu = await retirarEquipamentoDasFuturas(equipamentoId, ator, "mudou de local");
  if (!saiu.length) return null;
  const entrou = await recolocarEquipamentoNasFuturas(equipamentoId, ator, new Date(), "mudou de local: entrou nas OS futuras do novo local");
  const ficou = saiu.reduce((s, p) => s + p.mantidas, 0);
  return [
    ...entrou.map((p) => `${plural(p.n, "OS futura", "OS futuras")} do ${p.nome} no novo local.`),
    ficou ? `${plural(ficou, "OS futura ficou", "OS futuras ficaram")} no local antigo: cancele pela OS.` : "",
  ].filter(Boolean).join(" ") || null;
}

async function soltarEvaporadoras(condensadoraId: string, ator: { empresaId: string; usuarioId: string; usuarioNome?: string | null }, clienteNovo: string): Promise<number> {
  const ficaram = await prisma.equipamento.findMany({ where: { empresaId: ator.empresaId, ligadaAId: condensadoraId, unidade: { clienteId: { not: clienteNovo } } }, select: { id: true } });
  if (!ficaram.length) return 0;
  const c = await prisma.equipamento.findUnique({ where: { id: condensadoraId }, select: { nome: true, marca: true, modelo: true } });
  const rotulo = c?.nome || `${c?.marca ?? ""} ${c?.modelo ?? ""}`.trim() || "Unidade externa";
  await prisma.equipamento.updateMany({ where: { empresaId: ator.empresaId, id: { in: ficaram.map((e) => e.id) }, ligadaAId: condensadoraId }, data: { ligadaAId: null } });
  for (const e of ficaram) await registrarAlteracaoEquipamento(e.id, "ATUALIZADO", ator, { ligadaA: rotulo }, { ligadaA: null });
  return ficaram.length;
}
