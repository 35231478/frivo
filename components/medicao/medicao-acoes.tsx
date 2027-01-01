"use client";

import { MSG_PAGO_PELO_BOLETO } from "@/lib/financeiro/perda-estorno";
import { confirmar, toast } from "@/components/ui/avisos";
import { Fragment, useState } from "react";
import { useRouter } from "next/navigation";
import { CompletarCliente } from "@/components/clientes/completar-cliente";
import { PREFIXO_FALTAS_PAGADOR } from "@/lib/financeiro/boleto-situacao";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import {
  Mail, MessageCircle, Link2, Send, Ban, Pencil, Check, AlertCircle,
  FileCheck, ScrollText, Receipt, DollarSign, Trash2, Undo2,
} from "lucide-react";
import { ItemMenu, SeparadorMenu } from "@/components/ui/menu-acoes";
import { Modal } from "@/components/ui/modal";
import { OutrasAcoes, RodapeAcoes } from "@/components/ui/rodape-acoes";
import { RodapeTelaCheia } from "@/components/ui/tela-cheia";
import { motivoNaoRegistrarPagamento, numeroFatura } from "@/lib/faturamento/fatura";
import { EVENTO_EMITIR_NOTA, type ChavePasso } from "@/lib/faturamento/fatura-detalhe";
import { chaveHojeBR } from "@/lib/fuso";
import { baixaFutura, msgBaixaFutura } from "@/lib/financeiro/baixa-futura";
import { CampoContaBancaria } from "@/components/financeiro/campo-conta-bancaria";
import { InputData } from "@/components/ui/input-data";
import { EXPLICA_DESFAZER, ROTULO_DESFAZER, type AcaoDesfazer } from "@/lib/faturamento/desfazer-passo";
import { GavetaPedido } from "@/components/pedido-cliente/gaveta-pedido";
import { usePermissoes } from "@/components/providers/permissoes-provider";

interface MedicaoAcoesProps {
  /** Para completar o cadastro quando falta dado do cliente no boleto */
  clienteId?: string;
  medicaoId: string;
  numero: string;
  tokenPublico: string;
  status: string;
  /** Fatura avulsa: textos dizem "fatura" */
  avulsa?: boolean;
  /** D9: por que este rascunho não pode ser excluído (conta ou nota gerada); null = pode */
  motivoNaoExcluir?: string | null;
  /** O banco (Inter) está ligado: a fatura emite o boleto de verdade */
  bancoAtivo?: boolean;
  /** QA-65: a forma que o "Informar recebimento" já traz (a da conta, senão a do orçamento aprovado); null = Boleto com o banco ligado, senão Pix */
  formaSugerida?: string | null;
  /** FX-20: a conta de recebimento que o painel já traz (a das cobranças, senão a padrão da empresa) */
  contaSugerida?: string | null;
  /**
   * Faturar o mês (PR2): o próximo passo da fatura (lib/faturamento/fatura-detalhe). Ajustes (ponto 4): só ele é botão;
   * as outras ações ficam no "Mais ações". null = nada a fazer agora (tudo no menu); undefined = o passo do status.
   */
  proximo?: ChavePasso | null;
  /** CE-07: o passo que se desfaz agora (envio, nota ou boleto registrados à mão) e por que não dá */
  desfazer?: { acao: AcaoDesfazer; motivo: string | null } | null;
  /** Boletos ainda válidos no banco: receber por fora não cancela o boleto, e a tela avisa */
  boletosEmAberto?: number;
  /** Todas as cobranças em aberto já têm boleto no banco (cobrancasComBoleto): não oferece outro */
  comBoleto?: boolean;
  /** Fatura da OS ainda sem nota: o boleto pode sair, com este aviso (lib/faturamento/boleto-sem-nota) e a soma que ele mostra */
  boletoSemNota?: { aviso: string; valor: number } | null;
  /** O banco confirmou o boleto: o estorno não se faz em Contas a receber */
  pagaPeloBoleto?: boolean;
  /** Fatura de contrato liberada sem o número do pedido: dá para informar enquanto a nota não saiu */
  semPedido?: boolean;
  /** Emite NFS-e aqui (módulo fiscal e permissão): o "Emitir nota" abre a emissão no quadro da NFS-e */
  emiteNota?: boolean;
}


