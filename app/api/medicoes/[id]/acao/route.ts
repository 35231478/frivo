import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { registrarPedido } from "@/lib/pedido-cliente/server";
import { acaoMedicaoSchema } from "@/lib/validations";
import { buildMedicaoPublicUrl } from "@/lib/medicao-helpers";
import { ErroCobrancaMedicao, desfazerContasDaMedicao } from "@/lib/financeiro-server";
import { acertarVendaDaFatura } from "@/lib/estoque/venda-server";
import { aprovarMedicao, marcarEnviada } from "@/lib/faturamento/aprovar-medicao-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { motivoNaoEnviar, motivoNaoRegistrarPagamento, numeroFatura, referenciaNota, rotuloMedicao } from "@/lib/faturamento/fatura";
import { desfazerPasso } from "@/lib/faturamento/desfazer-passo-server";
import { z } from "zod";
import { baixaFutura, msgBaixaFutura } from "@/lib/financeiro/baixa-futura";
import { MEDICAO_APROVADA } from "@/lib/faturamento/rotina-contratos";
import { formatarMoeda, LABELS_STATUS_MEDICAO, whatsappLink } from "@/lib/utils";
import { destinoFinanceiro, paraDoMailto } from "@/lib/cliente/contato-marcado";
import { ErroConta, cobrancasDaMedicao, cobrancasQueTravamMedicao, liberarCobrancasDaMedicao, registrarRecebimento, travarMedicaoComCobrancas } from "@/lib/financeiro/parcelas-server";

import { agendarPush } from "@/lib/push/eventos";
import { confirmarQuitadas } from "@/lib/financeiro/confirmacao-pagamento";
import { motivoSemConta } from "@/lib/financeiro/conta-obrigatoria";
import { contaBancariaParaGravar, respostaRefEmpresa } from "@/lib/ref-empresa";
import { chaveHojeBR } from "@/lib/fuso";
import { saudacao } from "@/lib/mensagens/saudacao";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import type { Prisma } from "@prisma/client";
type Params = { params: Promise<{ id: string }> };

const CANAL_ENVIO = z.enum(["email", "whatsapp", "copiar"]);

