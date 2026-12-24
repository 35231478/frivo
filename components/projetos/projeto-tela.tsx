"use client";

import { ItemExcluirRegistro } from "@/components/exclusao/excluir-registro";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Ban, CalendarClock, ChevronDown, FilePlus2, FileText, Gauge, MapPin, Pencil, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAosPoucos } from "@/components/listagem/mostrar-mais";
import { Modal } from "@/components/ui/modal";
import { Tabs } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { StatusPill } from "@/components/ui/status-pill";
import { MenuAcoes, ItemMenu, SeparadorMenu } from "@/components/ui/menu-acoes";
import { AvisosImpacto, InativarRegistro } from "@/components/ui/inativar-registro";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { numeroDigitado, type ErrosDeCampo } from "@/lib/forms/erros";
import { formatarMoeda } from "@/lib/utils";
import {
  avisoContasDaObra, dataBR, hojeISO, labelAcao, LABEL_SITUACAO, MSG_AVANCO, MSG_MOTIVO_AVANCO, MSG_MOTIVO_OBRIGATORIO, prazoDaObra, rotuloTransicao,
  SITUACOES_COM_MOTIVO, somaDosPesos, textoPercentual, textoPrazo, TOM_SITUACAO, TRANSICOES, type Situacao,
  SITUACOES_COM_ANDAMENTO,
} from "@/lib/projetos/regras";
import type { OpcoesProjeto, ProjetoTela as Projeto } from "@/lib/projetos/servidor";
import type { OsDaObraTela } from "@/lib/projetos/os-server";
import { ProjetoGaveta } from "@/components/projetos/projeto-gaveta";
import { BarraAvanco } from "@/components/projetos/barra-avanco";
import { ProjetoEtapas } from "@/components/projetos/projeto-etapas";
import { ProjetoDocumentos } from "@/components/projetos/projeto-documentos";
import { ProjetoFinanceiro } from "@/components/projetos/projeto-financeiro";
import { MedicoesResumo, ProjetoMedicoes } from "@/components/projetos/projeto-medicoes";
import { planoMede } from "@/lib/projetos/recebimento";
import { PlanilhaGrade } from "@/components/projetos/planilha-grade";
import { ResultadoPrevistoCartao } from "@/components/projetos/resultado-previsto";
import type { ResultadoPrevisto } from "@/lib/projetos/custo";
import type { CustoReal } from "@/lib/projetos/custo-real";
import { CustoRealCartao } from "@/components/projetos/custo-real";
import type { OrcadoRealizado } from "@/lib/projetos/orcado-realizado";
import { AvisosCustoCartao, OrcadoRealizadoCartao, type AvisosCustoObra } from "@/components/projetos/orcado-realizado";
import type { FinanceiroMedicoes } from "@/lib/projetos/medicao-financeiro-server";
import { CancelarFuturas, ProjetoOs } from "@/components/projetos/projeto-os";
import { CaixaOsFuturas, textoCancelarFuturas, useContagemFuturas } from "@/components/ui/caixa-os-futuras";
import { cancelarFuturasDaObra, urlFuturasDaObra } from "@/components/projetos/futuras-da-obra";
import { ProjetoMateriais } from "@/components/projetos/projeto-materiais";
import { MedicoesAntigasObra } from "@/components/projetos/medicoes-antigas";
import type { MedicaoAntigaDaObra } from "@/lib/projetos/medicao-antiga-server";
import { ProjetoDiario } from "@/components/projetos/projeto-diario";
import { RelatorioEnvio } from "@/components/projetos/relatorio-envio";
import { EntregaModal, ProjetoEntrega } from "@/components/projetos/projeto-entrega";
import { SugestaoObra } from "@/components/projetos/sugestao-obra";
import type { SugestaoTela } from "@/lib/projetos/sugestao-server";
import { ProjetoAditivos } from "@/components/projetos/projeto-aditivos";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { HojeNaObraCartao } from "@/components/projetos/hoje-na-obra";
import type { HojeNaObra } from "@/lib/projetos/hoje-na-obra";

export const ABAS_PROJETO = ["resumo", "etapas", "contrato", "aditivos", "custo", "materiais", "os", "diario", "entrega", "documentos", "financeiro", "medicoes", "historico"] as const;

/** A transição principal de cada situação (o botão do cabeçalho); as outras vão para o menu "Mais" */
const PRINCIPAL: Partial<Record<Situacao, Situacao>> = {
  EM_ORCAMENTO: "APROVADO", APROVADO: "EM_EXECUCAO", EM_EXECUCAO: "ENTREGUE", PAUSADO: "EM_EXECUCAO", ENTREGUE: "ENCERRADO",
};

