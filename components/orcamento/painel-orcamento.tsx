"use client";

import { useFaixaDeAbas } from "@/components/ui/aba-ativa-visivel";
import { ItemExcluirRegistro } from "@/components/exclusao/excluir-registro";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ban, CalendarPlus, CheckCircle2, Copy, ExternalLink, FileStack, Info, PenLine, Pencil, Printer, RotateCcw, Send, Share2, X, XCircle } from "lucide-react";
import { escFechaPainelOs } from "@/lib/os/painel";
import { CAMADA } from "@/lib/ui/camadas";
import { cn } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { ItemMenu, MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import { confirmar, toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { JanelaClienteAprovou } from "@/components/orcamento/aprovacao-equipe";
import { JanelaAssinarAgora } from "@/components/orcamento/assinar-agora";
import { JanelaClienteRecusou } from "@/components/orcamento/registrar-recusa";
import { JanelaNomeDoModelo } from "@/components/orcamento/modelos-de-orcamento";
import { CancelarOrcamento } from "@/components/orcamento/cancelar-orcamento";
import { ReabrirVencido } from "@/components/orcamento/reabrir-vencido";
import { editaReabrindo, mostraReabrir, pedeValidadeAoReabrir } from "@/lib/orcamentos/reabrir";
import {
  AVISO_VENCIDO, ROTA_LISTA_ORCAMENTOS, ROTULO_ABA, comoReabrir, fecharPainelOrcamento, motivoSemCompartilhar, respostaPorFora,
  type AbaOrcamento, type ModoPainelOrcamento,
} from "@/lib/orcamentos/painel";
import type { EtapaCiclo } from "@/lib/orcamentos/ciclo";
import { ItensMenuDesconto, RodapeDesconto, useDecidirDesconto, type DescontoNaTela } from "@/components/orcamento/decidir-desconto";
import { travaDaLinha } from "@/lib/orcamentos/acoes-da-lista";

const ModoCtx = createContext<ModoPainelOrcamento>("direto");

/** A rota interceptada embrulha a página do orçamento com este: o painel sabe que a lista está por baixo */
export function OrcamentoSobreLista({ children }: { children: ReactNode }) {
  return <ModoCtx.Provider value="sobre-lista">{children}</ModoCtx.Provider>;
}

/** O "Novo orçamento" navegado da lista cai na rota interceptada: aparece no lugar da lista, sem painel */
export function PaginaNoLugarDaLista({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    const anterior = document.querySelector<HTMLElement>("[data-lista-orcamentos-sob-painel]");
    if (anterior) anterior.style.display = "none";
    return () => { if (anterior) anterior.style.display = ""; };
  }, []);
  return <div data-pagina-fixa-orcamentos>{children}</div>;
}

/** 36 px no computador; no celular, o alvo de toque de 44 px */
const BOTAO = "inline-flex items-center justify-center gap-1.5 h-9 max-md:h-11 max-md:min-w-11 px-3 rounded-lg text-sm font-semibold border bg-white border-surface-border text-ink hover:bg-surface-alt disabled:opacity-60";

export interface DadosTopo {
  id: string;
  codigo: string;
  nome: string;
  atualizadoEm: string;
  etapa: EtapaCiclo;
  /** Proposta de contrato não vira modelo de orçamento */
  proposta?: boolean;
  tokenPublico: string;
  /** Rascunho com Orçamentos › Editar, ou venda aprovada também com Aprovar */
  podeEditar: boolean;
  /** Quem costuma responder pelo cliente (o principal primeiro) */
  contatos?: { nome: string; principal: boolean }[];
  /** O valor que o cliente aprova, já escrito em reais ("Assinar agora") */
  total?: string;
  /** Aprovado com a OS sem visita marcada, para quem agenda: a OS */
  agendarOs?: { id: string } | null;
  /** Venda com data (aprovada, ainda se envia ao cliente) */
  venda?: boolean;
  /** O desconto que passou do limite do perfil (aguardando, aprovado ou recusado) */
  desconto?: DescontoNaTela | null;
}

/**
 * O orçamento por cima da lista (Field, op05/op06): o topo (lápis, nome, "Atualizado em", Reabrir, Mais opções,
 * Compartilhar e X), as abas com o número de itens e, no vencido, o aviso preso no rodapé.
 * Varredura 16/12, CO-07: um Editar só (o lápis), um PDF só (Mais opções) e o Compartilhar só compartilha.
 */
export function PainelOrcamento({ topo, abas, aba, compartilhar, ia, paineis }: {
  topo: DadosTopo;
  /** FRIVO IA, Fase 3: o botão "Elaborar com a IA" (com o painel ao lado), quando o módulo está ligado */
  ia?: ReactNode;
  abas: { id: AbaOrcamento; total?: number }[];
  /** A aba pedida no endereço (?aba=) */
  aba: AbaOrcamento;
  /** O conteúdo da janela Compartilhar (envio por e-mail, WhatsApp e link) */
  compartilhar: ReactNode;
  /** O conteúdo de cada aba, já pronto no servidor: trocar de aba não volta ao servidor */
  paineis: Record<AbaOrcamento, ReactNode>;
}) {
  const modo = useContext(ModoCtx);
  // Varredura 16/12: a aba trocava pelo router (Link ?aba=), e o clique se perdia muitas vezes no painel sobre a
  // lista (a navegação da rota interceptada não se completava); por link, abria um 2º painel por cima. Agora a troca
  // é na tela, como em Clientes e na OS, e o endereço acompanha (?aba=) para recarregar e compartilhar.
  const [abaAtiva, setAbaAtiva] = useState<AbaOrcamento>(aba);
  const faixaDeAbas = useFaixaDeAbas<HTMLElement>(abaAtiva);
  useEffect(() => { setAbaAtiva(aba); }, [aba]);
  const trocarAba = (id: AbaOrcamento) => {
    setAbaAtiva(id);
    try { window.history.replaceState(null, "", `?aba=${id}`); } catch { /* sem history */ }
  };
  const router = useRouter();
  const painelRef = useRef<HTMLDivElement>(null);
  const [janela, setJanela] = useState(false);
  const fechar = useCallback(() => {
    const listaPorBaixo = !!document.querySelector("[data-lista-orcamentos-sob-painel] [data-topo-orcamentos]");
    if (fecharPainelOrcamento(modo, listaPorBaixo) === "voltar") router.back();
    else router.push(ROTA_LISTA_ORCAMENTOS);
  }, [modo, router]);

  // A lista por baixo não rola nem recebe foco enquanto o painel está aberto
  useLayoutEffect(() => {
    const rolagem = document.getElementById("conteudo-scroll");
    const fundo = modo === "sobre-lista" ? document.querySelector<HTMLElement>("[data-lista-orcamentos-sob-painel]") : null;
    const antes = rolagem?.style.overflowY ?? "";
    if (rolagem) rolagem.style.overflowY = "hidden";
    fundo?.setAttribute("inert", "");
    const p = painelRef.current;
    if (p && !p.contains(document.activeElement)) p.focus({ preventScroll: true });
    return () => {
      if (rolagem) rolagem.style.overflowY = antes;
      fundo?.removeAttribute("inert");
    };
  }, [modo]);

  // Esc fecha o orçamento, como o X — salvo com outra camada por cima, com o foco num campo ou já tratado
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const alvo = e.target as HTMLElement | null;
      const painel = painelRef.current;
      const outrasCamadas = [...document.querySelectorAll<HTMLElement>("[role=dialog], [role=alertdialog], [role=menu], [role=listbox]")]
        .filter((el) => el !== painel && el.getClientRects().length > 0).length;
      if (escFechaPainelOs({ jaTratado: e.defaultPrevented, digitando: !!alvo?.closest?.("input, textarea, select, [contenteditable=true]"), outrasCamadas })) {
        e.preventDefault();
        fechar();
      }
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [fechar]);

  const vencido = topo.etapa === "EXPIRADO";
  return (
    <div className={cn("fixed inset-0", CAMADA.painelPagina)} data-painel-orcamento={modo}>
      <div className="absolute inset-0 bg-ink/40" aria-hidden onClick={fechar} data-fundo-painel-orcamento />
      <div ref={painelRef} role="dialog" aria-modal="true" aria-label={`${topo.venda ? "Venda" : "Orçamento"} ${topo.codigo}`} tabIndex={-1}
        className="absolute inset-y-0 right-0 w-full lg:w-[calc(100%-15rem)] flex flex-col bg-surface-page shadow-elevated outline-none">
        <TopoOrcamento topo={topo} fechar={fechar} abrirCompartilhar={() => setJanela(true)} ia={ia} />
        <nav ref={faixaDeAbas} className="flex items-end gap-6 px-6 border-b border-surface-border bg-white overflow-x-auto" aria-label={topo.venda ? "Abas da venda" : "Abas do orçamento"} data-abas-orcamento>
          {abas.map((a) => (
            <a key={a.id} href={`?aba=${a.id}`} aria-current={a.id === abaAtiva ? "page" : undefined} data-aba={a.id}
              onClick={(e) => {
                // Ctrl/Cmd/Shift/botão do meio: abre em outra aba do navegador, como um link
                if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                trocarAba(a.id);
              }}
              className={cn("py-3 -mb-px border-b-2 text-sm font-medium inline-flex items-center gap-1.5 shrink-0",
                a.id === abaAtiva ? "border-primary-500 text-primary-700" : "border-transparent text-ink-muted hover:text-ink")}>
              {ROTULO_ABA[a.id]}
              {a.total !== undefined && (
                <span className={cn("min-w-5 h-5 px-1.5 rounded-full text-xs font-semibold inline-flex items-center justify-center",
                  a.id === abaAtiva ? "bg-primary-500 text-white" : "bg-surface-alt text-ink-muted")}>{a.total}</span>
              )}
            </a>
          ))}
        </nav>
        <div className="flex-1 overflow-y-auto overscroll-contain p-6 pb-[calc(1.5rem+var(--area-segura-baixo))]" data-conteudo-orcamento>{paineis[abaAtiva] ?? paineis.geral}</div>
        <RodapeProximoPasso topo={topo} abrirCompartilhar={() => setJanela(true)} />
        <RodapeDesconto id={topo.id} codigo={topo.codigo} desconto={topo.desconto ?? null} />
        {vencido && (
          <div className="shrink-0 border-t border-surface-border bg-white px-6 py-3 flex items-center justify-center gap-2 text-sm text-ink-muted" data-aviso-vencido>
            <Info className="w-4 h-4" aria-hidden /> {AVISO_VENCIDO}
          </div>
        )}
      </div>
      <Modal aberto={janela} onFechar={() => setJanela(false)} titulo={topo.venda ? "Compartilhar venda" : "Compartilhar orçamento"} tamanho="lg">
        <div data-janela-compartilhar>{compartilhar}</div>
      </Modal>
    </div>
  );
}

