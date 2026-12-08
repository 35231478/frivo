"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Tabs } from "@/components/ui/tabs";
import { OsOrcamento } from "@/components/os/os-orcamento";
import { OsFinanceiro } from "@/components/os/os-financeiro";
import { DespesasCampoOs } from "@/components/os/despesas-campo-os";
import { OsOrcamentosVinculados } from "@/components/os/os-orcamentos-vinculados";
import { OsRelatorios } from "@/components/os/os-relatorios";
import { ComprasSecao } from "@/components/compras/compras-secao";
import { OsSeparacao, materiaisDaOs } from "@/components/os/os-separacao";
import { MateriaisCampo } from "@/components/os/materiais-campo";
import { ConferenciaMateriaisOs } from "@/components/os/conferencia-materiais-os";
import { ComentariosOs, ConversaEntreEquipes } from "@/components/os/comentarios-os";
import { produtosForaDaSeparacao, resumoSeparacao } from "@/lib/estoque/separacao";
import { useModulos } from "@/components/providers/modulos-provider";
import { OsFotosAnexos } from "@/components/os/os-fotos-anexos";
import { OsAdicionais } from "@/components/os/os-adicionais";
import { AceiteNaOs, useAceiteOs } from "@/components/os/os-aceite";
import { OsPendenciaOrcamento } from "@/components/os/os-pendencia-orcamento";
import { CabecalhoFicha } from "@/components/os/ficha/cabecalho-ficha";
import type { DestinoAcao } from "@/lib/os/ficha/proxima-acao";
import { ResumoOs } from "@/components/os/central/resumo-os";
import { AtendimentoOs, visitaComAtendimento } from "@/components/os/ficha/atendimento";
import { NomeNaTrilha } from "@/components/layout/nome-na-trilha";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { centralDaOs } from "@/lib/os/central";
import { situacaoDaOs } from "@/lib/edicao-contexto";
import { ABAS_OS, abaValida, destinoDaAba, type AbaOs } from "@/lib/os/abas";
import { AlertTriangle } from "lucide-react";

// As abas e o destino dos links antigos moram em lib/os/abas (regra pura); ficam exportados daqui por compatibilidade
export { ABAS_OS, abaValida };
export type { AbaOs };

/** Quanto tempo o painel fica destacado depois de a tela rolar até ele */
const DESTAQUE_MS = 1600;