/** O resultado da emissão na fatura em uma frase */
export function textoBoletosDaFatura(r: { emitidas: string[]; jaTinham: string[]; emailNaoSaiu: string[]; emEspera?: string[] }): string {
  const partes: string[] = [];
  if (r.emitidas.length) partes.push(r.emitidas.length === 1 ? `Boleto emitido: ${r.emitidas[0]}.` : `Boletos emitidos: ${r.emitidas.join(", ")}.`);
  if (r.jaTinham.length) partes.push(`Já tinham boleto: ${r.jaTinham.join(", ")}.`);
  if (r.emailNaoSaiu.length) partes.push(`O e-mail não saiu (${r.emailNaoSaiu.join("; ")}): mande pela conta a receber.`);
  if (r.emEspera?.length) partes.push(`Ainda não saiu: ${r.emEspera.join("; ")}`);
  return partes.join(" ");
}

type Painel = "PC" | "NF" | "BOLETO" | "PAGAMENTO" | null;

/** Uma ação da fatura: o botão do próximo passo ou um item do "Mais ações" */
interface AcaoFatura {
  id: string;
  /** O passo que esta ação cumpre (o botão principal quando é o próximo passo) */
  passo?: ChavePasso;
  rotulo: string;
  icone: React.ComponentType<{ className?: string }>;
  onClick?: () => void;
  /** Link (o editar; a página do cliente, em outra aba) */
  href?: string;
  novaAba?: boolean;
  /** Indisponível: o motivo vai na dica do item */
  motivo?: string | null;
  perigo?: boolean;
  /** Os atributos data-* de sempre (os testes e o e2e usam) */
  dados: Record<`data-${string}`, string>;
  /** A chave de `carregando` desta ação (o giro no botão ou no "Mais ações") */
  carregando?: string;
}

/** O que o toast diz quando a ação dá certo. */
const FEITO = (acao: string, doc: string): string => ({
  ENVIAR: `${doc} enviada para aprovação.`,
  APROVAR_MANUAL: `Aprovação registrada: a ${doc.toLowerCase()} seguiu no ciclo.`,
  REGISTRAR_PC: "Pedido do cliente informado.",
  REGISTRAR_NF: "Nota fiscal registrada.",
  REGISTRAR_BOLETO: "Boleto registrado.",
  REGISTRAR_PAGAMENTO: `Pagamento registrado: ${doc.toLowerCase()} quitada.`,
  CANCELAR: `${doc} cancelada.`,
  VOLTAR_RASCUNHO: `${doc} de volta a rascunho.`,
  DESFAZER_NF: "Registro da NF desfeito.",
  DESFAZER_BOLETO: "Registro do boleto desfeito.",
}[acao] ?? "Pronto.");

