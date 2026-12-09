"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { OsOrcamento } from "@/components/os/os-orcamento";
import { OsFinanceiro } from "@/components/os/os-financeiro";
import { DespesasCampoOs } from "@/components/os/despesas-campo-os";
import { OsOrcamentosVinculados } from "@/components/os/os-orcamentos-vinculados";
import { OsRelatorios } from "@/components/os/os-relatorios";
import { ComprasSecao } from "@/components/compras/compras-secao";
import { OsSeparacao, materiaisDaOs } from "@/components/os/os-separacao";
import { MateriaisCampo } from "@/components/os/materiais-campo";
import { ConferenciaMateriaisOs } from "@/components/os/conferencia-materiais-os";
import { PainelConferir } from "@/components/os/conferir/painel-conferir";
import { conferirEFaturar } from "@/lib/os/painel-conferir";
import { produtosForaDaSeparacao, resumoSeparacao } from "@/lib/estoque/separacao";
import { useModulos } from "@/components/providers/modulos-provider";
import { OsFotosAnexos } from "@/components/os/os-fotos-anexos";
import { OsAdicionais } from "@/components/os/os-adicionais";
import { AceiteNaOs, useAceiteOs } from "@/components/os/os-aceite";
import { OsPendenciaOrcamento } from "@/components/os/os-pendencia-orcamento";
import { CabecalhoFicha } from "@/components/os/ficha/cabecalho-ficha";
import type { DestinoAcao } from "@/lib/os/ficha/proxima-acao";
import { AtendimentoOs, visitaComAtendimento } from "@/components/os/ficha/atendimento";
import { FichaOs } from "@/components/os/ficha/ficha-os";
import { ValoresOs } from "@/components/os/ficha/valores-os";
import { PrazosOs } from "@/components/os/ficha/prazos-os";
import { GavetaConversa, useNaoLidasDaOs } from "@/components/os/ficha/gaveta-conversa";
import { SecaoOsRecolhida } from "@/components/os/ficha/secoes-os";
import { AvisoChegadaOs } from "@/components/os/central/aviso-chegada";
import { PrevistoExecutado } from "@/components/os/central/previsto-executado";
import { NomeNaTrilha } from "@/components/layout/nome-na-trilha";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { centralDaOs } from "@/lib/os/central";
import { situacaoDaOs } from "@/lib/edicao-contexto";
import { SECOES_OS, destinoDoLink, gavetaDaAncora, linkDaGaveta, linkDaSecao, type AbaGaveta, type SecaoOs } from "@/lib/os/abas";
import { resumoDasSecoes } from "@/lib/os/ficha/secoes";
import { autorDoRegistro } from "@/lib/os/quem-abriu";
import { AlertTriangle } from "lucide-react";

/** O painel Conferir só abre pelo link na OS concluída (a cancelada ou em execução não tem o que conferir) */
const osConcluida = (os: { status?: string }) => os.status === "CONCLUIDA";

/** Quanto tempo o painel fica destacado depois de a tela rolar até ele */
const DESTAQUE_MS = 1600;