export function OsDetalhe({ os: initialOs, abaInicial, verCusto = false }: {
  os: any; abaInicial?: string;
  /** Custo na OS: a pessoa pode ver custo de compra (decidido no servidor; sem ela o custo nem vem nos itens) */
  verCusto?: boolean;
}) {
  const router = useRouter();
  const [os, setOs] = useState(initialOs);
  // router.refresh() traz a OS de novo do servidor (status automático, histórico): a central acompanha
  useEffect(() => { setOs(initialOs); }, [initialOs]);
  const [aba, setAba] = useState<AbaOs>(abaValida(abaInicial));
  const [gerandoMedicao, setGerandoMedicao] = useState(false);
  const [abrirNfse, setAbrirNfse] = useState(false);
  const [erroAcao, setErroAcao] = useState("");
  // Corrigir ou estornar um material do campo muda os destaques da conferência: o aviso relê
  const [versaoMateriais, setVersaoMateriais] = useState(0);
  const { pode } = usePermissoes();
  // os.prazos = etapas com prazo, por modelo (só id/status: o Resumo conta as atrasadas)
  // E4.1/E4.2: a separação e o consumo de material (estado por material do snapshot) — o badge da aba conta o que falta
  const materiaisOs = useMemo(() => materiaisDaOs(os.itensOrcamento ?? []), [os.itensOrcamento]);
  const separacao = useMemo(() => resumoSeparacao(materiaisOs, os.status === "CANCELADA"), [materiaisOs, os.status]);
  // QA-38: produto do catálogo como item (fora de serviço) não entra na separação; a aba Materiais diz isso
  const produtosFora = useMemo(() => produtosForaDaSeparacao(os.itensOrcamento ?? []), [os.itensOrcamento]);
  // Loja de Módulos: a OS é do núcleo e continua inteira; o que é do Estoque (separar, reservar,
  // devolver) some quando a empresa não usa o módulo. O material consumido FICA: é custo da OS.
  const modulos = useModulos();
  const temEstoque = modulos.tem("estoque");
  // Loja de Módulos: com o Financeiro desligado a OS não fatura nem gera medição (o histórico fica na aba)
  const temFinanceiro = modulos.tem("financeiro");
  // O aceite do cliente: um só estado para o botão do topo, o Mais e a prova no fim do atendimento
  const pedidoAceite = useAceiteOs({ osId: os.id, statusOs: os.status,
    aoMudar: (aceite) => setOs((prev: any) => (JSON.stringify(prev.aceite ?? null) === JSON.stringify(aceite) ? prev : { ...prev, aceite })) });
  const central = useMemo(() => centralDaOs({ ...os, prazosSla: os.prazos ?? [], materiais: materiaisOs, exigirPrestacaoMaterial: !!os.exigirPrestacaoMaterial, semFinanceiro: !temFinanceiro }), [os, materiaisOs, temFinanceiro]);

  // O painel de Atividades: a tela rola até ele e o destaca quando algo aponta para lá
  const painelRef = useRef<HTMLElement>(null);
  const [painelDestacado, setPainelDestacado] = useState(false);
  const destaqueTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function irAoPainel() {
    painelRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    painelRef.current?.focus?.({ preventScroll: true });
    setPainelDestacado(true);
    if (destaqueTimer.current) clearTimeout(destaqueTimer.current);
    destaqueTimer.current = setTimeout(() => setPainelDestacado(false), DESTAQUE_MS);
  }
  useEffect(() => () => { if (destaqueTimer.current) clearTimeout(destaqueTimer.current); }, []);
  // Link antigo (?aba=atividades, ?aba=formularios): abre o Resumo e já rola até o painel
  useEffect(() => { if (destinoDaAba(abaInicial, true).painel) irAoPainel(); }, [abaInicial]);

  function irPara(id: string) {
    const destino = destinoDaAba(id);
    if (destino.painel) { irAoPainel(); return; }
    const nova = destino.aba ?? "resumo";
    setAba(nova);
    // A aba fica no link (dá para mandar "?aba=financeiro" para alguém) sem recarregar a página
    try { window.history.replaceState(null, "", nova === "resumo" ? window.location.pathname : `?aba=${nova}`); } catch { /* sem history */ }
  }

  async function gerarMedicao() {
    setGerandoMedicao(true); setErroAcao("");
    try {
      const res = await fetch(`/api/ordens/${os.id}/gerar-medicao`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (res.ok) router.push(`/financeiro/medicoes/${data.id}`);
      else setErroAcao(data.erro ?? "Não foi possível gerar a medição.");
    } catch { setErroAcao("Erro de conexão."); } finally { setGerandoMedicao(false); }
  }

  const tabs = [
    { id: "resumo", label: "Resumo", badge: central.falta.length },
    { id: "comercial", label: "Comercial", badge: (os.orcamentos?.length ?? 0) + os.itensOrcamento.length },
    { id: "materiais", label: "Materiais & Compras", badge: (temEstoque ? separacao.aSeparar + separacao.aDevolver : 0) + separacao.consumoPendente },
    { id: "financeiro", label: "Financeiro", badge: os.medicoes.length },
    { id: "relatorios", label: "Relatórios & Anexos", badge: (os.galeria?.fotos.length ?? 0) + (os.galeria?.documentos.length ?? 0) },
  ];

  // A próxima ação do topo leva ao lugar onde se resolve: o painel, uma aba ou um bloco desta tela
  function irAoDestino(d: DestinoAcao) {
    if (d.tipo === "painel") { irAoPainel(); return; }
    if (d.tipo === "aba") { irPara(d.aba); return; }
    if (d.tipo === "bloco") {
      const alvo = document.querySelector(d.bloco === "adicionais" ? "[data-os-adicionais]" : "[data-aceite-os]");
      (alvo as HTMLElement | null)?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    }
  }
  // "Conversa e histórico": a conversa com o técnico, no Resumo (a gaveta própria vem na parte 4 do redesenho)
  function irAConversa() {
    irPara("resumo");
    setTimeout(() => document.querySelector("[data-secao-conversa]")?.scrollIntoView?.({ behavior: "smooth", block: "start" }), 0);
  }
  // Gerar medição (OS de contrato) e Emitir NFS-e: as mesmas regras do cabeçalho de antes
  const podeGerarMedicao = temFinanceiro && !!os.contrato && os.status === "CONCLUIDA" && !os.nadaACobrar && pode("financeiro", "medicoes");
  // QA-04: sem nada a cobrar, não há nota a emitir
  const podeNfse = os.status === "CONCLUIDA" && !os.nadaACobrar && temFinanceiro && modulos.tem("fiscal") && pode("financeiro", "fiscal");

  return (
    <div className="space-y-5" data-os-central>
      <NomeNaTrilha id={os.id} nome={os.chamadoNumero ?? os.numero} />
      <CabecalhoFicha
        os={os} central={central} onIr={irAoDestino} onConversa={irAConversa}
        onAtualizado={(d) => setOs((prev: any) => ({ ...prev, ...d }))}
        gerarMedicao={{ pode: podeGerarMedicao, carregando: gerandoMedicao, executar: gerarMedicao }}
        nfse={{ pode: podeNfse, abrir: () => { setAbrirNfse(true); irPara("financeiro"); } }}
        pedidoAceite={pedidoAceite}
      />

      {erroAcao && (
        <div role="alert" className="flex items-start gap-2 text-sm text-atrasado-texto bg-atrasado-claro rounded-lg px-3 py-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" /> {erroAcao}
        </div>
      )}

      {/* Ficha da OS (parte 2): o ATENDIMENTO NA FRENTE — as visitas, com os equipamentos atendidos, antes das abas
          (era o painel de Atividades na coluna lateral). A confirmação do cliente fecha o atendimento. */}
      <AtendimentoOs ref={painelRef} os={os} destacado={painelDestacado} onMudou={() => router.refresh()} onVerRelatorio={() => irPara("relatorios")}
        rodape={
          /* Aceite do cliente: a prova de quem confirmou fecha o atendimento. Aguardando, sem faixa: o status está na frase
             do topo e enviar, copiar o link e colher a assinatura estão no botão "Pedir a confirmação do cliente" ou no Mais */
          <AceiteNaOs controle={pedidoAceite} numero={os.numero} cliente={os.cliente?.nomeFantasia ?? os.cliente?.nome ?? ""} />
        } />

      {/* Serviços adicionais pedidos na visita: os das visitas que já começaram aparecem no equipamento, dentro do
          atendimento; aqui ficam os das outras (decisão de cobrança à vista em qualquer aba) */}
      <OsAdicionais osId={os.id} adicionais={(os.servicosAdicionais ?? []).filter((x: any) => !(os.atividades ?? []).some((a: any) => a.id === x.atividadeId && visitaComAtendimento(a)))} />

      {/* R5: orçamento a fazer (a vistoria concluída ou o pedido do técnico) e os orçamentos que nasceram desta OS */}
      <OsPendenciaOrcamento osId={os.id} numero={os.chamadoNumero ?? os.numero} statusOs={os.status} sinal={os.orcamentos?.length ?? 0} />

      {/* As abas (a coluna lateral de Atividades virou o atendimento, acima). A ficha e os valores entram ao lado na
          parte 3; .os-central/.os-colunas ficam para ela (app/globals.css). */}
      <div className="os-central">
      <div className="os-colunas" data-colunas-os>
        <div className="os-abas bg-white rounded-card border border-surface-border shadow-card min-w-0 col-span-full">
          <Tabs tabs={tabs} active={aba} onChange={irPara}>
            {(ativa) => (
              <div className="px-4 pb-5 sm:px-6 sm:pb-6">
                {ativa === "resumo" && <ResumoOs os={os} central={central} onAba={irPara} onAtualizado={(d) => setOs((prev: any) => ({ ...prev, ...d }))} />}
                {/* App do técnico: a conversa interna com o campo (abrir marca como lido) */}
                {ativa === "resumo" && <div className="mt-6 border-t border-surface-linha pt-6" data-secao-conversa><ComentariosOs osId={os.id} podeResponder={pode("ordens", "editar")} /></div>}
                {/* A26: a conversa da OS entre as equipes (desligada em Equipes › App do colaborador: some) */}
                {ativa === "resumo" && os.conversaOsAtiva !== false && <div className="mt-6 border-t border-surface-linha pt-6"><ConversaEntreEquipes osId={os.id} podeResponder={pode("ordens", "editar")} /></div>}

                {ativa === "comercial" && (
                  <div className="space-y-6">
                    <section data-secao-orcamentos>
                      <h3 className="section-title mb-3">Orçamentos do comercial</h3>
                      <OsOrcamentosVinculados osId={os.id} clienteId={os.cliente.id} numeroOs={os.chamadoNumero ?? os.numero} vinculados={os.orcamentos ?? []} />
                    </section>
                    <section data-secao-itens>
                      <h3 className="section-title mb-3">Itens da OS</h3>
                      <OsOrcamento osId={os.id} itens={os.itensOrcamento} clienteId={os.cliente.id} verCusto={verCusto} regraMateriais={os.regraMateriais}
                        modoMateriaisCampo={os.modoMateriaisCampo ?? null} podeFaturarMateriais={!!os.podeFaturarMateriais} materiaisAFaturar={os.materiaisAFaturar ?? 0}
                        situacao={situacaoDaOs({ aceite: os.aceite, faturada: !!os.fatura, notaEmitida: !!os.notaEmitida })} />
                    </section>
                  </div>
                )}

                {ativa === "materiais" && (
                  <div className="space-y-6">
                    {/* A conferência dos materiais desta OS (a regra da fila): aviso, destaques e aprovar */}
                    <ConferenciaMateriaisOs osId={os.id} versao={versaoMateriais} onAprovada={() => router.refresh()} />
                    {/* E4.1: o que já foi separado (parcial/total), por quem, e o gancho da prestação de contas */}
                    <OsSeparacao
                      osId={os.id} materiais={materiaisOs} resumo={separacao} podeSeparar={pode("estoque", "separar")} temEstoque={temEstoque}
                      produtosFora={produtosFora} onIrComercial={() => irPara("comercial")}
                      podeConsumir={pode("ordens", "editar") || pode("ordens", "concluir")} finalizada={os.status === "CONCLUIDA" || os.status === "CANCELADA" || !!os.fatura}
                      cancelada={os.status === "CANCELADA"} exigirPrestacao={!!os.exigirPrestacaoMaterial} onMudou={() => router.refresh()}
                    />
                    {/* App do técnico: o que foi lançado em campo (o escritório corrige ou estorna, com registro) */}
                    <MateriaisCampo osId={os.id} podeCorrigir={pode("ordens", "editar")} onMudou={() => { setVersaoMateriais((v) => v + 1); router.refresh(); }} />
                    <div className="border-t border-surface-linha pt-6" data-secao-compras>
                      <ComprasSecao ordemServicoId={os.id} />
                    </div>
                  </div>
                )}

                {ativa === "financeiro" && (
                  <OsFinanceiro osId={os.id} temContrato={!!os.contrato} concluida={os.status === "CONCLUIDA"} fatura={os.fatura ?? null} faturamento={os.faturamento ?? null} nadaACobrar={!!os.nadaACobrar} medicoes={os.medicoes} itensOrcamento={os.itensOrcamento} contasReceber={os.contasReceber ?? []} abrirNfse={abrirNfse} onAbriuNfse={() => setAbrirNfse(false)} onAba={irPara} pedidoCliente={os.pedidoClienteSituacao ?? null} />
                )}
                {ativa === "financeiro" && temFinanceiro && pode("financeiro", "visualizar") && <div className="mt-6"><DespesasCampoOs osId={os.id} /></div>}

                {ativa === "relatorios" && (
                  <div className="space-y-8">
                    <section data-secao-relatorios><OsRelatorios osId={os.id} nadaACobrar={!!os.nadaACobrar} /></section>
                    {/* Fotos & anexos em LARGURA TOTAL, embaixo dos relatórios: por equipamento + Geral + Documentos */}
                    <section data-secao-anexos className="border-t border-surface-linha pt-6">
                      <OsFotosAnexos osId={os.id} galeria={os.galeria ?? { equipamentos: [], fotos: [], documentos: [] }}
                        onMudou={(galeria) => setOs((prev: any) => ({ ...prev, galeria }))} />
                    </section>
                  </div>
                )}
              </div>
            )}
          </Tabs>
        </div>

      </div>
      </div>
    </div>
  );
}