/** A tela do projeto: o cabeçalho (situação, ação principal, "Mais") e as abas numa tela só */
export function ProjetoTela({ projeto, opcoes, abaInicial, os = [], resultado = null, medicoes = null, medicaoInicial = null, temMaterial = false, custoReal = null, comparacao = null, avisosCusto = null, sugestao = null, medicoesAntigas = [], hojeNaObra = null }: {
  /** O-6 (PR B): o que já foi faturado desta obra pela medição de Financeiro › Medições (só leitura) */
  medicoesAntigas?: MedicaoAntigaDaObra[];
  /** O quadro "Hoje na obra" do Resumo */
  hojeNaObra?: HojeNaObra | null;
  /** O-5 (PR D): a sugestão de contrato ou PMOC depois da entrega (nada quando não se aplica) */
  sugestao?: SugestaoTela | null;
  /** O-3 (PR C): o orçado × realizado e os avisos de custo — o servidor só manda para quem vê o custo da obra */
  comparacao?: OrcadoRealizado | null; avisosCusto?: AvisosCustoObra | null;
  /** O-3 (PR B): o custo real até agora — o servidor só manda para quem vê o custo da obra */
  custoReal?: CustoReal | null;
  projeto: Projeto; opcoes: OpcoesProjeto; abaInicial?: string; os?: OsDaObraTela[];
  /** O-3 (PR A): a planilha de custo prevê material do catálogo (sem isso, a aba Materiais não aparece) */
  temMaterial?: boolean;
  /** O-4 (PR C): os números das medições (só da obra que mede) e a medição a abrir (o link das Pendências e do contas a receber) */
  medicoes?: FinanceiroMedicoes | null; medicaoInicial?: string | null;
  /** O-2 (PR B): o resultado previsto — o servidor só manda para quem vê o custo da obra */
  resultado?: ResultadoPrevisto | null;
}) {
  const { pode } = usePermissoes();
  const podeEditar = pode("projetos", "editar") && projeto.ativo;
  // A planilha de custo: Projetos › Ver custo e margem (o servidor confere de novo em cada rota)
  const verCusto = pode("projetos", "verCusto") && resultado !== null;
  // As medições: só a obra cujo plano de recebimento mede (Por medição ou Misto)
  const mede = planoMede(projeto.planoRecebimento);
  // O-6: a aba Aditivos só aparece com o primeiro aditivo (antes dele, o "Novo aditivo" do menu Mais a abre)
  const [novoAditivo, setNovoAditivo] = useState(false);
  const temAditivos = projeto.aditivos.total > 0 || novoAditivo;
  const abaValida = (a: string) => (ABAS_PROJETO as readonly string[]).includes(a) && (a !== "custo" || verCusto) && (a !== "medicoes" || mede) && (a !== "materiais" || temMaterial) && (a !== "aditivos" || projeto.aditivos.total > 0);
  const [aba, setAba] = useState<string>(abaValida(abaInicial ?? "") ? abaInicial! : "resumo");
  const [editando, setEditando] = useState(false);
  const [mudarPara, setMudarPara] = useState<Situacao | null>(null);
  const [ajustando, setAjustando] = useState(false);
  const [inativando, setInativando] = useState(false);
  const [cancelarFuturas, setCancelarFuturas] = useState<string | null>(null);
  const [relatorio, setRelatorio] = useState(false);
  // O-5 (PR C): "Marcar como entregue" abre o modal da entrega (garantia e o termo)
  const [entregando, setEntregando] = useState(false);
  // O-5 (PR D): "Agora não" esconde o cartão na hora (o servidor guarda a dispensa na trilha)
  // (vale só para a sugestão dispensada: com equipamento novo, a sugestão muda e o cartão volta)
  const assinaturaSugestao = sugestao ? sugestao.semCobertura.join(",") : null;
  const [sugestaoDispensada, setSugestaoDispensada] = useState<string | null>(null);
  const cartaoSugestao = (className?: string) => (
    <SugestaoObra projetoId={projeto.id} sugestao={assinaturaSugestao === sugestaoDispensada ? null : sugestao} podeEditar={podeEditar}
      onDispensada={() => setSugestaoDispensada(assinaturaSugestao)} className={className} />
  );
  const router = useRouter();
  const futuras = os.filter((o) => o.futura && (o.status === "ABERTA" || o.status === "AGENDADA")).length;

  const transicoes = TRANSICOES[projeto.situacao] ?? [];
  const principal = PRINCIPAL[projeto.situacao];
  const outras = transicoes.filter((t) => t !== principal);

  return (
    <div className="space-y-5" data-projeto={projeto.id}>
      <div className="space-y-3">
        <Link href="/projetos" className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="w-4 h-4" aria-hidden /> Obras</Link>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0 space-y-1">
            <h1 className="page-title break-words" data-titulo-projeto>
              <span className="text-ink-muted font-semibold tabular-nums">{projeto.numero}</span> {projeto.titulo}
            </h1>
            <div className="flex items-center gap-2 flex-wrap text-sm text-ink-muted">
              <StatusPill tom={TOM_SITUACAO[projeto.situacao]} data-situacao={projeto.situacao}>{LABEL_SITUACAO[projeto.situacao]}</StatusPill>
              {!projeto.ativo && <span data-selo-inativo className="text-[10px] font-bold bg-surface-linha text-ink-muted px-2 py-0.5 rounded-full">Inativa</span>}
              <span>{projeto.clienteNome}</span>
              {projeto.unidadeNome && <span className="inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5" aria-hidden /> {projeto.unidadeNome}</span>}
            </div>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            {podeEditar && principal && (
              <Button onClick={() => (principal === "ENTREGUE" ? setEntregando(true) : setMudarPara(principal))} className="flex-1 sm:flex-none" data-acao-principal={principal}>{rotuloTransicao(projeto.situacao, principal)}</Button>
            )}
            {!projeto.ativo && pode("projetos", "editar") && (
              <InativarRegistro url={`/api/projetos/${projeto.id}`} modulo="projetos" acaoReativar="editar" ativo={false} nome={`${projeto.numero} — ${projeto.titulo}`} entidade="obra" feminino variante="botao" />
            )}
            {(podeEditar || pode("projetos", "excluir")) && (
              <MenuAcoes rotulo="Mais opções da obra" largura="min-w-64" dadosGatilho={{ "data-menu-mais": "" }}
                classeGatilho="inline-flex items-center gap-1.5 text-sm border border-surface-border rounded-lg px-3 py-2 bg-white text-ink hover:bg-surface-alt font-medium"
                gatilho={<>Mais <ChevronDown className="w-4 h-4" aria-hidden /></>}>
                {(fechar) => (
                  <>
                    {podeEditar && <ItemMenu id="editar" icone={Pencil} onClick={() => { fechar(); setEditando(true); }}>Editar obra</ItemMenu>}
                    {podeEditar && <ItemMenu id="avanco" icone={Gauge} onClick={() => { fechar(); setAjustando(true); }}>Ajustar avanço</ItemMenu>}
                    {podeEditar && <ItemMenu id="relatorio" icone={FileText} onClick={() => { fechar(); setRelatorio(true); }}>Relatório para o cliente</ItemMenu>}
                    {podeEditar && <ItemMenu id="aditivo" icone={FilePlus2} onClick={() => { fechar(); setNovoAditivo(true); setAba("aditivos"); }}>Novo aditivo</ItemMenu>}
                    {podeEditar && outras.map((t) => (
                      <ItemMenu key={t} id={`situacao-${t}`} icone={t === "CANCELADO" ? Ban : t === "EM_ORCAMENTO" ? RotateCcw : CalendarClock} perigo={t === "CANCELADO"} onClick={() => { fechar(); setMudarPara(t); }}>
                        {rotuloTransicao(projeto.situacao, t)}
                      </ItemMenu>
                    ))}
                    {projeto.ativo && pode("projetos", "excluir") && (
                      <>
                        <SeparadorMenu />
                        <ItemMenu id="inativar" icone={Ban} perigo onClick={() => { fechar(); setInativando(true); }}>Inativar obra</ItemMenu>
                      </>
                    )}
                    <ItemExcluirRegistro fechar={fechar} tipo="obra" id={projeto.id} nome={`${projeto.numero} — ${projeto.titulo}`} voltarPara="/projetos" />
                  </>
                )}
              </MenuAcoes>
            )}
          </div>
        </div>
      </div>

      <Tabs
        active={aba} onChange={setAba}
        tabs={[
          { id: "resumo", label: "Resumo" },
          { id: "etapas", label: "Etapas", badge: projeto.etapas.length },
          { id: "contrato", label: "Planilha do contrato" },
          ...(temAditivos ? [{ id: "aditivos", label: "Aditivos", badge: projeto.aditivos.total }] : []),
          ...(verCusto ? [{ id: "custo", label: "Planilha de custo" }] : []),
          ...(temMaterial ? [{ id: "materiais", label: "Materiais" }] : []),
          { id: "os", label: "Ordens de serviço", badge: os.filter((o) => o.status !== "CANCELADA").length },
          { id: "diario", label: "Diário" },
          { id: "entrega", label: "Entrega" },
          { id: "documentos", label: "Documentos", badge: projeto.documentos.length },
          { id: "financeiro", label: "Financeiro" },
          ...(mede ? [{ id: "medicoes", label: "Medições" }] : []),
          { id: "historico", label: "Histórico" },
        ]}
      >
        {(ativa) => (
          <div className="pt-4">
            {ativa === "resumo" && <Resumo projeto={projeto} os={os} irPara={setAba} resultado={verCusto ? resultado : null} medicoes={mede ? medicoes : null} custoReal={verCusto ? custoReal : null}
              comparacao={verCusto ? comparacao : null} avisosCusto={verCusto ? avisosCusto : null} sugestao={cartaoSugestao("lg:col-span-3")} hojeNaObra={hojeNaObra} />}
            {ativa === "contrato" && (
              <PlanilhaGrade projetoId={projeto.id} planilha="CONTRATO" podeEditar={podeEditar} valorFechado={projeto.aditivos.aprovados ? projeto.aditivos.valorVigente : projeto.valorFechado}
                rotuloValor={projeto.aditivos.aprovados ? "valor vigente" : undefined}
                etapas={projeto.etapas.map((e) => ({ id: e.id, nome: e.nome }))}
                totalEtapas={projeto.etapas.some((e) => e.valor !== null) ? Math.round(projeto.etapas.reduce((s, e) => s + (e.valor ?? 0), 0) * 100) / 100 : null} />
            )}
            {ativa === "custo" && verCusto && comparacao && (comparacao.total.realizado > 0 || comparacao.total.comprometido > 0) && (
              <OrcadoRealizadoCartao c={comparacao} porCapitulo className="mb-4" />
            )}
            {ativa === "aditivos" && temAditivos && <ProjetoAditivos key={String(novoAditivo)} projeto={projeto} verCusto={verCusto} novo={novoAditivo} />}
            {ativa === "custo" && verCusto && (
              <PlanilhaGrade projetoId={projeto.id} planilha="CUSTO" podeEditar={podeEditar} valorFechado={projeto.aditivos.aprovados ? projeto.aditivos.valorVigente : projeto.valorFechado}
                etapas={projeto.etapas.map((e) => ({ id: e.id, nome: e.nome }))} totalEtapas={null}
                receita={{ receita: resultado!.receita, origem: resultado!.origemReceita }} />
            )}
            {ativa === "materiais" && temMaterial && <ProjetoMateriais projeto={projeto} />}
            {ativa === "os" && <ProjetoOs projeto={projeto} os={os} opcoes={opcoes} podeEditar={podeEditar} />}
            {ativa === "etapas" && <ProjetoEtapas projeto={projeto} opcoes={opcoes} podeEditar={podeEditar} />}
            {ativa === "diario" && <ProjetoDiario projeto={projeto} podeEditar={podeEditar} />}
            {ativa === "entrega" && cartaoSugestao("mb-4")}
            {ativa === "entrega" && <ProjetoEntrega projeto={projeto} opcoes={opcoes} podeEditar={podeEditar} />}
            {ativa === "documentos" && <ProjetoDocumentos projeto={projeto} podeEditar={podeEditar} />}
            {ativa === "financeiro" && <ProjetoFinanceiro projeto={projeto} podeEditar={podeEditar} />}
            {ativa === "financeiro" && <MedicoesAntigasObra medicoes={medicoesAntigas} className="mt-4" />}
            {ativa === "medicoes" && mede && <ProjetoMedicoes projeto={projeto} medicaoInicial={medicaoInicial} />}
            {ativa === "historico" && <Historico projeto={projeto} />}
          </div>
        )}
      </Tabs>

      {podeEditar && (
        <ProjetoGaveta aberto={editando} onFechar={() => setEditando(false)} usuarios={opcoes.usuarios}
          inicial={{ ...projeto, clienteNome: projeto.clienteNome }} />
      )}
      {mudarPara && <MudarSituacao projeto={projeto} para={mudarPara} onFechar={() => setMudarPara(null)}
        aoMudar={(para, motivo) => {
          // Pausar a obra: as OS futuras que ainda não começaram podem sair da agenda (o impacto antes).
          // Cancelar pergunta na própria janela, com a caixa marcada (D-22).
          if (para === "PAUSADO" && futuras > 0 && pode("ordens", "excluir")) setCancelarFuturas(`Obra ${projeto.numero} pausada: ${motivo}`);
        }} />}
      {cancelarFuturas !== null && <CancelarFuturas projeto={projeto} motivoSugerido={cancelarFuturas} onFechar={() => setCancelarFuturas(null)} />}
      {ajustando && <AjustarAvanco projeto={projeto} onFechar={() => setAjustando(false)} />}
      {entregando && <EntregaModal projetoId={projeto.id} situacao={projeto.situacao} onFechar={() => setEntregando(false)} />}
      {relatorio && <RelatorioEnvio projetoId={projeto.id} onFechar={() => setRelatorio(false)} onEnviado={() => { setRelatorio(false); router.refresh(); }} />}
      {inativando && (
        <InativarRegistro url={`/api/projetos/${projeto.id}`} modulo="projetos" acaoReativar="editar" ativo nome={`${projeto.numero} — ${projeto.titulo}`} entidade="obra" feminino
          variante="oculto" abrirAoMontar onFechar={() => setInativando(false)} />
      )}
    </div>
  );
}