export function OsDetalhe({ os: initialOs, abaInicial, conferirInicial = false, verCusto = false }: {
  /** abaInicial: o ?aba= do link (as abas antigas abrem a seção que as absorveu: lib/os/abas) */
  os: any; abaInicial?: string;
  /** Parte 5c: o link ?conferir=1 ("Aprovar e abrir a próxima", Pendências) abre o painel Conferir */
  conferirInicial?: boolean;
  /** Custo na OS: a pessoa pode ver custo de compra (decidido no servidor; sem ela o custo nem vem nos itens) */
  verCusto?: boolean;
}) {
  const router = useRouter();
  const [os, setOs] = useState(initialOs);
  // router.refresh() traz a OS de novo do servidor (status automático, histórico): a central acompanha
  useEffect(() => { setOs(initialOs); }, [initialOs]);
  // Ficha da OS (parte 3): as seções recolhidas no lugar das abas; o link abre a que absorveu a aba antiga
  const [abertas, setAbertas] = useState<Set<SecaoOs>>(() => {
    const d = destinoDoLink(abaInicial);
    return new Set(d.secao ? [d.secao] : []);
  });
  const secaoRefs = useRef<Partial<Record<SecaoOs, HTMLElement | null>>>({});
  // Parte 4: a gaveta "Conversa e histórico" (null = fechada); o link antigo (?aba=historico, ?aba=conversa) já abre nela
  const [gaveta, setGaveta] = useState<AbaGaveta | null>(() => destinoDoLink(abaInicial).gaveta);
  const [versaoNaoLidas, setVersaoNaoLidas] = useState(0);
  const naoLidas = useNaoLidasDaOs(initialOs.id, versaoNaoLidas);
  const [gerandoMedicao, setGerandoMedicao] = useState(false);
  const [abrirNfse, setAbrirNfse] = useState(false);
  const [erroAcao, setErroAcao] = useState("");
  // Corrigir ou estornar um material do campo muda os destaques da conferência: o aviso relê
  const [versaoMateriais, setVersaoMateriais] = useState(0);
  // Parte 5c: o painel Conferir, no alto do atendimento (o botão do topo abre; aprovar ou o X fecha)
  const [conferindo, setConferindo] = useState(conferirInicial && osConcluida(initialOs));
  const conferirRef = useRef<HTMLElement>(null);
  const { pode } = usePermissoes();
  // os.prazos = etapas com prazo, por modelo (só id/status: a central conta as atrasadas)
  // E4.1/E4.2: a separação e o consumo de material (estado por material do snapshot) — a seção conta o que falta
  const materiaisOs = useMemo(() => materiaisDaOs(os.itensOrcamento ?? []), [os.itensOrcamento]);
  const separacao = useMemo(() => resumoSeparacao(materiaisOs, os.status === "CANCELADA"), [materiaisOs, os.status]);
  // QA-38: produto do catálogo como item (fora de serviço) não entra na separação; a seção Materiais diz isso
  const produtosFora = useMemo(() => produtosForaDaSeparacao(os.itensOrcamento ?? []), [os.itensOrcamento]);
  // Loja de Módulos: a OS é do núcleo e continua inteira; o que é do Estoque (separar, reservar,
  // devolver) some quando a empresa não usa o módulo. O material consumido FICA: é custo da OS.
  const modulos = useModulos();
  const temEstoque = modulos.tem("estoque");
  // Loja de Módulos: com o Financeiro desligado a OS não fatura nem gera medição (o histórico fica na seção Cobrança)
  const temFinanceiro = modulos.tem("financeiro");
  // Os valores (o cartão e o R$ nas linhas das seções): só para quem vê o financeiro
  const verValores = temFinanceiro && pode("financeiro", "visualizar");
  // QA-24: nos registros da abertura feita pelo cliente (QR, portal), o autor é quem pediu, não o gestor dono do registro
  const historico: any[] = useMemo(() => (os.historico ?? []).map((h: any) => {
    const autor = autorDoRegistro(h.acao, h.usuario?.nome, os);
    return autor === (h.usuario?.nome ?? null) ? h : { ...h, usuario: { ...h.usuario, nome: autor } };
  }), [os]);
  // O aceite do cliente: um só estado para o botão do topo, o Mais e a prova no fim do atendimento
  const pedidoAceite = useAceiteOs({ osId: os.id, statusOs: os.status,
    aoMudar: (aceite) => setOs((prev: any) => (JSON.stringify(prev.aceite ?? null) === JSON.stringify(aceite) ? prev : { ...prev, aceite })) });
  const central = useMemo(() => centralDaOs({ ...os, prazosSla: os.prazos ?? [], materiais: materiaisOs, exigirPrestacaoMaterial: !!os.exigirPrestacaoMaterial, semFinanceiro: !temFinanceiro }), [os, materiaisOs, temFinanceiro]);

  // O atendimento (o antigo painel de Atividades): a tela rola até ele e o destaca quando algo aponta para lá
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

  function rolarAteSecao(s: SecaoOs) {
    // depois de a seção abrir (o conteúdo monta no mesmo clique)
    setTimeout(() => {
      const el = secaoRefs.current[s];
      el?.scrollIntoView?.({ behavior: "smooth", block: "start" });
      el?.focus?.({ preventScroll: true });
    }, 0);
  }
  // O link (?aba=…): o atendimento (atividades, formulários) ou a seção que absorveu a aba antiga
  useEffect(() => {
    const d = destinoDoLink(abaInicial);
    if (d.painel) irAoPainel();
    else if (d.secao) rolarAteSecao(d.secao);
    else if (d.gaveta) setGaveta(d.gaveta);
  }, [abaInicial]);
  // O aviso de mensagem no celular abre a OS com "#conversa-os": a gaveta, na conversa (o ?aba= do link vale mais)
  useEffect(() => {
    const g = gavetaDaAncora(typeof window === "undefined" ? null : window.location.hash);
    if (g && !destinoDoLink(abaInicial).gaveta) setGaveta(g);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const gravarLink = (s: SecaoOs | null) => {
    // A seção fica no link (dá para mandar "?aba=financeiro" para alguém) sem recarregar a página
    try { window.history.replaceState(null, "", linkDaSecao(s) || window.location.pathname); } catch { /* sem history */ }
  };
  function abrirSecao(s: SecaoOs) {
    setAbertas((a) => (a.has(s) ? a : new Set(a).add(s)));
    gravarLink(s);
    rolarAteSecao(s);
  }
  function alternarSecao(s: SecaoOs) {
    if (abertas.has(s)) {
      setAbertas((a) => { const n = new Set(a); n.delete(s); return n; });
      if (typeof window !== "undefined" && window.location.search === linkDaSecao(s)) gravarLink(null);
    } else {
      setAbertas((a) => new Set(a).add(s));
      gravarLink(s);
    }
  }
  /** Um id de aba (de hoje ou antiga), de pendência ou de clique: o atendimento, uma seção ou o topo da OS */
  function irPara(id: string) {
    const d = destinoDoLink(id);
    if (d.painel) { irAoPainel(); return; }
    if (d.secao) { abrirSecao(d.secao); return; }
    if (d.gaveta) { abrirGaveta(d.gaveta); return; }
    document.querySelector("[data-os-central]")?.scrollIntoView?.({ behavior: "smooth", block: "start" });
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

  function abrirConferir() {
    setConferindo(true);
    setTimeout(() => {
      conferirRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
      conferirRef.current?.focus?.({ preventScroll: true });
    }, 0);
  }
  useEffect(() => { if (conferirInicial && osConcluida(initialOs)) abrirConferir(); }, [conferirInicial]); // eslint-disable-line react-hooks/exhaustive-deps

  // A próxima ação do topo leva ao lugar onde se resolve: o atendimento, uma seção, um bloco ou o painel Conferir
  function irAoDestino(d: DestinoAcao) {
    if (d.tipo === "painel") { irAoPainel(); return; }
    if (d.tipo === "conferir") { abrirConferir(); return; }
    if (d.tipo === "aba") { irPara(d.aba); return; }
    if (d.tipo === "bloco") {
      const alvo = document.querySelector(d.bloco === "adicionais" ? "[data-os-adicionais]" : "[data-aceite-os]");
      (alvo as HTMLElement | null)?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    }
  }
  // "Conversa e histórico" (parte 4): a gaveta, sem sair da OS; o link guarda a aba (?aba=conversa, ?aba=historico)
  function abrirGaveta(g: AbaGaveta) {
    setGaveta(g);
    try { window.history.replaceState(null, "", linkDaGaveta(g)); } catch { /* sem history */ }
  }
  function fecharGaveta() {
    setGaveta(null);
    setVersaoNaoLidas((v) => v + 1);
    try {
      const { search, hash, pathname } = window.location;
      const linkDaGavetaAberto = !!destinoDoLink(new URLSearchParams(search).get("aba")).gaveta || !!gavetaDaAncora(hash);
      if (linkDaGavetaAberto) window.history.replaceState(null, "", pathname);
    } catch { /* sem history */ }
  }
  // O botão abre na conversa com o técnico; com mensagem nova só entre as equipes, abre nela
  const irAConversa = () => abrirGaveta(naoLidas.tecnico === 0 && naoLidas.equipes > 0 && os.conversaOsAtiva !== false ? "equipes" : "tecnico");
  // Gerar medição (OS de contrato) e Emitir NFS-e: as mesmas regras do cabeçalho de antes
  const podeGerarMedicao = temFinanceiro && !!os.contrato && os.status === "CONCLUIDA" && !os.nadaACobrar && pode("financeiro", "medicoes");
  // QA-04: sem nada a cobrar, não há nota a emitir
  const podeNfse = os.status === "CONCLUIDA" && !os.nadaACobrar && temFinanceiro && modulos.tem("fiscal") && pode("financeiro", "fiscal");

  // O que cada seção diz fechada (lib/os/ficha/secoes: regra pura)
  const resumos = resumoDasSecoes({
    verValores, itens: os.itensOrcamento.length, orcamentosVinculados: os.orcamentos?.length ?? 0, orcado: central.valor.orcado,
    materiais: separacao, temEstoque, temFinanceiro, pagamento: central.pagamento, medicoes: os.medicoes.length,
    fotos: os.galeria?.fotos.length ?? 0, documentos: os.galeria?.documentos.length ?? 0,
    prazoOs: central.prazoOs, falta: central.falta,
  });

  const conteudo: Record<SecaoOs, () => React.ReactNode> = {
    comercial: () => (
      <div className="space-y-6">
        {/* Conferência: o que estava previsto (equipamentos e orçamento de origem) e o que foi executado */}
        <PrevistoExecutado os={os} />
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
    ),
    materiais: () => (
      <div className="space-y-6">
        {/* A conferência dos materiais desta OS (a regra da fila): aviso, destaques e aprovar */}
        <ConferenciaMateriaisOs osId={os.id} versao={versaoMateriais} onAprovada={() => router.refresh()} />
        {/* E4.1: o que já foi separado (parcial/total), por quem, e o gancho da prestação de contas */}
        <OsSeparacao
          osId={os.id} materiais={materiaisOs} resumo={separacao} podeSeparar={pode("estoque", "separar")} temEstoque={temEstoque}
          produtosFora={produtosFora} onIrComercial={() => abrirSecao("comercial")}
          podeConsumir={pode("ordens", "editar") || pode("ordens", "concluir")} finalizada={os.status === "CONCLUIDA" || os.status === "CANCELADA" || !!os.fatura}
          cancelada={os.status === "CANCELADA"} exigirPrestacao={!!os.exigirPrestacaoMaterial} onMudou={() => router.refresh()}
        />
        {/* App do técnico: o que foi lançado em campo (o escritório corrige ou estorna, com registro) */}
        <MateriaisCampo osId={os.id} podeCorrigir={pode("ordens", "editar")} onMudou={() => { setVersaoMateriais((v) => v + 1); router.refresh(); }} />
        <div className="border-t border-surface-linha pt-6" data-secao-compras>
          <ComprasSecao ordemServicoId={os.id} />
        </div>
      </div>
    ),
    financeiro: () => (
      <>
        <OsFinanceiro osId={os.id} temContrato={!!os.contrato} concluida={os.status === "CONCLUIDA"} fatura={os.fatura ?? null} faturamento={os.faturamento ?? null} nadaACobrar={!!os.nadaACobrar} medicoes={os.medicoes} itensOrcamento={os.itensOrcamento} contasReceber={os.contasReceber ?? []} abrirNfse={abrirNfse} onAbriuNfse={() => setAbrirNfse(false)} onAba={irPara} pedidoCliente={os.pedidoClienteSituacao ?? null} />
        {temFinanceiro && pode("financeiro", "visualizar") && <div className="mt-6"><DespesasCampoOs osId={os.id} /></div>}
      </>
    ),
    relatorios: () => (
      <div className="space-y-8">
        <section data-secao-relatorios><OsRelatorios osId={os.id} nadaACobrar={!!os.nadaACobrar} /></section>
        {/* Fotos & anexos em LARGURA TOTAL, embaixo dos relatórios: por equipamento + Geral + Documentos */}
        <section data-secao-anexos className="border-t border-surface-linha pt-6">
          <OsFotosAnexos osId={os.id} galeria={os.galeria ?? { equipamentos: [], fotos: [], documentos: [] }}
            onMudou={(galeria) => setOs((prev: any) => ({ ...prev, galeria }))} />
        </section>
      </div>
    ),
    prazos: () => <PrazosOs os={os} central={central} onAtualizado={(d) => setOs((prev: any) => ({ ...prev, ...d }))} />,
  };

  return (
    <div className="space-y-5" data-os-central>
      <NomeNaTrilha id={os.id} nome={os.chamadoNumero ?? os.numero} />
      <CabecalhoFicha
        os={os} central={central} onIr={irAoDestino} onConversa={irAConversa} naoLidas={naoLidas.tecnico + (os.conversaOsAtiva !== false ? naoLidas.equipes : 0)}
        onAtualizado={(d) => setOs((prev: any) => ({ ...prev, ...d }))}
        gerarMedicao={{ pode: podeGerarMedicao, carregando: gerandoMedicao, executar: gerarMedicao }}
        nfse={{ pode: podeNfse, abrir: () => { setAbrirNfse(true); abrirSecao("financeiro"); } }}
        pedidoAceite={pedidoAceite}
      />

      {/* Parte 4: a conversa com o técnico, entre as equipes e o histórico (com filtros), numa gaveta à direita */}
      <GavetaConversa osId={os.id} aba={gaveta} onAba={abrirGaveta} onFechar={fecharGaveta} podeResponder={pode("ordens", "editar")}
        equipesAtiva={os.conversaOsAtiva !== false} historico={historico} naoLidas={naoLidas} />

      {erroAcao && (
        <div role="alert" className="flex items-start gap-2 text-sm text-atrasado-texto bg-atrasado-claro rounded-lg px-3 py-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" /> {erroAcao}
        </div>
      )}

      {/* Ficha da OS (parte 3), SEM ABAS: à esquerda o atendimento e, embaixo, as seções recolhidas; à direita a ficha e
          os valores. No celular, uma coluna: o atendimento, a ficha, os valores e as seções (app/globals.css). */}
      <div className="os-central">
      <div className="os-colunas" data-colunas-os>
        <div className="os-col-atendimento space-y-5 min-w-0" data-coluna-atendimento>
          {/* Parte 5c: o painel Conferir (o que foi lançado e o que vai para a fatura, numa lista só), acima do atendimento */}
          {conferindo && (
            <PainelConferir ref={conferirRef} os={os} verValores={verValores} podeEditar={pode("ordens", "editar")}
              faturarJunto={conferirEFaturar({ conferir: pode("ordens", "conferirMateriais"), faturar: temFinanceiro && pode("financeiro", "medicoes"), concluir: pode("ordens", "concluir") }, { contrato: !!os.contrato, nadaACobrar: !!os.nadaACobrar })}
              onFechar={() => setConferindo(false)} onMudou={() => { setVersaoMateriais((v) => v + 1); router.refresh(); }}
              onDecidir={() => irAoDestino({ tipo: "bloco", bloco: "adicionais" })} />
          )}

          {/* Pedido da sessão App: o "Cheguei" que não avisou o cliente (lib/os/aviso-chegada), até o "Ciente" */}
          <AvisoChegadaOs osId={os.id} clienteId={os.cliente?.id} avisos={os.avisosChegada ?? []} />

          {/* O ATENDIMENTO NA FRENTE (parte 2): as visitas, com os equipamentos atendidos */}
          <AtendimentoOs ref={painelRef} os={os} destacado={painelDestacado} onMudou={() => router.refresh()} onVerRelatorio={() => abrirSecao("relatorios")}
            rodape={
              /* Aceite do cliente: a prova de quem confirmou fecha o atendimento. Aguardando, sem faixa: o status está na frase
                 do topo e enviar, copiar o link e colher a assinatura estão no botão "Pedir a confirmação do cliente" ou no Mais */
              <AceiteNaOs controle={pedidoAceite} numero={os.numero} cliente={os.cliente?.nomeFantasia ?? os.cliente?.nome ?? ""} />
            } />

          {/* Serviços adicionais pedidos na visita: os das visitas que já começaram aparecem no equipamento, dentro do
              atendimento; aqui ficam os das outras */}
          <OsAdicionais osId={os.id} adicionais={(os.servicosAdicionais ?? []).filter((x: any) => !(os.atividades ?? []).some((a: any) => a.id === x.atividadeId && visitaComAtendimento(a)))} />

          {/* R5: orçamento a fazer (a vistoria concluída ou o pedido do técnico) e os orçamentos que nasceram desta OS */}
          <OsPendenciaOrcamento osId={os.id} numero={os.chamadoNumero ?? os.numero} statusOs={os.status} sinal={os.orcamentos?.length ?? 0} />
        </div>

        <aside className="os-col-ficha space-y-5 min-w-0" data-coluna-ficha aria-label="Ficha da OS">
          <FichaOs os={os} central={central} onAtualizado={(d) => setOs((prev: any) => ({ ...prev, ...d }))} />
          {verValores && (
            <ValoresOs onIr={abrirSecao} entrada={{
              contrato: !!os.contrato, orcado: central.valor.orcado, medido: central.valor.medido, pagamento: central.pagamento,
              faturamento: os.faturamento ? { total: Number(os.faturamento.total) || 0, faturado: Number(os.faturamento.faturado) || 0 } : null,
            }} />
          )}
        </aside>

        {/* As seções recolhidas (eram as abas): cada uma abre embaixo, sem sair da tela */}
        <div className="os-col-secoes space-y-3 min-w-0" data-secoes-os>
          {SECOES_OS.map((s) => (
            <SecaoOsRecolhida key={s} id={s} ref={(el) => { secaoRefs.current[s] = el; }} resumo={resumos[s]} aberta={abertas.has(s)} onAlternar={() => alternarSecao(s)}>
              {conteudo[s]()}
            </SecaoOsRecolhida>
          ))}
        </div>
      </div>
      </div>
    </div>
  );
}
