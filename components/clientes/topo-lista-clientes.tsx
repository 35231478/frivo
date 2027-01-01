"use client";

import { useEffect, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { CadastrosRepetidos } from "@/components/clientes/cadastros-repetidos";
import { Copy, FileCode, FileSpreadsheet, FileText, FileUp, Map as IconeMapa, Printer, Sheet, Upload } from "lucide-react";
import { LABELS_SEGMENTO } from "@/lib/utils";
import { InputData } from "@/components/ui/input-data";
import { Modal } from "@/components/ui/modal";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { FiltroBusca, FiltroTextoUrl, inputFiltro, type FiltroDef } from "@/components/listagem/barra-filtros";
import { UFS } from "@/lib/admissao/admissao";
import { ABAS_PERFIL, PARAM_SITUACAO, hrefNovoCadastro, situacaoDaLista, type AbaPerfil, type SituacaoCadastro } from "@/lib/clientes/perfis";
import { cn, formatarData } from "@/lib/utils";
import { BuscaUrl, useListaUrl } from "@/components/listagem/lista-url";
import { GavetaImportacao } from "@/components/importacao/gaveta-importacao";
import { BotaoNovo, BotoesTopo, CabecalhoLista, MaisAcoes, acoesDosBotoes, type AcaoLista, type BotaoDoTopo } from "@/components/listagem/cabecalho-lista";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { FaixaQuantidade } from "@/components/listagem/faixa-quantidade";
import { FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { MaisFiltros } from "@/components/listagem/mais-filtros";
import { LinhaPesquisa } from "@/components/listagem/linha-pesquisa";
import { FiltroMarcadores, nomesEscolhidos } from "@/components/listagem/marcadores-lista";
import { PERMISSOES_EXPORTACAO } from "@/lib/importacao/permissoes-exportacao";
import type { MapaDeClientes } from "@/lib/clientes/mapa";
import { ErroAoCarregar } from "@/components/ui/sem-dado";
import { etiquetaDeOpcao } from "@/lib/listagem/etiqueta-filtro";

const MapaClientesLeaflet = dynamic(() => import("@/components/clientes/mapa-clientes-leaflet").then((m) => m.MapaClientesLeaflet), {
  ssr: false, loading: () => <p className="p-6 text-sm text-ink-muted">Carregando o mapa…</p>,
});

/** ?status= dos links antigos (status financeiro): o filtro Situação financeira mostra e tira junto */
const ROTULO_STATUS_FINANCEIRO: Record<string, string> = { INADIMPLENTE: "Só inadimplentes", ADIMPLENTE: "Adimplentes", SEM_HISTORICO: "Sem histórico" };

const TIPO_PESSOA: Record<string, string> = { JURIDICA: "Pessoa jurídica", FISICA: "Pessoa física", ESTRANGEIRA: "Estrangeira" };
const FORMATOS = [["xlsx", "XLSX (Excel)", FileSpreadsheet], ["csv", "CSV", FileText], ["xml", "XML", FileCode]] as const;

const DICA_SITUACAO = "Ativo aparece nos campos de escolher. Inativo sai deles, com o histórico guardado.";

/**
 * O alto da lista de clientes e fornecedores, na ordem do Conta Azul (pedido do Edione, 23/12): Importar, Imprimir,
 * Exportar e Novo cadastro na linha do título (no celular vão para o Mais ações, com o Mapa); as abas do tipo com
 * Pesquisar e Mais filtros; os filtros aplicados e a faixa Ativo, Inativo e Todos com a contagem. Colunas fica na barra
 * da tabela; sem Atualizar (a lista se relê sozinha).
 * "Customizados" do Field não tem par no Frivo (não há cadastro de campos customizados): fica escrito em
 * docs/os-field/cliques-cadastros.md.
 */
export function TopoListaClientes({ podeCriar, marcadores = [], total, aba = "clientes", abas = [], podeNovoCadastro = podeCriar, podeMapa = true, situacoes, lugares = { cidades: [], paises: [] }, children }: {
  podeCriar: boolean; marcadores?: { value: string; label: string; cor: string }[]; total: number;
  /** Tela única (22/12): a aba aberta e as que a pessoa vê, com a contagem de cada uma */
  aba?: AbaPerfil; abas?: { id: AbaPerfil; n: number }[];
  /** "Novo cadastro" aparece para quem cria cliente ou grava fornecedor */
  podeNovoCadastro?: boolean;
  /** "Ver no mapa" é de quem vê clientes */
  podeMapa?: boolean;
  /** A contagem de cada situação, com a aba e os filtros de agora */
  situacoes: { ativo: number; inativo: number };
  /** As cidades e os países que a empresa usa (opções do Mais filtros) */
  lugares?: { cidades: string[]; paises: string[] };
  /** A tabela da lista: fica no mesmo painel da faixa Ativo, Inativo e Todos */
  children?: ReactNode;
}) {
  const { navegar, limpar, pendente } = useListaUrl();
  const sp = useSearchParams();
  const { pode } = usePermissoes();
  const [mapaAberto, setMapaAberto] = useState(false);
  const [repetidos, setRepetidos] = useState(false);
  const [importando, setImportando] = useState(false);
  const [importandoNota, setImportandoNota] = useState(false);
  // ?importar=1 (Primeiros passos): a importação já aberta; recarregar não abre de novo
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("importar") !== "1") return;
    url.searchParams.delete("importar");
    window.history.replaceState(window.history.state, "", url);
    setImportando(true);
  }, []);
  // Na aba Fornecedores, a planilha é a dos fornecedores (com quem também é cliente)
  const exporta = aba === "fornecedores" ? "fornecedores" : "clientes";
  const podeExportar = (PERMISSOES_EXPORTACAO[exporta] ?? []).some(([m, a]) => pode(m, a));

  const opcao = (param: string, valor: string, rotulo: string) => (
    <label className="flex items-center gap-2 text-sm text-ink cursor-pointer">
      <input type="checkbox" className="accent-primary-600" checked={sp.get(param) === valor} onChange={(e) => navegar({ [param]: e.target.checked ? valor : null })} />
      {rotulo}
    </label>
  );
  const valor = (param: string) => sp.get(param) ?? "";
  const escolha = (id: string, label: string, opcoes: { value: string; label: string }[], vazio: string): FiltroDef => ({
    id, label, params: [id], etiqueta: () => `${label}: ${opcoes.find((o) => o.value === valor(id))?.label ?? valor(id)}`,
    render: () => <FiltroBusca param={id} rotulo={label} vazio={vazio} valor={valor(id)} opcoes={opcoes} onChange={(v) => navegar({ [id]: v || null })} />,
  });
  const digitado = (id: string, label: string): FiltroDef => ({
    id, label, params: [id], etiqueta: () => `${label}: ${valor(id)}`, render: () => <FiltroTextoUrl param={id} navegar={navegar} rotulo={label} />,
  });
  const iguais = (l: readonly string[]) => l.map((v) => ({ value: v, label: v }));
  const dia = (param: string, rotulo: string) => (
    <span data-filtro={param}><InputData value={valor(param)} aria-label={rotulo} className="w-36" onChange={(v) => navegar({ [param]: v || null })} /></span>
  );
  // Os filtros de cadastro do Conta Azul, depois dos que já existiam
  const doCadastro: FiltroDef[] = [
    escolha("cidade", "Cidade", iguais(lugares.cidades), "Todas as cidades"),
    escolha("uf", "UF", iguais(UFS), "Todas as UFs"),
    escolha("pais", "País", iguais(lugares.paises), "Todos os países"),
    {
      id: "pessoa", label: "Tipo de pessoa", params: ["pessoa"], etiqueta: () => TIPO_PESSOA[valor("pessoa")] ?? "Tipo de pessoa",
      render: () => (
        <select value={valor("pessoa")} onChange={(e) => navegar({ pessoa: e.target.value || null })} aria-label="Tipo de pessoa" data-filtro="pessoa" className={inputFiltro(valor("pessoa"))}>
          <option value="">Todos os tipos</option>
          {Object.entries(TIPO_PESSOA).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      ),
    },
    digitado("codigo", "Código"),
    digitado("ie", "Inscrição estadual"),
    digitado("im", "Inscrição municipal"),
    {
      id: "cadastro", label: "Data do cadastro", params: ["cadastroDe", "cadastroAte"],
      etiqueta: () => ["Cadastro", valor("cadastroDe") && `de ${formatarData(valor("cadastroDe"))}`, valor("cadastroAte") && `até ${formatarData(valor("cadastroAte"))}`].filter(Boolean).join(" "),
      render: () => <div className="flex items-center gap-2">{dia("cadastroDe", "Cadastrado de")}<span className="text-xs text-ink-muted">até</span>{dia("cadastroAte", "Cadastrado até")}</div>,
    },
  ];
  const segmento = sp.get("segmento") ?? "";
  const marcadorId = sp.get("marcadorId") ?? "";
  const filtros: FiltroDef[] = [
    {
      id: "segmento", label: "Segmento", params: ["segmento"], etiqueta: () => etiquetaDeOpcao("Segmento", segmento, LABELS_SEGMENTO),
      render: () => (
        <select value={segmento} onChange={(e) => navegar({ segmento: e.target.value || null })} aria-label="Segmento"
          className="w-full h-9 rounded-lg border border-surface-border bg-white px-2 text-sm">
          <option value="">Todos os segmentos</option>
          {Object.entries(LABELS_SEGMENTO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      ),
    },
    // Os marcadores do cliente (a mesma lista da OS e do orçamento); sem nenhum cadastrado, o filtro não aparece
    ...(marcadores.length || marcadorId ? [{
      id: "marcadorId", label: "Marcador", params: ["marcadorId"], largo: true, etiqueta: () => `Marcador: ${nomesEscolhidos(marcadores, marcadorId)}`,
      render: () => <FiltroMarcadores opcoes={marcadores} valor={marcadorId} onChange={(v) => navegar({ marcadorId: v })} />,
    } satisfies FiltroDef] : []),
    // O link antigo por nome (?etiqueta=): aparece só para dar para tirar
    ...(sp.get("etiqueta") ? [{ id: "etiqueta", label: "Marcador", params: ["etiqueta"], etiqueta: () => `Marcador: ${sp.get("etiqueta")}`, render: () => <span className="text-sm text-ink-muted">{sp.get("etiqueta")}</span> } satisfies FiltroDef] : []),
    {
      id: "inadimplentes", label: "Situação financeira", params: ["inadimplentes", "status"],
      etiqueta: () => (sp.get("inadimplentes") === "1" ? "Só inadimplentes" : ROTULO_STATUS_FINANCEIRO[sp.get("status") ?? ""] ?? "Situação financeira"),
      render: () => opcao("inadimplentes", "1", "Só inadimplentes (parcela vencida em aberto)"),
    },
    {
      id: "pendencia", label: "Pendência", params: ["pendencia"], etiqueta: () => "Com pendência",
      render: () => opcao("pendencia", "1", "Com contrato em vigor, OS em aberto ou conta vencida"),
    },
    ...doCadastro,
    // Só pelo link das Pendências: aparece para dar para tirar
    ...(sp.get("relatorio") ? [{ id: "relatorio", label: "Relatório", params: ["relatorio"], etiqueta: () => "Sem contato para receber relatório", render: () => <span className="text-sm text-ink-muted">Sem contato para receber relatório</span> } satisfies FiltroDef] : []),
  ];

  const importar: AcaoLista[] = [
    ...(podeCriar ? [{ id: "importar", rotulo: "Importar planilha", icone: FileUp, onClick: () => setImportando(true), dados: { "data-importar": "clientes" } } satisfies AcaoLista] : []),
    // Como o "Importar ▾ Por nota fiscal de venda" do Conta Azul: os destinatários das NF-e de venda viram clientes
    // (a mesma importação, com prévia e desfazer)
    ...(podeCriar ? [{ id: "importar-xml", rotulo: "Importar por nota fiscal de venda", icone: FileCode, onClick: () => setImportandoNota(true), dados: { "data-importar-xml": "clientes" } } satisfies AcaoLista] : []),
  ];
  const botoes: BotaoDoTopo[] = [
    ...(importar.length ? [{ id: "importar", rotulo: "Importar", icone: Upload, opcoes: importar } satisfies BotaoDoTopo] : []),
    { id: "imprimir", rotulo: "Imprimir", icone: Printer, onClick: () => window.setTimeout(() => window.print(), 0) },
    ...(podeExportar ? [{ id: "exportar", rotulo: "Exportar", icone: Sheet, opcoes: FORMATOS.map(([formato, rotulo, icone]) => ({
      id: `exportar-${formato}`, rotulo: `Exportar em ${rotulo}`, icone, href: `/api/importacao/${exporta}/exportar${formato === "xlsx" ? "" : `?formato=${formato}`}`, download: true,
      dados: { "data-exportar-cadastros": formato },
    })) } satisfies BotaoDoTopo] : []),
  ];
  const maisAcoes: AcaoLista[] = [
    ...(pode("clientes", "visualizar") ? [{ id: "repetidos", rotulo: "Cadastros repetidos", icone: Copy, onClick: () => setRepetidos(true), dados: { "data-cadastros-repetidos": "" } } satisfies AcaoLista] : []),
    // O mapa pede Clientes no servidor: quem vê só fornecedores não o abre
    ...(podeMapa ? [{ id: "mapa", rotulo: "Ver no mapa", icone: IconeMapa, onClick: () => setMapaAberto(true), dados: { "data-mapa-clientes": "" } } satisfies AcaoLista] : []),
  ];

  return (
    <>
      <CabecalhoLista
        titulo="Clientes e fornecedores" tituloCurto="Clientes" total={total} carregando={pendente}
        filtros={<BotoesTopo botoes={botoes} />}
        maisAcoes={<MaisAcoes acoes={maisAcoes} soCelular={acoesDosBotoes(botoes)} />}
        novo={podeNovoCadastro ? <BotaoNovo rotulo="Novo cadastro" href={hrefNovoCadastro(aba)} dados={{ "data-novo-cliente": "" }} /> : null}
      />
      <PainelDaLista>
      {/* Como no Conta Azul, os filtros ficam dentro do painel, numa linha só: o perfil, a pesquisa e Mais filtros */}
      <div className="max-lg:p-3 space-y-2 print:hidden">
        <div className="lg:flex lg:items-end lg:gap-4 max-lg:space-y-3">
          {abas.length > 1 && <AbasPerfil aba={aba} abas={abas} onTrocar={(id) => navegar({ perfil: id === "clientes" ? null : id, pagina: null })} />}
          <div className="min-w-0 flex-1" data-pesquisa-clientes>
            {/* No celular, o campo já diz Pesquisar: o rótulo fica para o leitor de tela */}
            <LinhaPesquisa className="max-sm:[&_[data-busca-caixa]>span:first-child]:sr-only" busca={<BuscaUrl lista="clientes" placeholder="Pesquisar" rotulo="Pesquisar por nome, fantasia ou CPF/CNPJ" />}
              maisFiltros={<MaisFiltros filtros={filtros} navegar={navegar} />} />
          </div>
        </div>
        <FiltrosAplicados comMenu filtros={filtros} navegar={navegar} onLimpar={limpar} />
      </div>
      <FaixaQuantidade rotuloAcessivel="Situação dos cadastros" ativa={situacaoDaLista(sp.get("inativos"))}
        onEscolher={(id) => navegar({ inativos: PARAM_SITUACAO[id as SituacaoCadastro], pagina: null })}
        partes={[
          { id: "ativo", rotulo: "Ativo", q: situacoes.ativo, cor: "text-ok-texto", dica: DICA_SITUACAO },
          { id: "inativo", rotulo: "Inativo", q: situacoes.inativo, cor: "text-ink-muted" },
          { id: "todos", rotulo: "Todos", q: situacoes.ativo + situacoes.inativo, cor: "text-acento" },
        ]} />
      {children}
      </PainelDaLista>
      {podeCriar && <GavetaImportacao entidade="clientes" aberto={importando} onFechar={() => setImportando(false)} />}
      {podeCriar && <GavetaImportacao entidade="clientes" pelaNota aberto={importandoNota} onFechar={() => setImportandoNota(false)} />}
      {repetidos && <CadastrosRepetidos onFechar={() => setRepetidos(false)} />}
      <MapaClientes aberto={mapaAberto} onFechar={() => setMapaAberto(false)} consulta={sp.toString()} />
    </>
  );
}

/** A janela do Mapa: os locais (com coordenada) dos clientes que a lista mostra agora, com os mesmos filtros */
function MapaClientes({ aberto, onFechar, consulta }: { aberto: boolean; onFechar: () => void; consulta: string }) {
  const [dados, setDados] = useState<MapaDeClientes | null>(null);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    if (!aberto) return;
    let vivo = true;
    setDados(null); setErro(false);
    fetch(`/api/clientes/mapa?${consulta}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then((j: MapaDeClientes) => { if (vivo) setDados(j); })
      .catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [aberto, consulta, tentativa]);
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Mapa dos clientes" tamanho="xl">
      <div className="space-y-2" data-janela-mapa-clientes>
        {erro && <ErroAoCarregar oque="o mapa" onTentar={() => setTentativa((n) => n + 1)} />}
        {!erro && !dados && <p className="text-sm text-ink-muted">Carregando os locais…</p>}
        {dados && (
          <>
            <p className="text-xs text-ink-muted" data-resumo-mapa>
              {dados.pontos.length === 1 ? "1 local" : `${dados.pontos.length} locais`} no mapa
              {dados.semCoordenada > 0 && ` · ${dados.semCoordenada === 1 ? "1 cliente sem" : `${dados.semCoordenada} clientes sem`} local com coordenada (fora do mapa)`}
            </p>
            <div className="h-[60vh] rounded-lg overflow-hidden border border-surface-border">
              <MapaClientesLeaflet pontos={dados.pontos} />
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

/** Todos, Clientes e Fornecedores, com a contagem de cada um. No computador, na linha da pesquisa; no celular, acima dela */
function AbasPerfil({ aba, abas, onTrocar }: { aba: AbaPerfil; abas: { id: AbaPerfil; n: number }[]; onTrocar: (id: AbaPerfil) => void }) {
  return (
    <div role="tablist" aria-label="Perfil" className="flex shrink-0 border-b border-surface-border overflow-x-auto max-lg:-mx-3 max-lg:-mt-3 max-lg:px-3" data-abas-perfil>
      {abas.map((a) => {
        const ativa = a.id === aba;
        return (
          <button key={a.id} type="button" role="tab" aria-selected={ativa} onClick={() => !ativa && onTrocar(a.id)} data-aba-perfil={a.id}
            className={cn("flex-1 sm:flex-none min-h-[44px] px-4 border-b-2 -mb-px text-sm font-medium whitespace-nowrap transition-colors",
              ativa ? "border-acento text-acento" : "border-transparent text-ink-muted hover:text-ink")}>
            {ABAS_PERFIL[a.id]} <span className={cn("ml-1 tabular-nums text-xs", ativa ? "text-acento" : "text-ink-subtle")} data-contagem-aba>{a.n.toLocaleString("pt-BR")}</span>
          </button>
        );
      })}
    </div>
  );
}