const hrefAgendar = (osId: string) => `/ordens/${osId}?agendar=1`;
const RODAPE = "sm:hidden shrink-0 border-t border-surface-border bg-white px-4 py-3 pb-[calc(0.75rem+var(--area-segura-baixo))]";
const BOTAO_RODAPE = "flex w-full items-center justify-center gap-2 min-h-11 rounded-lg bg-acento text-white text-sm font-semibold";

/** No celular, o próximo passo fica à vista: enviar o rascunho, registrar a aprovação do enviado, agendar a OS do aprovado */
function RodapeProximoPasso({ topo, abrirCompartilhar }: { topo: DadosTopo; abrirCompartilhar: () => void }) {
  const { pode } = usePermissoes();
  if (topo.etapa === "RASCUNHO" && !motivoSemCompartilhar(topo.etapa, pode("orcamentos", "editar"), topo.venda, travaDaLinha(topo))) {
    return (
      <div className={RODAPE} data-rodape-enviar>
        <button type="button" onClick={abrirCompartilhar} data-enviar-celular className={BOTAO_RODAPE}><Send className="w-4 h-4" aria-hidden /> Enviar ao cliente</button>
      </div>
    );
  }
  if (topo.agendarOs) {
    return (
      <div className={RODAPE} data-rodape-agendar>
        <Link href={hrefAgendar(topo.agendarOs.id)} data-agendar-celular className={BOTAO_RODAPE}><CalendarPlus className="w-4 h-4" aria-hidden /> Agendar visita</Link>
      </div>
    );
  }
  return <RodapeClienteAprovou topo={topo} />;
}