/* ───────── Resumo ───────── */

function Dado({ rotulo, children, atributo }: { rotulo: string; children: React.ReactNode; atributo?: string }) {
  return (
    <div className="min-w-0" data-dado={atributo}>
      <dt className="text-xs text-ink-muted">{rotulo}</dt>
      <dd className="text-sm text-ink break-words">{children}</dd>
    </div>
  );
}

/** O que falta acertar na obra (só o que se resolve nesta tela) */
export function pendenciasDaObra(p: Pick<Projeto, "etapas" | "responsavelId" | "dataInicio" | "dataFim" | "situacao">): string[] {
  const l: string[] = [];
  if (!p.dataInicio || !p.dataFim) l.push("Período previsto incompleto");
  if (!p.responsavelId) l.push("Sem responsável");
  if (!p.etapas.length) l.push("Sem etapas");
  else {
    const soma = somaDosPesos(p.etapas);
    if (soma !== 100) l.push(`Soma dos pesos das etapas: ${textoPercentual(soma)}`);
    const semData = p.etapas.filter((e) => !e.dataInicio || !e.dataFim).length;
    if (semData) l.push(`${semData} ${semData === 1 ? "etapa sem período" : "etapas sem período"}`);
    const semQuem = p.etapas.filter((e) => !e.tecnicoId && !e.equipeId).length;
    if (semQuem) l.push(`${semQuem} ${semQuem === 1 ? "etapa sem técnico ou equipe" : "etapas sem técnico ou equipe"}`);
  }
  return l;
}