export function MedicaoAcoes({ medicaoId, clienteId, numero, tokenPublico, status, motivoNaoExcluir, bancoAtivo, formaSugerida, contaSugerida, proximo, emiteNota, desfazer, boletosEmAberto = 0, comBoleto = false, boletoSemNota = null, pagaPeloBoleto = false, semPedido = false }: MedicaoAcoesProps) {
  const router = useRouter();
  // Enviar, aprovar, registrar PC/NF/boleto/pagamento e cancelar mexem no faturamento: só para quem
  // tem Financeiro › medições (a mesma permissão que a rota da ação exige). Ver a página do cliente
  // é leitura e continua para quem só consulta.
  const podeMexer = usePermissoes().pode("financeiro", "medicoes");
  // Emitir no banco e informar recebimento: a permissão do Contas a Receber
  const podeReceber = usePermissoes().pode("financeiro", "contasReceber");
  const emiteNoBanco = !!bancoAtivo && podeMexer && podeReceber;
  // Faturar o mês (PR3): na gestão é sempre a fatura; "medição" fica só no boletim que o cliente aprova
  const doc = "Fatura";
  const [carregando, setCarregando] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tipo: "ok" | "erro"; msg: string } | null>(null);
  const [painel, setPainel] = useState<Painel>(null);

  // Campos dos painéis
  const [nfNumero, setNfNumero] = useState("");
  const [nfUrl, setNfUrl] = useState("");
  const [boletoUrl, setBoletoUrl] = useState("");
  const [boletoCodigo, setBoletoCodigo] = useState("");
  const [dataPagamento, setDataPagamento] = useState(chaveHojeBR());
  const [formaPagamento, setFormaPagamento] = useState(formaSugerida && formaSugerida in LABELS_FORMA_PAGAMENTO ? formaSugerida : bancoAtivo ? "BOLETO" : "PIX");

  const [contaBancariaId, setContaBancariaId] = useState(contaSugerida ?? "");

  // O caminho no link (igual no servidor e no navegador, sem erro de hidratação); o endereço completo só ao copiar
  const caminhoPublico = `/medicao/${tokenPublico}`;
  const publicUrl = () => `${window.location.origin}${caminhoPublico}`;

  /** Emite no banco o boleto de cada cobrança em aberto da fatura (e o e-mail ao cliente, como na conta a receber) */
  async function emitirBoleto() {
    const semNota = status === "PC_RECEBIDO" ? boletoSemNota : null;
    if (!(await confirmar({ ...(semNota && { titulo: "Emitir o boleto sem a nota?" }), mensagem: semNota ? `${semNota.aviso} O cliente recebe por e-mail.` : "Emitir no banco ligado o boleto das cobranças em aberto desta fatura? O cliente recebe por e-mail.", confirmarTexto: "Emitir boleto", cancelarTexto: "Voltar" }))) return;
    setCarregando("EMITIR_BOLETO");
    setFeedback(null);
    try {
      const res = await fetch(`/api/medicoes/${medicaoId}/boleto`, {
        method: "POST", ...(semNota && { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ semNota: { valor: semNota.valor } }) }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setFeedback({ tipo: d.teste ? "ok" : "erro", msg: d.erro ?? "Não foi possível emitir o boleto. Tente de novo." }); return; }
      toast(textoBoletosDaFatura(d), d.emailNaoSaiu?.length || d.emEspera?.length ? "info" : "sucesso");
      setPainel(null);
      router.refresh();
    } catch {
      setFeedback({ tipo: "erro", msg: "Sem conexão. Tente de novo." });
    } finally {
      setCarregando(null);
    }
  }

  async function executar(acao: string, extra: Record<string, unknown> = {}, viaAposta?: "mailto" | "whatsapp" | "copiar"): Promise<boolean> {
    setCarregando(viaAposta ?? acao);
    setFeedback(null);
    try {
      const res = await fetch(`/api/medicoes/${medicaoId}/acao`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao, ...extra }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        // A nota autorizada continua valendo na prefeitura: só segue com a confirmação de que foi cancelada lá
        if (acao === "CANCELAR" && err.codigo === "NOTA_AUTORIZADA" && !extra.notaCancelada) {
          setCarregando(null);
          if (await confirmar({
            titulo: "Nota fiscal ainda autorizada",
            mensagem: `${err.erro} O cancelamento da fatura não cancela a nota.`,
            perigo: true, confirmarTexto: "Nota já cancelada na prefeitura", cancelarTexto: "Voltar",
          })) return executar("CANCELAR", { notaCancelada: true });
          return false;
        }
        setFeedback({ tipo: "erro", msg: err.erro ?? "Não foi possível processar a ação. Tente de novo." });
        return false;
      }
      const data = await res.json();

      // Sucesso é toast (padrão da casa); o erro de validação fica na tela, onde a pessoa está olhando
      if (viaAposta === "mailto") {
        if (!data.mailtoUrl) { setFeedback({ tipo: "erro", msg: "Cliente sem e-mail de faturamento. Preencha no cadastro do cliente para enviar a fatura." }); return false; }
        toast(FEITO(acao, doc));
        window.location.href = data.mailtoUrl;
      } else if (viaAposta === "whatsapp") {
        if (!data.whatsappUrl) { setFeedback({ tipo: "erro", msg: "Cliente sem WhatsApp de faturamento. Preencha no cadastro do cliente para enviar a fatura." }); return false; }
        toast(FEITO(acao, doc));
        window.open(data.whatsappUrl, "_blank", "noopener");
      } else if (viaAposta === "copiar") {
        await navigator.clipboard.writeText(publicUrl());
        toast("Link copiado.");
      } else {
        toast(FEITO(acao, doc));
      }
      setPainel(null);
      router.refresh();
      return true;
    } catch {
      setFeedback({ tipo: "erro", msg: "Sem conexão. Tente de novo." });
      return false;
    } finally {
      setCarregando(null);
    }
  }

  // D8: no rascunho, copiar o link só copia (o status não muda); enviar para aprovação é pelos botões de envio
  async function copiarLinkRascunho() {
    setFeedback(null);
    try {
      await navigator.clipboard.writeText(publicUrl());
      toast(`Link copiado. A ${doc.toLowerCase()} segue em rascunho.`);
    } catch {
      setFeedback({ tipo: "erro", msg: "Não foi possível copiar o link. Tente de novo." });
    }
  }

  async function desfazerPasso(acao: AcaoDesfazer) {
    if (await confirmar({ titulo: `${ROTULO_DESFAZER[acao]}?`, mensagem: EXPLICA_DESFAZER[acao], confirmarTexto: acao === "VOLTAR_RASCUNHO" ? "Voltar a rascunho" : "Desfazer registro", cancelarTexto: "Fechar" })) executar(acao);
  }

  async function cancelarFatura() {
    if (await confirmar({
      // O que o servidor faz (desfazerContasDaMedicao): a conta de contrato ou de orçamento volta a ser a
      // previsão; as demais contas geradas (a medição manual) são canceladas
      titulo: `Cancelar ${doc.toLowerCase()} ${numeroFatura(numero)}?`,
      mensagem: "A conta a receber de contrato ou de orçamento volta a previsto; as demais contas geradas são canceladas.",
      perigo: true, confirmarTexto: "Cancelar fatura", cancelarTexto: "Voltar",
    })) executar("CANCELAR");
  }

  // D9: excluir o rascunho (sem conta e sem nota) apaga só ele e os itens; a rota confere a mesma regra
  async function excluirRascunho() {
    if (!(await confirmar({
      titulo: `Excluir o rascunho ${numero}?`,
      mensagem: `A ${doc.toLowerCase()} e os itens dela são apagados. Nada mais muda.`,
      confirmarTexto: "Excluir", cancelarTexto: "Voltar", perigo: true,
    }))) return;
    setCarregando("EXCLUIR");
    setFeedback(null);
    try {
      const res = await fetch(`/api/medicoes/${medicaoId}`, { method: "DELETE" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setFeedback({ tipo: "erro", msg: err.erro ?? "Não foi possível excluir. Tente de novo." });
        return;
      }
      toast("Rascunho excluído.");
      router.push("/financeiro/faturas");
      router.refresh();
    } catch {
      setFeedback({ tipo: "erro", msg: "Sem conexão. Tente de novo." });
    } finally {
      setCarregando(null);
    }
  }

  // D7: o pagamento só entra depois da aprovação do cliente (a mesma regra da rota)
  const motivoPagamento = motivoNaoRegistrarPagamento({ status });

  // As ações da fatura no status atual. Cada uma depende de Financeiro › medições, menos a página do cliente (leitura)
  const acoes: AcaoFatura[] = [];
  if (podeMexer && status === "RASCUNHO") {
    // O canal vai junto: sem o contato, a rota recusa antes de mudar o status (o rascunho fica)
    acoes.push(
      { id: "enviar-email", passo: "ENVIAR", rotulo: "Enviar por e-mail", icone: Mail, dados: { "data-enviar-email": "" }, carregando: "mailto", onClick: () => executar("ENVIAR", { canal: "email" }, "mailto") },
      { id: "enviar-whatsapp", rotulo: "Enviar por WhatsApp", icone: MessageCircle, dados: { "data-enviar-whatsapp": "" }, carregando: "whatsapp", onClick: () => executar("ENVIAR", { canal: "whatsapp" }, "whatsapp") },
      { id: "copiar-link", rotulo: "Copiar link", icone: Link2, dados: { "data-copiar-link-rascunho": "" }, onClick: copiarLinkRascunho },
      { id: "editar", rotulo: "Editar", icone: Pencil, dados: { "data-editar-medicao": "" }, href: `/financeiro/faturas/${medicaoId}/editar` },
      { id: "excluir", rotulo: "Excluir", icone: Trash2, perigo: true, motivo: motivoNaoExcluir, dados: { "data-excluir-medicao": "" }, carregando: "EXCLUIR", onClick: excluirRascunho },
    );
  }
  if (podeMexer && status === "AGUARDANDO_APROVACAO") {
    acoes.push(
      { id: "reenviar", passo: "AGUARDA_CLIENTE", rotulo: "Reenviar / copiar link", icone: Link2, dados: { "data-reenviar-link": "" }, carregando: "copiar", onClick: () => executar("ENVIAR", { canal: "copiar" }, "copiar") },
      { id: "aprovar-manual", rotulo: "Registrar aprovação manual", icone: FileCheck, dados: { "data-aprovar-manual": "" }, carregando: "APROVAR_MANUAL", onClick: () => executar("APROVAR_MANUAL") },
    );
  }
  if (podeMexer && status === "AGUARDANDO_PC") {
    acoes.push({ id: "pedido", passo: "PEDIDO", rotulo: "Informar pedido do cliente", icone: ScrollText, dados: { "data-registrar-pc": "" }, onClick: () => setPainel("PC") });
  }
  if (podeMexer && status === "PC_RECEBIDO" && semPedido) {
    acoes.push({ id: "pedido", rotulo: "Informar pedido do cliente", icone: ScrollText, dados: { "data-registrar-pc": "" }, onClick: () => setPainel("PC") });
  }
  // PR2: com a NFS-e aqui, "Emitir nota" (abre a emissão no quadro da NFS-e) é o passo; registrar a nota feita fora fica no menu
  if (podeMexer && status === "PC_RECEBIDO") {
    if (emiteNota) {
      acoes.push({ id: "emitir-nota", passo: "NOTA", rotulo: "Emitir nota", icone: Send, dados: { "data-proximo-emitir-nota": "" },
        onClick: () => { window.dispatchEvent(new Event(EVENTO_EMITIR_NOTA)); document.getElementById("nfse")?.scrollIntoView({ behavior: "smooth" }); } });
    }
    acoes.push({ id: "registrar-nf", passo: emiteNota ? undefined : "NOTA", rotulo: "Registrar NF emitida", icone: Receipt, dados: { "data-registrar-nf": "" }, onClick: () => setPainel(painel === "NF" ? null : "NF") });
  }
  // O boleto da fatura da OS não espera a nota: fica em Outras ações, e a nota continua sendo o próximo passo
  if (emiteNoBanco && status === "PC_RECEBIDO" && boletoSemNota) {
    acoes.push({ id: "emitir-boleto", rotulo: "Emitir boleto", icone: Receipt, dados: { "data-emitir-boleto-fatura": "sem-nota" }, carregando: "EMITIR_BOLETO", onClick: emitirBoleto });
  }
  // NF_EMITIDA: emitir o boleto no banco (com o banco ligado) ou registrar o gerado fora. Com o boleto já emitido por
  // Contas a receber, nenhum dos dois: o servidor recusa o segundo, e o passo é o recebimento
  if (emiteNoBanco && status === "NF_EMITIDA" && !comBoleto) {
    acoes.push({ id: "emitir-boleto", passo: "BOLETO", rotulo: "Emitir boleto", icone: Receipt, dados: { "data-emitir-boleto-fatura": "" }, carregando: "EMITIR_BOLETO", onClick: emitirBoleto });
  }
  if (podeMexer && status === "NF_EMITIDA" && !comBoleto) {
    acoes.push({ id: "registrar-boleto", passo: emiteNoBanco ? undefined : "BOLETO", rotulo: "Registrar boleto gerado", icone: Receipt, dados: { "data-registrar-boleto": "" }, onClick: () => setPainel(painel === "BOLETO" ? null : "BOLETO") });
  }
  // Informar recebimento: só depois da aprovação do cliente (D7). Aguardando aprovação, fica indisponível com o motivo
  if (podeMexer && podeReceber && status !== "RASCUNHO" && status !== "PAGO" && status !== "CANCELADA") {
    acoes.push({ id: "pagamento", passo: "RECEBIMENTO", rotulo: "Informar recebimento", icone: DollarSign, motivo: motivoPagamento,
      dados: motivoPagamento ? { "data-pagamento-indisponivel": "" } : { "data-registrar-pagamento": "" }, onClick: () => setPainel(painel === "PAGAMENTO" ? null : "PAGAMENTO") });
  }
  // A página do cliente é leitura: fica fora da trava
  // Com a cobrança em aberto, quem mexe vai até ela para enviar (os botões de e-mail e WhatsApp estão nela)
  const envia = podeMexer && ["APROVADA", "AGUARDANDO_PC", "PC_RECEBIDO", "NF_EMITIDA", "BOLETO_GERADO"].includes(status);
  if (status !== "RASCUNHO") acoes[envia ? "unshift" : "push"]({ id: "pagina-cliente", rotulo: envia ? "Enviar ao cliente" : "Ver página do cliente", icone: Send, href: caminhoPublico, novaAba: true, dados: { "data-pagina-cliente": "" } });
  if (podeMexer && desfazer) {
    acoes.push({ id: "desfazer", rotulo: ROTULO_DESFAZER[desfazer.acao], icone: Undo2, motivo: desfazer.motivo, dados: { "data-desfazer-passo": desfazer.acao }, carregando: desfazer.acao, onClick: () => desfazerPasso(desfazer.acao) });
  }
  // A paga e a cancelada dizem por que não mudam (antes as ações sumiam)
  if (podeMexer && (status === "PAGO" || status === "CANCELADA")) {
    acoes.push({ id: "cancelar", rotulo: "Cancelar fatura", icone: Ban, perigo: true, dados: { "data-cancelar-medicao": "" }, onClick: () => {},
      motivo: status === "PAGO" ? (pagaPeloBoleto ? MSG_PAGO_PELO_BOLETO : "Fatura paga. Estorne o recebimento em Contas a receber antes.") : "Fatura já cancelada. Para cobrar de novo, gere outra fatura." });
  }
  // Cancelar. No rascunho que se exclui, só "Excluir"; o cancelar volta quando o rascunho já gerou conta ou nota
  if (podeMexer && status !== "PAGO" && status !== "CANCELADA" && (status !== "RASCUNHO" || !!motivoNaoExcluir)) {
    acoes.push({ id: "cancelar", rotulo: "Cancelar fatura", icone: Ban, perigo: true, dados: { "data-cancelar-medicao": "" }, carregando: "CANCELAR", onClick: cancelarFatura });
  }
  // O próximo passo (lib/faturamento/fatura-detalhe) é o botão; sem ele (undefined), o passo do status
  const principal = acoes.find((a) => a.passo && !a.motivo && (proximo === undefined || a.passo === proximo)) ?? null;
  const outras = acoes.filter((a) => a !== principal);
  // Uma ação só e nenhum passo (quem só consulta; a fatura paga): ela fica à vista, sem o menu
  const unica = !principal && outras.length === 1 ? outras[0] : null;

  return (
    <div className="space-y-3">
      {feedback && (
        <div className={
          feedback.tipo === "ok"
            ? "bg-success-50 border border-success-200 text-success-700 text-sm rounded-lg px-3 py-2 flex items-center gap-2"
            : "bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2 flex items-center gap-2"
        }>
          {feedback.tipo === "ok" ? <Check className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          {feedback.msg}
        </div>
      )}
      {clienteId && feedback?.tipo === "erro" && feedback.msg.includes(PREFIXO_FALTAS_PAGADOR) && <CompletarCliente clienteId={clienteId} aoSalvar={() => setFeedback(null)} />}

      {/* Ajustes do Faturar o mês (ponto 4): o próximo passo é o único botão cheio, por último; o resto fica em Outras ações */}
      <RodapeTelaCheia>
        <RodapeAcoes dados={{ "data-acoes-medicao": "" }}>
          {unica && (unica.href ? (
            <a href={unica.href} target={unica.novaAba ? "_blank" : undefined} rel="noopener" className="btn-secondary" {...unica.dados}>
              <unica.icone className="w-4 h-4" /> {unica.rotulo}
            </a>
          ) : (
            <Button variant="secondary" disabled={!!unica.motivo} title={unica.motivo ?? undefined} onClick={unica.onClick} {...unica.dados}>
              <unica.icone className="w-4 h-4" /> {unica.rotulo}
            </Button>
          ))}
          {!unica && outras.length > 0 && (
            <OutrasAcoes ocupado={!!carregando && carregando !== principal?.carregando} dados={{ "data-mais-acoes": "" }}>
              {(fechar) => outras.map((a, i) => (
                <Fragment key={a.id}>
                  {a.perigo && i > 0 && !outras[i - 1].perigo && <SeparadorMenu />}
                  <ItemMenu id={a.id} icone={a.icone} href={a.href} novaAba={a.novaAba} perigo={a.perigo} desabilitado={!!a.motivo} motivo={a.motivo}
                    dados={a.dados} onClick={a.href ? fechar : () => { fechar(); a.onClick?.(); }}>
                    {a.rotulo}
                  </ItemMenu>
                </Fragment>
              ))}
            </OutrasAcoes>
          )}
          {principal && (
            <Button variant={principal.id === "pagamento" ? "success" : "primary"} onClick={principal.onClick} loading={!!principal.carregando && carregando === principal.carregando}
              data-acao-principal={principal.id} {...principal.dados}>
              <principal.icone className="w-4 h-4" /> {principal.rotulo}
            </Button>
          )}
        </RodapeAcoes>
      </RodapeTelaCheia>

      {/* Por que um botão está indisponível: visível também no celular (o title só aparece no mouse) */}
      {podeMexer && podeReceber && status === "AGUARDANDO_APROVACAO" && motivoPagamento && (
        <p className="text-xs text-ink-muted" data-motivo-pagamento>{motivoPagamento}</p>
      )}
      {podeMexer && status === "RASCUNHO" && motivoNaoExcluir && (
        <p className="text-xs text-ink-muted" data-motivo-nao-excluir>{motivoNaoExcluir}</p>
      )}

      {/* Pedido do cliente (o antigo "PC"): a MESMA gaveta da OS e do orçamento — o pedido fica nas OS/orçamentos da
          fatura, entra na NFS-e e a fatura segue para a nota (lib/pedido-cliente) */}
      {painel === "PC" && <GavetaPedido aberto onFechar={() => setPainel(null)} alvo={{ medicaoId }} />}

      {/* Painel: NF */}
      {painel === "NF" && (
        <Modal aberto onFechar={() => setPainel(null)} titulo="Registrar nota fiscal">
          <div className="space-y-4" data-painel-fatura="NF">
            <FormGrid cols={2}>
              <FormField label="Número da NF" required>
                <Input value={nfNumero} onChange={(e) => setNfNumero(e.target.value)} placeholder="Ex.: 12345" />
              </FormField>
              <FormField label="Link da NF (URL)" hint="Opcional">
                <Input value={nfUrl} onChange={(e) => setNfUrl(e.target.value)} placeholder="https://..." />
              </FormField>
            </FormGrid>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setPainel(null)}>Cancelar</Button>
              <Button onClick={() => executar("REGISTRAR_NF", { nfNumero, nfUrl })} loading={carregando === "REGISTRAR_NF"}>
                <Check className="w-4 h-4" /> Confirmar NF
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Painel: Boleto */}
      {painel === "BOLETO" && (
        <Modal aberto onFechar={() => setPainel(null)} titulo="Registrar boleto">
          <div className="space-y-4" data-painel-fatura="BOLETO">
            <FormGrid cols={2}>
              <FormField label="Link do boleto (URL)" hint="Opcional">
                <Input value={boletoUrl} onChange={(e) => setBoletoUrl(e.target.value)} placeholder="https://..." />
              </FormField>
              <FormField label="Linha digitável / código de barras" hint="Opcional">
                <Input value={boletoCodigo} onChange={(e) => setBoletoCodigo(e.target.value)} placeholder="00000.00000 ..." />
              </FormField>
            </FormGrid>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setPainel(null)}>Cancelar</Button>
              <Button onClick={() => executar("REGISTRAR_BOLETO", { boletoUrl, boletoCodigoBarras: boletoCodigo })} loading={carregando === "REGISTRAR_BOLETO"}>
                <Check className="w-4 h-4" /> Confirmar boleto
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Painel: Pagamento */}
      {painel === "PAGAMENTO" && (
        <Modal aberto onFechar={() => setPainel(null)} titulo="Informar recebimento">
          <div className="space-y-4" data-painel-fatura="PAGAMENTO">
            <FormGrid cols={2}>
              <FormField label="Data do recebimento" required error={baixaFutura(dataPagamento) ? msgBaixaFutura("Data do recebimento") : undefined}>
                <InputData value={dataPagamento} onChange={(v) => setDataPagamento(v)} />
              </FormField>
              <FormField label="Forma de pagamento">
                <Select value={formaPagamento} onChange={(e) => setFormaPagamento(e.target.value)}>
                  {Object.entries(LABELS_FORMA_PAGAMENTO).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </Select>
              </FormField>
              <CampoContaBancaria lado="receber" valor={contaBancariaId} onChange={setContaBancariaId} />
            </FormGrid>
            {boletosEmAberto > 0 && (
              <p className="text-sm text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2" data-aviso-boleto-aberto>
                {boletosEmAberto === 1 ? "O boleto emitido continua válido no banco." : `Os ${boletosEmAberto} boletos emitidos continuam válidos no banco.`} Recebido por outro meio, cancele o boleto na conta a receber.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setPainel(null)}>Cancelar</Button>
              <Button variant="success" onClick={() => executar("REGISTRAR_PAGAMENTO", { dataPagamento, formaPagamento, contaBancariaId: contaBancariaId || null })} loading={carregando === "REGISTRAR_PAGAMENTO"}
                disabled={baixaFutura(dataPagamento)} data-confirmar-pagamento-fatura>
                <Check className="w-4 h-4" /> Confirmar recebimento
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
