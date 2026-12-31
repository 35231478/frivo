import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { cobrancasDaMedicao } from "@/lib/financeiro/parcelas-server";
import type { ConteudoProposta } from "@/lib/ia/acoes-token";
import type { ContextoIA } from "@/lib/ia/base";
import type { FeitoIA } from "@/lib/ia/proposta";
import { notaNoHistorico } from "@/lib/ia/nota-historico-server";
import { faturamentoDaOs } from "@/lib/faturamento/faturar-server";
import { numeroFatura } from "@/lib/faturamento/fatura";
import { chaveDiaCivil } from "@/lib/fuso";
import { formatarMoeda } from "@/lib/utils";
import { POST as lancarDespesa } from "@/app/api/ordens/[id]/despesas-campo/route";
import { POST as criarOrcamento } from "@/app/api/orcamentos/route";
import { POST as aprovarOrcamento } from "@/app/api/orcamentos/[id]/aprovacao-equipe/route";
import { POST as gerarOs } from "@/app/api/orcamentos/[id]/gerar-os/route";
import { POST as faturarOs } from "@/app/api/ordens/[id]/faturar/route";
import { POST as criarCliente } from "@/app/api/clientes/route";
import { POST as criarLocal } from "@/app/api/unidades/route";
import { POST as criarEquipamento } from "@/app/api/equipamentos/route";

/**
 * Frivo IA, tarefas pelo chat (grupo 3): o Confirmar da despesa da OS, do orçamento, do faturamento e do cadastro.
 * Cada tipo chama a rota da tela (permissão, módulo, escopo, regras e histórico são os dela). Aqui só se confere que o
 * valor continua o do cartão e se monta a frase do que foi feito.
 */
type Execucao = { ok: true; feito: FeitoIA; registro: string } | { ok: false; erro: string; status: number };
interface Ajuda {
  pedido: (caminho: string, metodo: string, dados: unknown) => NextRequest;
  erroDa: (r: Response) => Promise<string>;
  nota: string;
  /** A foto do comprovante que a pessoa anexou no cartão (só a despesa da OS usa) */
  comprovante?: string;
}

const TIPOS = ["despesa_os", "novo_orcamento", "aprovar_orcamento", "os_do_orcamento", "faturar_os", "novo_cliente", "novo_local", "novo_equipamento"];
const mudou = (o: string): Execucao => ({ ok: false, erro: `${o} mudou depois que o cartão foi preparado. Peça de novo no chat.`, status: 409 });
const recusa = (erro: string, status: number): Execucao => ({ ok: false, erro, status });