function Resumo({ projeto, os, irPara, resultado, medicoes, custoReal, comparacao, avisosCusto, sugestao, hojeNaObra }: { hojeNaObra: HojeNaObra | null; projeto: Projeto; os: OsDaObraTela[]; irPara: (aba: string) => void; resultado: ResultadoPrevisto | null; medicoes: FinanceiroMedicoes | null; custoReal?: CustoReal | null; comparacao?: OrcadoRealizado | null; avisosCusto?: AvisosCustoObra | null; sugestao?: React.ReactNode }) {
  const proximas = os.filter((o) => o.futura && o.status !== "CANCELADA" && o.status !== "CONCLUIDA").slice(0, 5);
  const atrasadas = os.filter((o) => o.atrasada);
  const hoje = hojeISO();
  const pz = prazoDaObra(projeto, hoje);
  const pend = pendenciasDaObra(projeto);
  const { pode } = usePermissoes();
  // Recalcular o custo da mão de obra: Projetos › Editar e Ver custo e margem e Financeiro › Custo de pessoal (o servidor confere de novo)
  // (Loja de Módulos: com o Custo de pessoal desligado, o botão some — a mão de obra congelada fica como está)
  const temFolha = useModulos().tem("folha");
  const podeRecalcular = projeto.ativo && temFolha && pode("projetos", "editar") && pode("projetos", "verCusto") && pode("financeiro", "folha");
  const motivoVisivel = (projeto.situacao === "PAUSADO" || projeto.situacao === "CANCELADO") && projeto.situacaoMotivo;
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4" data-resumo>
      {/* O-5 (PR D): a sugestão de contrato ou PMOC para os equipamentos instalados */}
      {sugestao}
      {/* O que acontece hoje, antes dos números da obra */}
      {hojeNaObra && projeto.ativo && SITUACOES_COM_ANDAMENTO.includes(projeto.situacao) && (projeto.etapas.length > 0 || hojeNaObra.visitas.length > 0) && (
        <HojeNaObraCartao hoje={hoje} dados={hojeNaObra} etapas={projeto.etapas} irPara={irPara} className="lg:col-span-3" />
      )}
      {resultado && <ResultadoPrevistoCartao resultado={resultado} className="lg:col-span-3" onAbrirCusto={() => irPara("custo")} />}
      {/* O-3 (PR B): o custo real, só quando a obra tem custo previsto ou algum custo lançado (caminho curto) */}
      {avisosCusto && <AvisosCustoCartao avisos={avisosCusto} className="lg:col-span-3" />}
      {/* O-3 (PR C): o orçado × realizado por grupo e as margens, quando já há custo real ou comprometido */}
      {comparacao && resultado?.temCusto && (comparacao.total.realizado > 0 || comparacao.total.comprometido > 0) && (
        <OrcadoRealizadoCartao c={comparacao} className="lg:col-span-3" onAbrirCusto={() => irPara("custo")} />
      )}
      {custoReal && (resultado?.temCusto || custoReal.total > 0) && <CustoRealCartao custo={custoReal} className="lg:col-span-3" projetoId={projeto.id} podeRecalcular={podeRecalcular} />}
      {medicoes && <MedicoesResumo m={medicoes} onAbrir={() => irPara("medicoes")} />}
      <section className="card p-4 space-y-3" data-bloco-avanco>
        <h2 className="text-sm font-semibold text-ink">Avanço físico</h2>
        <BarraAvanco percentual={projeto.avanco} esperado={SITUACOES_COM_ANDAMENTO.includes(projeto.situacao) ? pz.avancoEsperado : null} />
        <p className="text-xs text-ink-muted" data-origem-avanco>
          {projeto.avancoEhManual ? `Ajustado à mão${projeto.avancoManualMotivo ? `: ${projeto.avancoManualMotivo}` : ""}` : "Calculado pelas etapas"}
          {pz.avancoEsperado !== null && SITUACOES_COM_ANDAMENTO.includes(projeto.situacao) && ` · esperado hoje ${textoPercentual(pz.avancoEsperado)}`}
        </p>
      </section>
      <section className="card p-4 space-y-2" data-bloco-prazo>
        <h2 className="text-sm font-semibold text-ink">Prazo</h2>
        <p className={pz.estado === "ATRASADA" ? "text-lg font-semibold text-atrasado-texto" : "text-lg font-semibold text-ink"} data-prazo={pz.estado}>{textoPrazo(pz, projeto.dataFim)}</p>
        {pz.diasPrevistos !== null && (
          <p className="text-xs text-ink-muted" data-dias>{pz.diasDecorridos} de {pz.diasPrevistos} dias decorridos</p>
        )}
        {projeto.aditivos.aprovados > 0 && projeto.aditivos.prazoOriginal !== projeto.dataFim && (
          <p className="text-xs text-ink-muted" data-prazo-original>Prazo original {dataBR(projeto.aditivos.prazoOriginal)} · vigente {dataBR(projeto.dataFim)}</p>
        )}
      </section>
      <section className="card p-4 space-y-2" data-bloco-pendencias>
        {/* PRJ-07: "Pendências" fica só para a lista da Entrega; aqui é o que falta no cadastro da obra */}
        <h2 className="text-sm font-semibold text-ink">Cadastro a completar</h2>
        {pend.length ? (
          <ul className="space-y-1">
            {pend.map((t) => (
              <li key={t} className="text-sm text-atencao-texto">
                {t.includes("etapa") || t.includes("pesos") ? <button type="button" className="text-left hover:underline" onClick={() => irPara("etapas")}>{t}</button> : t}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-ink-muted" data-sem-pendencias>Cadastro completo</p>}
      </section>
      <section className="card p-4 lg:col-span-2 space-y-2" data-bloco-proximas>
        <h2 className="text-sm font-semibold text-ink">Próximas OS</h2>
        {proximas.length ? (
          <ul className="divide-y divide-surface-border">
            {proximas.map((o) => (
              <li key={o.vinculoId} className="py-1.5 flex items-center gap-2 text-sm min-w-0">
                <Link href={`/ordens/${o.osId}`} className="font-semibold text-acento hover:underline tabular-nums shrink-0">{o.numero}</Link>
                <span className="text-ink-muted tabular-nums shrink-0">{dataBR(o.dia)}</span>
                <span className="text-ink truncate">{o.etapa ?? "Sem etapa"}</span>
              </li>
            ))}
          </ul>
        ) : <PrimeiraVez compacto frase="Nenhuma OS agendada." data-sem-proximas />}
      </section>
      <section className="card p-4 space-y-2" data-bloco-atrasadas>
        <h2 className="text-sm font-semibold text-ink">OS atrasadas</h2>
        {atrasadas.length ? (
          <>
            <p className="text-lg font-semibold text-atrasado-texto" data-os-atrasadas>{atrasadas.length}</p>
            <ul className="text-sm space-y-0.5">{atrasadas.slice(0, 5).map((o) => <li key={o.vinculoId}><Link href={`/ordens/${o.osId}`} className="text-acento hover:underline tabular-nums">{o.numero}</Link> <span className="text-ink-muted">{dataBR(o.dia)}</span></li>)}</ul>
            {atrasadas.length > 5 && <button type="button" className="text-xs text-acento hover:underline" onClick={() => irPara("os")}>Ver todas</button>}
          </>
        ) : <PrimeiraVez compacto frase="Nenhuma atrasada." data-sem-atrasadas />}
      </section>
      <section className="card p-4 lg:col-span-3">
        {motivoVisivel && (
          <p className="mb-3 text-sm text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2" data-motivo-situacao>
            {LABEL_SITUACAO[projeto.situacao]}{projeto.situacaoEm ? ` em ${dataBR(projeto.situacaoEm)}` : ""}: {projeto.situacaoMotivo}
          </p>
        )}
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Dado rotulo="Cliente" atributo="cliente">{projeto.clienteNome}</Dado>
          <Dado rotulo="Local" atributo="local">{projeto.unidadeNome ? <>{projeto.unidadeNome}{projeto.unidadeEndereco && <span className="block text-xs text-ink-muted">{projeto.unidadeEndereco}</span>}</> : "—"}</Dado>
          <Dado rotulo="Responsável" atributo="responsavel">{projeto.responsavelNome ?? "—"}</Dado>
          <Dado rotulo="Período previsto" atributo="periodo">{projeto.dataInicio || projeto.dataFim ? `${dataBR(projeto.dataInicio)} a ${dataBR(projeto.dataFim)}` : "—"}</Dado>
          <Dado rotulo="Início real" atributo="inicio-real">{dataBR(projeto.dataInicioReal)}</Dado>
          <Dado rotulo="Entrega" atributo="entrega">{dataBR(projeto.dataEntrega)}</Dado>
          <Dado rotulo={projeto.aditivos.aprovados ? "Valor original" : "Valor fechado"} atributo="valor">{projeto.valorFechado === null ? "—" : formatarMoeda(projeto.valorFechado)}</Dado>
          {projeto.aditivos.aprovados > 0 && (
            <Dado rotulo="Valor vigente" atributo="valor-vigente">
              {projeto.aditivos.valorVigente === null ? "—" : formatarMoeda(projeto.aditivos.valorVigente)}
              <span className="block text-xs text-ink-muted">{projeto.aditivos.aprovados} {projeto.aditivos.aprovados === 1 ? "aditivo" : "aditivos"}: {projeto.aditivos.valor < 0 ? "−" : "+"}{formatarMoeda(Math.abs(projeto.aditivos.valor))}</span>
            </Dado>
          )}
        </dl>
        {projeto.descricao && <p className="mt-4 text-sm text-ink whitespace-pre-line break-words" data-descricao>{projeto.descricao}</p>}
      </section>
    </div>
  );
}

/* ───────── Histórico ───────── */

function Historico({ projeto }: { projeto: Projeto }) {
  const { visiveis, rodape } = useAosPoucos(projeto.historico);
  if (!projeto.historico.length) return <PrimeiraVez compacto frase="Nenhum registro." data-historico-vazio />;
  return (
    <ol className="card divide-y divide-surface-border" data-historico>
      {visiveis.map((h) => (
        <li key={h.id} className="p-3 sm:p-4 space-y-0.5" data-historico-acao={h.acao}>
          <p className="text-sm text-ink"><span className="font-semibold">{labelAcao(h.acao)}</span>{h.detalhes && <span className="text-ink-muted"> — {h.detalhes}</span>}</p>
          <p className="text-xs text-ink-muted">{h.usuarioNome} · {new Date(h.criadoEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}</p>
        </li>
      ))}
      {rodape && projeto.historico.length > visiveis.length && <li>{rodape}</li>}
    </ol>
  );
}

/* ───────── situação e avanço ───────── */

function MudarSituacao({ projeto, para, onFechar, aoMudar }: { projeto: Projeto; para: Situacao; onFechar: () => void; aoMudar?: (para: Situacao, motivo: string) => void }) {
  const router = useRouter();
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const erros = useErrosDoFormulario();
  const pedeMotivo = SITUACOES_COM_MOTIVO.includes(para);
  const titulo = `${rotuloTransicao(projeto.situacao, para)}?`;
  // D-22: cancelar a obra pergunta, com a caixa marcada, se as OS futuras não iniciadas saem da agenda
  const encerra = para === "CANCELADO" || para === "ENTREGUE";
  const nFuturas = useContagemFuturas(encerra ? urlFuturasDaObra(projeto.id) : null);
  const [cancelarOs, setCancelarOs] = useState(true);
  // As contas da obra não saem com ela: quem cancela sabe antes
  const nContas = useContagemFuturas(para === "CANCELADO" ? `/api/projetos/${projeto.id}/situacao` : null, "contas");

  async function confirmar() {
    if (pedeMotivo && !erros.validar(motivo.trim() ? {} : { motivo: MSG_MOTIVO_OBRIGATORIO })) return;
    setSalvando(true);
    try {
      const res = await fetch(`/api/projetos/${projeto.id}/situacao`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ situacao: para, motivo: motivo.trim() || null }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { erros.erroDaApi(d ?? {}, "Não foi possível mudar a situação. Tente de novo."); return; }
      if (encerra && nFuturas && cancelarOs) {
        const rotulo = para === "CANCELADO" ? "cancelada" : "entregue";
        const r = await cancelarFuturasDaObra(projeto.id, `Obra ${projeto.numero} ${rotulo}${motivo.trim() ? `: ${motivo.trim()}` : "."}`);
        toast(`Obra ${rotulo}. ${r.texto}`, r.ok ? "sucesso" : "erro");
      } else toast(`Obra ${LABEL_SITUACAO[para].toLowerCase()}.`);
      onFechar(); router.refresh();
      aoMudar?.(para, motivo.trim());
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo={titulo} tamanho="sm">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-4" data-mudar-situacao={para}>
          {erros.temErros && <ResumoDeErros />}
          <p className="text-sm text-ink">{LABEL_SITUACAO[projeto.situacao]} → <strong>{LABEL_SITUACAO[para]}</strong></p>
          {!!nContas && <AvisosImpacto avisos={[avisoContasDaObra(nContas)]} />}
          <FormField label="Motivo" required={pedeMotivo} name="motivo">
            <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} maxLength={1000} placeholder={pedeMotivo ? "" : "Opcional"} data-motivo-situacao-campo />
          </FormField>
          <CaixaOsFuturas id={para === "CANCELADO" ? "cancelar-obra" : "entregar-obra"} n={nFuturas} marcado={cancelarOs} onChange={setCancelarOs} texto={textoCancelarFuturas} detalhe="Saem da Agenda, do app e do portal." />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Voltar</Button>
            <Button variant={para === "CANCELADO" ? "danger" : "primary"} onClick={confirmar} loading={salvando} data-confirmar-situacao>{rotuloTransicao(projeto.situacao, para)}</Button>
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}

function AjustarAvanco({ projeto, onFechar }: { projeto: Projeto; onFechar: () => void }) {
  const router = useRouter();
  const [valor, setValor] = useState(projeto.avancoManual === null ? "" : String(projeto.avancoManual).replace(".", ","));
  const [motivo, setMotivo] = useState(projeto.avancoManualMotivo ?? "");
  const [salvando, setSalvando] = useState(false);
  const erros = useErrosDoFormulario();

  async function salvar(voltarAoCalculado = false) {
    const n = voltarAoCalculado || !valor.trim() ? null : numeroDigitado(valor);
    const faltando: ErrosDeCampo = {};
    if (!voltarAoCalculado && valor.trim() && (n === null || n < 0 || n > 100)) faltando.avancoManual = MSG_AVANCO;
    if (n !== null && !motivo.trim()) faltando.motivo = MSG_MOTIVO_AVANCO;
    if (!erros.validar(faltando)) return;
    setSalvando(true);
    try {
      const res = await fetch(`/api/projetos/${projeto.id}/avanco`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ avancoManual: n, motivo: motivo.trim() || null }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { erros.erroDaApi(d ?? {}, "Não foi possível ajustar o avanço. Tente de novo."); return; }
      toast(n === null ? "Avanço calculado pelas etapas." : "Avanço ajustado.");
      onFechar(); router.refresh();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Ajustar avanço da obra" tamanho="sm">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-4" data-ajustar-avanco>
          {erros.temErros && <ResumoDeErros />}
          <FormField label="Avanço (%)" name="avancoManual" hint={`Calculado pelas etapas: ${textoPercentual(projeto.avancoCalculado)}. Vazio volta ao calculado.`}>
            <Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value.replace(/[^\d.,]/g, ""))} placeholder="0 a 100" className="max-w-[140px]" data-campo-avanco />
          </FormField>
          <FormField label="Motivo" required={!!valor.trim()} name="motivo">
            <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500} data-campo-motivo-avanco />
          </FormField>
          <div className="flex flex-wrap justify-end gap-2">
            {projeto.avancoManual !== null && <Button variant="ghost" onClick={() => salvar(true)} disabled={salvando} data-voltar-calculado>Voltar ao calculado</Button>}
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button onClick={() => salvar()} loading={salvando} data-salvar-avanco>Salvar</Button>
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}