export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "medicoes");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const corpo = await req.json();
  const parsed = acaoMedicaoSchema.safeParse(corpo);
  if (!parsed.success) {
    return erroDeValidacao(parsed.error);
  }
  const a = parsed.data;
  // Por onde o envio sai (e-mail ou WhatsApp): o contato é conferido antes de o status mudar
  const canal = CANAL_ENVIO.safeParse(corpo?.canal).data;

  const medicao = await prisma.medicao.findFirst({
    where: { id, empresaId },
    include: { cliente: true, empresa: true, _count: { select: { itens: true } } },
  });
  if (!medicao) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  const cliente = medicao.cliente;
  const origin = req.nextUrl.origin;

  const trilha = (acao: string, mudancas: string[] = [], tx?: Prisma.TransactionClient) => registrarTrilha({
    empresaId, usuarioId: session.user!.id, grupo: "FATURA", acao,
    mudancas: [`Cliente: ${cliente.nome}`, `Valor: ${formatarMoeda(Number(medicao.valorLiquido))}`, ...mudancas],
  }, tx);

  switch (a.acao) {
    case "ENVIAR": {
      if (medicao.status !== "RASCUNHO" && medicao.status !== "AGUARDANDO_APROVACAO") {
        return NextResponse.json({ erro: "A medição não pode ser enviada nesta situação. Atualize a página." }, { status: 400 });
      }
      const doc = medicao.avulsa ? "fatura" : "medição";
      // Tudo conferido antes de marcar enviada: um envio recusado deixa o rascunho como estava
      const motivo = medicao.status === "RASCUNHO" && motivoNaoEnviar({ itens: medicao._count.itens, valorLiquido: Number(medicao.valorLiquido) }, doc);
      if (motivo) return NextResponse.json({ erro: motivo }, { status: 400 });
      // O e-mail e o WhatsApp de cobrança; sem eles, os contatos marcados no Financeiro, o principal e o cadastro
      const { emails, whatsapp: whatsappDestino } = await destinoFinanceiro(cliente);
      if (canal === "email" && !emails.length) {
        return NextResponse.json({ erro: "Cliente sem e-mail de faturamento. Preencha no cadastro do cliente para enviar a medição." }, { status: 400 });
      }
      if (canal === "whatsapp" && !whatsappDestino) {
        return NextResponse.json({ erro: "Cliente sem WhatsApp de faturamento. Preencha no cadastro do cliente para enviar a medição." }, { status: 400 });
      }
      if (!(await marcarEnviada(id))) return NextResponse.json({ erro: "A medição não pode ser enviada nesta situação. Atualize a página." }, { status: 409 });
      const publicUrl = buildMedicaoPublicUrl(medicao.tokenPublico, origin);
      const assunto = `${referenciaNota(medicao)} · ${nomeExibido(medicao.empresa)}`;
      const corpo =
        `${saudacao()}\n\nSegue ${medicao.avulsa ? `a fatura nº ${numeroFatura(medicao.numero)}` : `a medição ${medicao.numero} para avaliação e aprovação`}:\n\n${publicUrl}\n\n` +
        `Atenciosamente,\n${nomeExibido(medicao.empresa)}`;
      return NextResponse.json({
        ok: true,
        publicUrl,
        mailtoUrl: emails.length
          ? `mailto:${paraDoMailto(emails)}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`
          : null,
        whatsappUrl: whatsappDestino ? whatsappLink(whatsappDestino, `${corpo}`) : null,
      });
    }

    case "APROVAR_MANUAL": {
      if (medicao.status !== "AGUARDANDO_APROVACAO") {
        return NextResponse.json({ erro: "A medição não está aguardando aprovação. Atualize a página." }, { status: 400 });
      }
      // Atômico (b): o 2º "Aprovar" simultâneo não passa daqui; a conta nasce uma vez só (núcleo único, D2 no vencimento)
      // QA-49/50: sem conta a receber, nada é aprovado e o motivo volta para a tela
      const aprovada = await aprovarMedicao(id).catch((e) => {
        if (e instanceof ErroCobrancaMedicao) return { erro: e.message };
        throw e;
      });
      if (aprovada && "erro" in aprovada) return NextResponse.json({ erro: aprovada.erro }, { status: 409 });
      if (!aprovada) return NextResponse.json({ erro: "A medição não está aguardando aprovação. Atualize a página." }, { status: 409 });
      await trilha(`Aprovou a ${rotuloMedicao(medicao)}`);
      return NextResponse.json({ ok: true, status: aprovada.status });
    }

    case "REGISTRAR_PC": {
      if (medicao.status !== "AGUARDANDO_PC") {
        return NextResponse.json({ erro: "A medição não está aguardando o pedido de compra. Atualize a página." }, { status: 400 });
      }
      if (!a.pcNumero) return NextResponse.json({ erro: "Informe o número do PC" }, { status: 400 });
      // Um jeito só: o PC da fatura é o PEDIDO DO CLIENTE das OS/orçamentos dela (lib/pedido-cliente) — fica nelas
      // também, entra na discriminação da NFS-e, e a fatura segue para a nota
      const r = await registrarPedido({ empresaId, usuarioId: session.user!.id }, { numero: a.pcNumero }, { medicaoId: id });
      if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
      if (a.pcAnexoUrl) await prisma.medicao.update({ where: { id }, data: { pcAnexoUrl: a.pcAnexoUrl } });
      const depois = await prisma.medicao.findUnique({ where: { id }, select: { status: true } });
      return NextResponse.json({ ok: true, status: depois?.status ?? "PC_RECEBIDO", alerta: r.alerta });
    }

    case "REGISTRAR_NF": {
      if (medicao.status !== "PC_RECEBIDO") {
        return NextResponse.json({ erro: "A medição não está liberada para a nota fiscal. Atualize a página." }, { status: 400 });
      }
      if (!a.nfNumero) return NextResponse.json({ erro: "Informe o número da NF" }, { status: 400 });
      // NFS-e emitida aqui pelo PlugNotas (enviando, processando ou autorizada): registrar outra à mão duplicaria a NF
      const nfse = await prisma.notaFiscal.count({ where: { medicaoId: id, status: { in: ["ENVIANDO", "PROCESSANDO", "CONCLUIDO"] } } });
      if (nfse) {
        return NextResponse.json({ erro: "Esta medição já tem NFS-e emitida pelo sistema (veja “Notas fiscais (NFS-e)”). Não registre outra à mão." }, { status: 409 });
      }
      await prisma.medicao.update({
        where: { id },
        data: {
          status: "NF_EMITIDA",
          nfNumero: a.nfNumero,
          nfUrl: a.nfUrl || null,
          nfs: { create: { numero: a.nfNumero, url: a.nfUrl || null } },
        },
      });
      // Conta a receber (ou as parcelas dela) passa a "A receber" quando a NF é emitida
      await liberarCobrancasDaMedicao(id);
      return NextResponse.json({ ok: true, status: "NF_EMITIDA" });
    }

    case "REGISTRAR_BOLETO": {
      if (medicao.status !== "NF_EMITIDA") {
        return NextResponse.json({ erro: "Emita a NF antes de gerar o boleto" }, { status: 400 });
      }
      await prisma.medicao.update({
        where: { id },
        data: {
          status: "BOLETO_GERADO",
          boletoUrl: a.boletoUrl || null,
          boletoCodigoBarras: a.boletoCodigoBarras || null,
        },
      });
      return NextResponse.json({ ok: true, status: "BOLETO_GERADO" });
    }

    case "REGISTRAR_PAGAMENTO": {
      // A baixa é do Contas a Receber: pede também a permissão de lá (a mesma de contas-receber/[id]/recebimentos)
      const podeReceber = await exigirPermissao("financeiro", "contasReceber");
      if (podeReceber.erro) return podeReceber.resposta;
      // D7: cancelada não recebe; rascunho e "aguardando aprovação" também não (a conta a receber nasce na aprovação)
      const naoPaga = motivoNaoRegistrarPagamento(medicao);
      if (naoPaga) return NextResponse.json({ erro: naoPaga }, { status: 400 });
      // D-14: a data do recebimento vai até hoje, como no Informar recebimento (a tela já não deixa; a API também não)
      if (baixaFutura(a.dataPagamento)) return NextResponse.json({ erro: msgBaixaFutura("Data do recebimento") }, { status: 400 });
      // Cobrança em perda: o pagamento entra pelo "Reverter perda" (a recuperação), não marcando a fatura paga.
      // Renegociada: o pagamento entra pelas cobranças da renegociação (quitada ela, a fatura fica PAGA)
      const travadas = await prisma.contaReceber.findMany({
        where: { ...cobrancasDaMedicao(id), excluidaEm: null, status: { in: ["PERDA", "RENEGOCIADO"] } },
        select: { numero: true, status: true, renegociadaEm: { select: { numero: true } } }, orderBy: { criadoEm: "asc" },
      });
      const emPerda = travadas.filter((c) => c.status === "PERDA");
      if (emPerda.length) {
        return NextResponse.json({ erro: `${emPerda.map((c) => c.numero).join(", ")} está em perda: registre o que o cliente pagou em “Reverter perda”, no Contas a Receber.` }, { status: 409 });
      }
      if (travadas.length) {
        const r = travadas[0];
        return NextResponse.json({ erro: `${travadas.map((c) => c.numero).join(", ")} foi renegociada: informe o recebimento na renegociação${r.renegociadaEm ? ` (${r.renegociadaEm.numero})` : ""}. Quitada ela, a fatura fica paga.` }, { status: 409 });
      }
      // QA-49: sem nenhuma cobrança (conta ou parcela) a medição não fica paga: o dinheiro não teria onde entrar
      const cobrancas = await prisma.contaReceber.count({ where: { ...cobrancasDaMedicao(id), excluidaEm: null, status: { not: "CANCELADO" } } });
      if (!cobrancas) {
        return NextResponse.json({ erro: "Esta medição não tem conta a receber: o recebimento não teria onde entrar. Cancele a medição e lance de novo." }, { status: 409 });
      }
      const diaPg = a.dataPagamento?.slice(0, 10) || chaveHojeBR();
      if (baixaFutura(diaPg)) return NextResponse.json({ erro: msgBaixaFutura("Data do recebimento") }, { status: 400 });
      const dataPg = new Date(diaPg);
      // FX-20: a conta de recebimento é a escolhida ou a da cobrança; sem nenhuma, o dinheiro ficava fora do extrato
      let contaBancariaId: string | null;
      try { contaBancariaId = (await contaBancariaParaGravar(a.contaBancariaId, empresaId)).contaBancariaId ?? null; }
      catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
      // A fatura paga e as baixas numa transação só: uma baixa recusada não deixa a fatura paga com a conta em aberto
      const quitadas: string[] = [];
      try {
        const pagou = await prisma.$transaction(async (tx) => {
          await travarMedicaoComCobrancas(tx, id);
          // D7 atômico: só marca paga se, neste instante, a aprovação já passou (outra aba pode ter cancelado)
          const paga = await tx.medicao.updateMany({
            where: { id, empresaId, status: { in: [...MEDICAO_APROVADA] } },
            data: {
              status: "PAGO",
              dataPagamento: dataPg,
              formaPagamento: a.formaPagamento || null,
            },
          });
          if (paga.count !== 1) return false;
          // Cada cobrança em aberto (conta ou parcela) recebe o que falta, pelo caminho único da baixa
          const abertas = await tx.contaReceber.findMany({
            where: { ...cobrancasDaMedicao(id), excluidaEm: null, status: { notIn: ["RECEBIDO", "CANCELADO", "PERDA", "RENEGOCIADO"] } },
            select: { id: true, contaBancariaId: true }, orderBy: { criadoEm: "asc" },
          });
          for (const c of abertas) {
            const semConta = motivoSemConta("receber", contaBancariaId ?? c.contaBancariaId);
            if (semConta) throw new ErroConta(400, semConta);
            const r = await registrarRecebimento(tx, {
              empresaId, contaId: c.id, data: dataPg, formaPagamento: a.formaPagamento || null, contaBancariaId,
              origem: "MEDICAO", usuarioId: session.user!.id,
            });
            if (r.quitou) quitadas.push(c.id);
          }
          return true;
        }, { timeout: 30_000 });
        if (!pagou) return NextResponse.json({ erro: "A medição mudou de situação. Atualize a página." }, { status: 409 });
      } catch (e) {
        if (e instanceof ErroConta) return NextResponse.json({ erro: e.message }, { status: e.status });
        throw e;
      }
      agendarPush(() => confirmarQuitadas(quitadas));
      return NextResponse.json({ ok: true, status: "PAGO" });
    }

    case "CANCELAR": {
      // O dinheiro já se mexeu numa parcela (ou parte da conta entrou): resolver no Contas a Receber antes
      // Tudo numa transação, com a fatura e as cobranças trancadas: a baixa ou o boleto que chega no mesmo instante
      // espera, e uma falha no meio não deixa a fatura cancelada com as contas de pé
      const recusa = await prisma.$transaction(async (tx) => {
        await travarMedicaoComCobrancas(tx, id);
        const agora = await tx.medicao.findUniqueOrThrow({ where: { id }, select: { status: true } });
        if (agora.status === "CANCELADA") return { erro: "Esta fatura já está cancelada. Atualize a página." };
        const travam = await cobrancasQueTravamMedicao(id, tx);
        if (travam.length) return { erro: `Há recebimento ou boleto emitido em ${travam.map((t) => t.numero).join(", ")}. Resolva no Contas a Receber antes de cancelar.` };
        if (agora.status === "PAGO") return { erro: "Fatura paga não pode ser cancelada. Estorne o recebimento no Contas a Receber antes." };
        // A NFS-e continua valendo na prefeitura depois que a fatura sai: a que está a caminho espera a resposta; a
        // autorizada pede a confirmação de que foi cancelada lá (pelo Frivo, a nota cancelada já não entra nesta lista)
        const notas = await tx.notaFiscal.findMany({ where: { medicaoId: id, status: { in: ["ENVIANDO", "PROCESSANDO", "CONCLUIDO"] } }, select: { id: true, numero: true, status: true } });
        if (notas.some((n) => n.status !== "CONCLUIDO")) return { erro: "Há NFS-e em processamento na prefeitura. Aguarde a resposta antes de cancelar a fatura." };
        if (notas.length && !a.notaCancelada) {
          const quais = notas.map((n) => n.numero ?? "sem número").join(", ");
          return { erro: `NFS-e autorizada nesta fatura: ${quais}. Cancele a nota no quadro Notas fiscais antes de cancelar a fatura.`, codigo: "NOTA_AUTORIZADA" };
        }
        for (const n of notas) {
          await tx.notaFiscalEvento.create({ data: { notaId: n.id, tipo: "FATURA_CANCELADA", status: n.status, mensagem: `${rotuloMedicao(medicao)} cancelada, com a confirmação de que a nota foi cancelada na prefeitura.`, usuarioId: session.user!.id } });
        }
        await tx.medicao.update({ where: { id }, data: { status: "CANCELADA" } });
        await desfazerContasDaMedicao({ id, numero: medicao.numero, empresaId }, session.user!.id, tx);
        // QA-38: o que a venda sem OS tinha baixado volta ao estoque
        await acertarVendaDaFatura(tx, { empresaId, usuarioId: session.user!.id }, id);
        await trilha(`Cancelou a ${rotuloMedicao(medicao)}`, [`Situação anterior: ${LABELS_STATUS_MEDICAO[agora.status] ?? agora.status}`], tx);
        return null;
      }, { timeout: 20_000 }).catch((e) => { if (e instanceof ErroConta) return { erro: e.message }; throw e; });
      if (recusa) return NextResponse.json(recusa, { status: 409 });
      return NextResponse.json({ ok: true, status: "CANCELADA" });
    }

    case "VOLTAR_RASCUNHO":
    case "DESFAZER_NF":
    case "DESFAZER_BOLETO": {
      const r = await desfazerPasso(empresaId, id, a.acao);
      return "erro" in r ? NextResponse.json(r, { status: 409 }) : NextResponse.json({ ok: true, ...r });
    }

    default:
      return NextResponse.json({ erro: "Ação desconhecida" }, { status: 400 });
  }
}