export async function executarComercial(c: ConteudoProposta, ctx: ContextoIA, a: Ajuda): Promise<Execucao | null> {
  if (!TIPOS.includes(c.tipo)) return null;
  const d = c.dados as Record<string, any>;
  const { empresaId } = ctx;
  const falhou = async (r: Response): Promise<Execucao> => recusa(await a.erroDa(r), r.status);
  const daUrl = (id: string) => ({ params: Promise.resolve({ id }) });
  const naOs = (ordemServicoId: string, texto: string) =>
    notaNoHistorico(ordemServicoId, ctx, `${texto} ${a.nota}`);

  if (c.tipo === "despesa_os" || c.tipo === "faturar_os") {
    const os = await prisma.ordemServico.findFirst({ where: { id: String(d.ordemServicoId), empresaId }, select: { id: true, numero: true } });
    if (!os) return recusa("OS não encontrada. Atualize a página.", 404);
    if (c.tipo === "despesa_os") {
      const r = await lancarDespesa(a.pedido(`/api/ordens/${os.id}/despesas-campo`, "POST", { ...d.corpo, ...(a.comprovante && { foto: a.comprovante }) }), daUrl(os.id));
      if (!r.ok) return falhou(r);
      const { id } = await r.json() as { id: string };
      const texto = `Despesa de ${formatarMoeda(Number(d.corpo.valor))} lançada na ${os.numero}, a aprovar.`;
      await naOs(os.id, texto);
      return { ok: true, feito: { texto, href: `/ordens/${os.id}` }, registro: id };
    }
    if ((await faturamentoDaOs(os.id)).saldo !== d.saldo) return mudou(`O valor da ${os.numero}`);
    const r = await faturarOs(a.pedido(`/api/ordens/${os.id}/faturar`, "POST", d.corpo), daUrl(os.id));
    if (!r.ok) return falhou(r);
    const j = await r.json() as { id: string; numero: string; jaExistia: boolean; parcelas?: number; avisoParcelas?: string };
    const fatura = `Fatura ${numeroFatura(j.numero)}`, href = `/financeiro/faturas/${j.id}`;
    if (j.jaExistia) return recusa(`A ${os.numero} já foi faturada: ${fatura}.`, 409);
    // O vencimento e o valor como ficaram gravados
    // Parcelada, a fatura guarda o vencimento padrão; o que vale é o da primeira parcela
    const gravada = await (j.parcelas
      ? prisma.contaReceber.findFirst({ where: { empresaId, ...cobrancasDaMedicao(j.id) }, orderBy: { dataVencimento: "asc" }, select: { dataVencimento: true } })
      : prisma.medicao.findFirst({ where: { id: j.id, empresaId }, select: { dataVencimento: true } })).catch(() => null);
    const vence = gravada?.dataVencimento ? chaveDiaCivil(gravada.dataVencimento).split("-").reverse().join("/") : null;
    const texto = `${fatura} de ${formatarMoeda(d.saldo)} gerada${j.parcelas ? ` em ${j.parcelas}x` : ""}${vence ? `, ${j.parcelas ? "1º vencimento" : "vencimento"} ${vence}` : ""}.${j.avisoParcelas ? ` ${j.avisoParcelas}` : ""} A nota e o boleto não saíram.`;
    await naOs(os.id, texto);
    return { ok: true, feito: { texto, href }, registro: j.id };
  }

  if (c.tipo === "novo_orcamento") {
    const r = await criarOrcamento(a.pedido("/api/orcamentos", "POST", d.corpo));
    if (!r.ok) return falhou(r);
    const o = await r.json() as { id: string; codigo: string; totalGeral: unknown };
    return { ok: true, feito: { texto: `${o.codigo} de ${formatarMoeda(Number(o.totalGeral))} para ${d.nome}, em rascunho.`, href: `/orcamentos/${o.id}` }, registro: o.id };
  }

  if (c.tipo === "aprovar_orcamento" || c.tipo === "os_do_orcamento") {
    const id = String(d.orcamentoId);
    const o = await prisma.orcamento.findFirst({ where: { id, empresaId }, select: { codigo: true, totalGeral: true } });
    if (!o) return recusa("Orçamento não encontrado. Atualize a página.", 404);
    const href = `/orcamentos/${id}`;
    if (c.tipo === "os_do_orcamento") {
      const r = await gerarOs(a.pedido(`/api/orcamentos/${id}/gerar-os`, "POST", d.corpo), daUrl(id));
      if (!r.ok) return falhou(r);
      const j = await r.json() as { os: { id: string; numero: string }; jaExistia: boolean };
      if (j.jaExistia) return recusa(`O ${o.codigo} já tem a ${j.os.numero}.`, 409);
      const texto = `${j.os.numero} aberta pelo ${o.codigo}.`;
      await naOs(j.os.id, texto);
      return { ok: true, feito: { texto, href: `/ordens/${j.os.id}` }, registro: j.os.id };
    }
    if (Number(o.totalGeral) !== d.total) return mudou(`O total do ${o.codigo}`);
    const r = await aprovarOrcamento(a.pedido(`/api/orcamentos/${id}/aprovacao-equipe`, "POST", { ...d.corpo, observacao: a.nota }), daUrl(id));
    if (!r.ok) return falhou(r);
    const { gerado } = await r.json() as { gerado?: { os?: { feito: string; numero?: string }; cobranca?: { feito: string } } };
    const partes = [
      `${o.codigo} aprovado, ${formatarMoeda(d.total)}.`,
      gerado?.os?.feito === "criada" && gerado.os.numero ? `${gerado.os.numero} aberta.` : null,
      gerado?.cobranca?.feito === "criada" ? "Fatura e conta a receber geradas." : null,
    ].filter(Boolean);
    return { ok: true, feito: { texto: partes.join(" "), href }, registro: id };
  }

  if (c.tipo === "novo_cliente") {
    // O mesmo cartão pedido duas vezes: o segundo não cria outro cadastro
    const mesmo = await prisma.cliente.findFirst({ where: { empresaId, nome: { equals: String(d.corpo.nome), mode: "insensitive" } }, select: { id: true } });
    if (mesmo) return recusa(`${d.corpo.nome} já está cadastrado.`, 409);
    const r = await criarCliente(a.pedido("/api/clientes", "POST", d.corpo));
    if (!r.ok) return falhou(r);
    const x = await r.json() as { id: string; nome: string };
    return { ok: true, feito: { texto: `Cliente ${x.nome} cadastrado.`, href: `/clientes/${x.id}` }, registro: x.id };
  }

  if (c.tipo === "novo_local") {
    const { clienteId, nome } = d.corpo as { clienteId: string; nome: string };
    if (await prisma.unidade.findFirst({ where: { empresaId, clienteId, nome: { equals: nome, mode: "insensitive" } }, select: { id: true } })) return recusa(`O local ${nome} já está cadastrado.`, 409);
    const r = await criarLocal(a.pedido("/api/unidades", "POST", d.corpo));
    if (!r.ok) return falhou(r);
    const x = await r.json() as { id: string; nome: string };
    return { ok: true, feito: { texto: `Local ${x.nome} cadastrado.`, href: `/clientes/${clienteId}` }, registro: x.id };
  }

  const r = await criarEquipamento(a.pedido("/api/equipamentos", "POST", d.corpo));
  if (!r.ok) return falhou(r);
  const x = await r.json() as { id: string };
  const texto = `Equipamento ${[d.corpo.marca, d.corpo.capacidade].filter(Boolean).join(" ")} cadastrado${d.corpo.setor ? ` em ${d.corpo.setor}` : ""}.`;
  return { ok: true, feito: { texto, href: `/equipamentos/${x.id}` }, registro: x.id };
}