function RodapeClienteAprovou({ topo }: { topo: DadosTopo }) {
  const { pode } = usePermissoes();
  const [aberto, setAberto] = useState(false);
  const aguardando = topo.etapa === "ENVIADO" || topo.etapa === "VISUALIZADO";
  if (!aguardando || !respostaPorFora(topo.etapa, { aprova: pode("orcamentos", "aprovar"), edita: false }).aprovou) return null;
  return (
    <div className={RODAPE} data-rodape-aprovou>
      <button type="button" onClick={() => setAberto(true)} data-cliente-aprovou-celular
        className={BOTAO_RODAPE}>
        <CheckCircle2 className="w-4 h-4" aria-hidden /> Cliente aprovou
      </button>
      <JanelaClienteAprovou orcamentoId={topo.id} aberto={aberto} onFechar={() => setAberto(false)} contatos={topo.contatos ?? []} />
    </div>
  );
}

function TopoOrcamento({ topo, fechar, abrirCompartilhar, ia }: { topo: DadosTopo; fechar: () => void; abrirCompartilhar: () => void; ia?: ReactNode }) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const [ocupado, setOcupado] = useState(false);
  const reabrir = comoReabrir(topo.etapa);
  // A venda aberta fala de venda; o registro é o mesmo
  const venda = !!topo.venda;
  const podeReabrir = pode("orcamentos", "editar") && reabrir.tipo !== "nao";
  const motivoReabrir = reabrir.tipo === "nao" ? reabrir.motivo : !pode("orcamentos", "editar") ? "Sem permissão para editar orçamentos. Fale com o administrador." : null;
  const motivoEditar = topo.podeEditar ? null : topo.etapa === "RASCUNHO" || editaReabrindo(topo.etapa) ? "Sem permissão para editar orçamentos. Fale com o administrador." : "Só o rascunho se edita: use Reabrir.";
  const cancelavel = !["CANCELADO", "CONVERTIDO"].includes(topo.etapa) && pode("orcamentos", "excluir");
  const trava = travaDaLinha(topo);
  const decidir = useDecidirDesconto(topo);
  const semCompartilhar = motivoSemCompartilhar(topo.etapa, pode("orcamentos", "editar"), topo.venda, trava);
  const enviar = topo.etapa === "RASCUNHO" && !semCompartilhar;
  // Aprovado não reabre: o caminho é virar venda (que se edita) ou clonar
  const motivoLapis = topo.etapa === "APROVADO" && motivoEditar
    ? (venda ? "Sem permissão para editar a venda aprovada. Fale com o administrador." : "Orçamento aprovado: use Criar venda ou Clonar.") : motivoEditar;
  const resposta = respostaPorFora(topo.etapa, { aprova: pode("orcamentos", "aprovar"), edita: pode("orcamentos", "editar"), travaDesconto: trava });
  const [aprovando, setAprovando] = useState(false);
  // O cliente assina no aparelho do vendedor: o mesmo aceite do link, para quem envia o orçamento
  const [assinando, setAssinando] = useState(false);
  const assina = !semCompartilhar && !venda && ["RASCUNHO", "ENVIADO", "VISUALIZADO"].includes(topo.etapa);

  async function chamar(url: string, init: RequestInit, ok: string) {
    setOcupado(true);
    try {
      const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível concluir. Tente de novo.", "erro"); return; }
      toast(ok);
      router.refresh();
    } catch {
      toast("Sem conexão. Tente de novo.", "erro");
    } finally {
      setOcupado(false);
    }
  }

  // Vencido: reabre já com a validade nova (janela própria, em vez da confirmação)
  const [reabrindoVencido, setReabrindoVencido] = useState(false);
  async function aoReabrir() {
    if (reabrir.tipo === "nao") return;
    if (pedeValidadeAoReabrir(topo.etapa)) { setReabrindoVencido(true); return; }
    const sim = await confirmar({
      titulo: venda ? "Reabrir a venda?" : "Reabrir o orçamento?",
      mensagem: reabrir.tipo === "reativar"
        ? "Volta para Rascunho e reaparece na lista, com tudo editável."
        : "Volta para Rascunho, com tudo editável. O link só aceita resposta depois do novo envio.",
      confirmarTexto: "Reabrir",
    });
    if (!sim) return;
    if (reabrir.tipo === "reativar") await chamar(`/api/orcamentos/${topo.id}`, { method: "PATCH", body: JSON.stringify({ ativo: true }) }, venda ? "Venda reaberta." : "Orçamento reaberto.");
    else await chamar(`/api/orcamentos/${topo.id}`, { method: "PUT", body: JSON.stringify({ status: "RASCUNHO" }) }, venda ? "Venda reaberta." : "Orçamento reaberto.");
  }

  const [recusando, setRecusando] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [salvandoModelo, setSalvandoModelo] = useState(false);

  const pdf = `/orcamento/${topo.tokenPublico}/imprimir`;
  return (
    // App instalado no iPhone: o topo branco desce abaixo do relógio (no computador a área vale 0)
    <header className="shrink-0 flex max-sm:flex-wrap items-center gap-3 max-sm:gap-y-2 px-4 sm:px-6 py-3 pt-[calc(0.75rem+var(--area-segura-topo))] bg-white border-b border-surface-border" data-topo-orcamento>
      {topo.podeEditar ? (
        <Link href={`/orcamentos/${topo.id}/editar`} className="shrink-0 w-9 h-9 max-md:w-11 max-md:h-11 rounded-full bg-primary-50 text-primary-600 inline-flex items-center justify-center hover:bg-primary-100"
          aria-label={venda ? "Editar a venda" : "Editar o orçamento"} title={venda ? "Editar a venda" : "Editar o orçamento"} data-lapis-orcamento>
          <Pencil className="w-4 h-4" aria-hidden />
        </Link>
      ) : (
        <span className="shrink-0 w-9 h-9 max-md:w-11 max-md:h-11 rounded-full bg-surface-alt text-ink-muted inline-flex items-center justify-center" title={motivoLapis ?? undefined} aria-label={motivoLapis ?? "Editar"} data-lapis-orcamento="travado">
          <Pencil className="w-4 h-4" aria-hidden />
        </span>
      )}
      {/* No celular, o nome tem a linha dele, embaixo dos botões: até duas linhas, sem cortar na primeira palavra */}
      <div className="min-w-0 flex items-baseline gap-3 max-sm:order-last max-sm:basis-full">
        <h2 className="text-xl max-sm:text-lg max-sm:leading-snug font-semibold text-ink max-sm:line-clamp-2 sm:truncate" title={topo.nome} data-titulo-orcamento>{topo.nome}</h2>
        <span className="hidden sm:inline text-xs italic text-ink-muted shrink-0">Atualizado em {topo.atualizadoEm}</span>
      </div>
      <div className="ml-auto flex items-center gap-2 shrink-0">
        {ia}
        {mostraReabrir(topo.etapa) && (
          <button type="button" onClick={aoReabrir} disabled={!podeReabrir || ocupado} title={motivoReabrir ?? "Voltar para rascunho para editar e enviar de novo"}
            aria-label="Reabrir" className={cn(BOTAO, podeReabrir && "text-primary-700 border-primary-200 hover:bg-primary-50")} data-reabrir>
            <RotateCcw className="w-4 h-4" aria-hidden /> <span className="hidden sm:inline">Reabrir</span>
          </button>
        )}
        {salvandoModelo && <JanelaNomeDoModelo orcamentoId={topo.id} sugestao={topo.nome} onFechar={() => setSalvandoModelo(false)} />}
        <CancelarOrcamento id={topo.id} codigo={topo.codigo} venda={venda} aprovado={topo.etapa === "APROVADO"} aberto={cancelando} onFechar={() => setCancelando(false)} onCancelado={() => router.refresh()} />
        <ReabrirVencido orcamentoId={topo.id} aberto={reabrindoVencido} onFechar={() => setReabrindoVencido(false)} onReaberto={() => router.refresh()} />
        {/* Rascunho ou enviado: aprovar é o próximo passo (a OS e a cobrança nascem daí); no celular fica nas abas vazias e em Mais opções */}
        {resposta.aprovou && (
          <button type="button" onClick={() => setAprovando(true)} disabled={ocupado} data-registrar-aprovacao="topo"
            className={cn(BOTAO, "hidden lg:inline-flex text-primary-700 border-primary-200 hover:bg-primary-50")}>
            <CheckCircle2 className="w-4 h-4" aria-hidden /> Cliente aprovou
          </button>
        )}
        <MenuAcoes rotulo="Mais opções" ocupado={ocupado} classeGatilho={BOTAO} dadosGatilho={{ "data-mais-acoes": "" }}
          gatilho={<><span aria-hidden>···</span> <span className="hidden sm:inline">Mais opções</span></>}>
          {(f) => (
            <>
              <ItensMenuDesconto desconto={topo.desconto ?? null} decidir={decidir} fechar={f} />
              <ItemMenu id="pdf" icone={Printer} href={pdf} novaAba onClick={f} desabilitado={!!trava} motivo={trava}>Gerar PDF ou imprimir</ItemMenu>
              <ItemMenu id="link-cliente" icone={ExternalLink} href={`/orcamento/${topo.tokenPublico}`} novaAba onClick={f} desabilitado={!!trava} motivo={trava}>Abrir o link do cliente</ItemMenu>
              {/* Frente F, item 1: um orçamento novo com o conteúdo deste, para o mesmo cliente ou para outro cliente ou local */}
              <ItemMenu id="clonar" icone={Copy} href={`/orcamentos/novo?copiarDe=${encodeURIComponent(topo.id)}`} onClick={f}
                desabilitado={!pode("orcamentos", "criar")} motivo={pode("orcamentos", "criar") ? null : "Sem permissão para criar orçamentos. Fale com o administrador."}
                dados={{ "data-clonar-orcamento": "" }}>{venda ? "Clonar venda" : "Clonar orçamento"}</ItemMenu>
              {!topo.proposta && (
                <ItemMenu id="salvar-modelo" icone={FileStack} onClick={() => { f(); setSalvandoModelo(true); }}
                  desabilitado={!pode("orcamentos", "criar")} motivo={pode("orcamentos", "criar") ? null : "Sem permissão para criar orçamentos. Fale com o administrador."}
                  dados={{ "data-salvar-como-modelo": "" }}>Salvar como modelo</ItemMenu>
              )}
              {(assina || resposta.aprovou || resposta.recusou) && <SeparadorMenu />}
              {assina && (
                <ItemMenu id="assinar-agora" icone={PenLine} dados={{ "data-assinar-agora": "" }} onClick={() => { f(); setAssinando(true); }}>Assinar agora</ItemMenu>
              )}
              {resposta.aprovou && (
                <ItemMenu id="cliente-aprovou" icone={CheckCircle2} dados={{ "data-marcar-aprovado": "" }} onClick={() => { f(); setAprovando(true); }}>Cliente aprovou</ItemMenu>
              )}
              {resposta.recusou && (
                <ItemMenu id="cliente-recusou" icone={XCircle} dados={{ "data-marcar-recusado": "" }} onClick={() => { f(); setRecusando(true); }}>Cliente recusou</ItemMenu>
              )}
              <SeparadorMenu />
              <ItemMenu id="cancelar" icone={Ban} perigo desabilitado={!cancelavel}
                motivo={cancelavel ? null : topo.etapa === "CANCELADO" ? "Já está cancelado." : topo.etapa === "CONVERTIDO" ? "Convertido em contrato." : "Sem permissão para cancelar. Fale com o administrador."}
                onClick={() => { f(); setCancelando(true); }}>{venda ? "Cancelar venda" : "Cancelar orçamento"}</ItemMenu>
              <ItemExcluirRegistro fechar={f} tipo="orcamento" id={topo.id} nome={topo.codigo} voltarPara="/orcamentos" />
            </>
          )}
        </MenuAcoes>
        {/* O rascunho pronto tem um próximo passo só: enviar. No celular, o botão com nome fica no rodapé */}
        <button type="button" onClick={abrirCompartilhar} disabled={!!semCompartilhar} title={semCompartilhar ?? undefined} aria-label={enviar ? "Enviar ao cliente" : "Compartilhar"}
          className={cn(BOTAO, enviar && "sm:border-acento sm:bg-acento sm:text-white sm:hover:bg-primary-700")} data-compartilhar>
          {enviar ? <Send className="w-4 h-4" aria-hidden /> : <Share2 className="w-4 h-4" aria-hidden />} <span className="hidden sm:inline">{enviar ? "Enviar ao cliente" : "Compartilhar"}</span>
        </button>
        {topo.agendarOs && (
          <Link href={hrefAgendar(topo.agendarOs.id)} className="btn-primary max-sm:hidden" data-agendar-visita><CalendarPlus className="w-4 h-4" aria-hidden /> Agendar visita</Link>
        )}
        <button type="button" onClick={fechar} className="w-9 h-9 max-md:w-11 max-md:h-11 inline-flex items-center justify-center rounded-lg border border-surface-border bg-white hover:bg-surface-alt"
          aria-label={venda ? "Fechar a venda" : "Fechar o orçamento"} title="Fechar (Esc)" data-fechar-orcamento>
          <X className="w-4 h-4" aria-hidden />
        </button>
      </div>
      {resposta.aprovou && <JanelaClienteAprovou orcamentoId={topo.id} aberto={aprovando} onFechar={() => setAprovando(false)} contatos={topo.contatos ?? []} />}
      {assina && <JanelaAssinarAgora aberto={assinando} onFechar={() => setAssinando(false)}
        orcamento={{ id: topo.id, codigo: topo.codigo, tokenPublico: topo.tokenPublico, rascunho: topo.etapa === "RASCUNHO", nome: topo.nome, total: topo.total, quemAssina: topo.contatos?.find((c) => c.principal)?.nome }} />}
      {resposta.recusou && <JanelaClienteRecusou orcamentoId={topo.id} aberto={recusando} onFechar={() => setRecusando(false)} />}
      {decidir.janela}
    </header>
  );
}
