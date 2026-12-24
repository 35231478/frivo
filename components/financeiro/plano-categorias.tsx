"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Download, FileUp, Pencil, Plus, RotateCcw, Settings2, Sparkles, Tag, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AcoesDaPagina } from "@/components/ui/acoes-da-pagina";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import { Drawer } from "@/components/ui/drawer";
import { BuscaSelect } from "@/components/ui/busca-select";
import { AbasEmBloco } from "@/components/listagem/abas-em-bloco";
import { AbasSituacao } from "@/components/listagem/abas-situacao";
import { CampoBusca } from "@/components/listagem/listagem-ui";
import { CaixaPesquisa } from "@/components/listagem/linha-pesquisa";
import { Dica } from "@/components/ui/dica";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { confirmar, toast } from "@/components/ui/avisos";
import { CadastroRapidoModal, usePodeCriar } from "@/components/ui/select-cadastro-rapido";
import { permissaoCriarCadastro, permissaoEditarCadastro } from "@/components/cadastros/seletor-cadastro";
import { ConfigurarCategoriasPadrao } from "@/components/financeiro/categorias-padrao";
import { BaixarPlanilha } from "@/components/importacao/baixar-planilha";
import { GavetaImportacao, ImportarPlanilha } from "@/components/importacao/importar-planilha";
import { ExcluirCategoriaEmUso } from "@/components/financeiro/excluir-categoria";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { CADASTROS } from "@/lib/cadastros/registro";
import { PERMISSOES_EXPORTACAO } from "@/lib/importacao/entidades";
import { corDado } from "@/lib/ui/tokens";
import { cn } from "@/lib/utils";
import {
  aClassificar, arvoreDoTipo, contagemSituacao, deTipo, grupoPadraoDoNome, partesDoUso, ROTULO_SUGESTAO, ROTULO_TIPO, rotuloGrupo, sugestaoDeUso,
  type CategoriaPlano, type SituacaoCategoria, type TipoCategoria, type UsoCategoria,
} from "@/lib/financeiro/plano-categorias";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

type Item = CategoriaPlano & { cor: string; ativo: boolean };
type Aba = TipoCategoria | "CLASSIFICAR";

interface Formulario {
  id?: string;
  tipo: TipoCategoria;
  grupo: boolean;
  nome: string;
  codigo: string;
  grupoId: string;
  cor: string;
}

const DEF = CADASTROS["categorias-financeiras"];

/** As mesmas abas de situação das outras listas de Configurações */
const SITUACOES: readonly { id: SituacaoCategoria; label: string }[] = [
  { id: "ativas", label: "Ativas" }, { id: "inativas", label: "Inativas" }, { id: "todas", label: "Todas" },
];

const pl = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const textoUso = (u?: UsoCategoria) => (u && partesDoUso(u).join(" · ")) || "Sem uso";

/**
 * Categorias financeiras (Contas a receber, PR 2; proposta 1.5): o plano de receita e o de despesa, com grupos
 * numerados e categorias dentro, com as ações da tela de lá (Cadastrar ▾, Configurar categorias padrão, [+] e
 * editar no grupo, editar e excluir na categoria). Os grupos abrem fechados. Excluir a categoria em uso pede a nova e
 * leva os lançamentos para ela (components/financeiro/excluir-categoria.tsx). A barra segue a das outras listas de Configurações: abas
 * Ativas / Inativas / Todas com o número, a busca (atalho "/") e os botões à direita, com o principal por último;
 * embaixo, coladas na tabela, as abas de receita e de despesa. A aba "A classificar" é do Frivo: as categorias de antes do plano
 * esperam ali, com a sugestão pelo uso, até alguém aplicar.
 */
export function PlanoCategorias({ abrirPadrao = false, noTopo }: {
  abrirPadrao?: boolean;
  /** Os botões na linha do título da página (components/ui/acoes-da-pagina); em Configurações, na barra da lista */
  noTopo?: boolean;
} = {}) {
  const [itens, setItens] = useState<Item[]>([]);
  const [uso, setUso] = useState<Record<string, UsoCategoria>>({});
  // As categorias já usadas: o Excluir pede a nova categoria
  const [usadas, setUsadas] = useState<Set<string>>(new Set());
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [aba, setAba] = useState<Aba>("RECEITA");
  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState<SituacaoCategoria>("ativas");
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [emUso, setEmUso] = useState<Item | null>(null);
  const [form, setForm] = useState<Formulario | null>(null);
  const [padraoAberto, setPadraoAberto] = useState(abrirPadrao);
  const [criandoPlano, setCriandoPlano] = useState(false);

  const [importando, setImportando] = useState(false);
  const podeCriar = usePodeCriar(permissaoCriarCadastro(DEF));
  const { pode } = usePermissoes();
  const reqBaixar = PERMISSOES_EXPORTACAO["categorias-financeiras"];
  const podeBaixar = !reqBaixar || reqBaixar.some(([m, a]) => pode(m, a));
  const podeEditar = usePodeCriar(permissaoEditarCadastro(DEF));

  const carregar = useCallback(async () => {
    setErro("");
    try {
      const r = await fetch("/api/categorias-financeiras/plano", { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok || !Array.isArray(d?.itens)) { setErro(d?.erro ?? "Não foi possível carregar as categorias. Tente de novo."); return; }
      setItens(d.itens);
      setUso(d.uso ?? {});
      setUsadas(new Set(Array.isArray(d.usadas) ? d.usadas : []));
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setCarregando(false); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const pendentes = useMemo(() => aClassificar(itens), [itens]);
  const temGrupo = itens.some((c) => c.grupo);
  // Sem nada a classificar, a aba some; quem estava nela volta para Receita
  useEffect(() => { if (aba === "CLASSIFICAR" && !carregando && !pendentes.length) setAba("RECEITA"); }, [aba, carregando, pendentes.length]);

  const criarPlano = async () => {
    setCriandoPlano(true);
    try {
      const r = await fetch("/api/categorias-financeiras/plano-padrao", { method: "POST" });
      const d = await r.json().catch(() => null);
      if (!r.ok) { toast(d?.erro ?? "Não foi possível criar o plano padrão. Tente de novo.", "erro"); return; }
      toast(d.grupos || d.categorias ? `Plano padrão criado: ${pl(d.grupos, "grupo", "grupos")} e ${pl(d.categorias, "categoria", "categorias")}.` : "O plano padrão já estava completo.");
      await carregar();
    } finally { setCriandoPlano(false); }
  };

  const abrirNovo = (tipo: TipoCategoria, grupoId = "") =>
    setForm({ tipo, grupo: false, nome: "", codigo: "", grupoId, cor: corDado.cinza });
  const abrirEditar = (c: Item) =>
    setForm({ id: c.id, tipo: (c.tipo as TipoCategoria) ?? "RECEITA", grupo: !!c.grupo, nome: c.nome, codigo: c.codigo ?? "", grupoId: c.grupoId ?? "", cor: c.cor || corDado.cinza });

  const excluir = async (c: Item) => {
    if (!c.grupo && usadas.has(c.id)) { setEmUso(c); return; }
    const ok = await confirmar({
      titulo: c.grupo ? "Excluir grupo" : "Excluir categoria",
      mensagem: c.grupo
        ? `Excluir o grupo "${rotuloGrupo(c)}"? Só sai se não tiver categoria dentro.`
        : `Excluir a categoria "${c.nome}"? Ela ainda não foi usada e sai de vez.`,
      confirmarTexto: "Excluir", perigo: true,
    });
    if (!ok) return;
    const r = await fetch(`/api/categorias-financeiras/plano/${c.id}`, { method: "DELETE" });
    const d = await r.json().catch(() => null);
    if (!r.ok) { toast(d?.erro ?? "Não foi possível excluir. Tente de novo.", "erro"); return; }
    toast(d.resultado === "inativada" ? "Categoria inativada: ela já tinha uso." : c.grupo ? "Grupo excluído." : "Categoria excluída.");
    await carregar();
  };

  const reativar = async (c: Item) => {
    const r = await fetch(`/api/cadastros/categorias-financeiras/${c.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ativo: true }) });
    const d = await r.json().catch(() => null);
    if (!r.ok) { toast(d?.erro ?? "Não foi possível reativar. Tente de novo.", "erro"); return; }
    toast("Categoria reativada.");
    await carregar();
  };

  const alternar = (id: string) => setAbertos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const abas: { id: Aba; label: string }[] = [
    { id: "RECEITA", label: "Categorias de receita" },
    { id: "DESPESA", label: "Categorias de despesa" },
    ...(pendentes.length ? [{ id: "CLASSIFICAR" as const, label: `A classificar (${pendentes.length})` }] : []),
  ];
  const contagem = useMemo(() => (aba === "CLASSIFICAR" || carregando ? null : contagemSituacao(itens, aba)), [itens, aba, carregando]);

  return (
    <div className="space-y-4" data-plano-categorias>
      {/* A barra das listas de Configurações: situação (com o número), busca e os botões à direita, o principal por último */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end gap-3" data-barra-categorias>
        {aba !== "CLASSIFICAR" && (
          <div className="flex items-center gap-1.5 w-full sm:w-auto">
            <AbasSituacao abas={SITUACOES} valor={situacao} contagem={contagem} onChange={setSituacao} rotulo="Situação das categorias" />
          </div>
        )}
        <div className="contents" data-busca-categorias>
        <CaixaPesquisa>
          <CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar" rotulo="Pesquisar categorias pelo nome ou pelo número do grupo" />
        </CaixaPesquisa>
        </div>
        <AcoesDaPagina noTopo={noTopo}>
          {/* No celular, só o Cadastrar fica à vista: planilha e categorias padrão vão para o ⋮ */}
          <BaixarPlanilha entidade="categorias-financeiras" className="hidden sm:inline-flex" />
          {podeCriar && <span className="hidden sm:contents"><ImportarPlanilha entidade="categorias-financeiras" onConcluido={() => void carregar()} /></span>}
          <Button variant="secondary" onClick={() => setPadraoAberto(true)} className="hidden sm:inline-flex" data-configurar-padrao>
            <Settings2 className="w-4 h-4" /> Configurar categorias padrão
          </Button>
          {podeCriar && (
            <MenuAcoes rotulo="Cadastrar" largura="min-w-64" dadosGatilho={{ "data-cadastrar": "" }}
              classeGatilho="inline-flex items-center justify-center gap-1.5 rounded-lg bg-acento text-white px-4 py-2.5 text-sm font-medium hover:bg-acento-hover flex-1 sm:flex-none"
              gatilho={<>Cadastrar <ChevronDown className="w-4 h-4" /></>}>
              {(fechar) => (
                <>
                  <ItemMenu id="categoria-receita" icone={Tag} onClick={() => { fechar(); abrirNovo("RECEITA"); }}>Categoria de receita</ItemMenu>
                  <ItemMenu id="categoria-despesa" icone={Tag} onClick={() => { fechar(); abrirNovo("DESPESA"); }}>Categoria de despesa</ItemMenu>
                </>
              )}
            </MenuAcoes>
          )}
          <span className="sm:hidden" data-mais-opcoes-categorias>
            <MenuAcoes rotulo="Mais opções">
              {(fechar) => (
                <>
                  {podeCriar && <ItemMenu id="importar-planilha" icone={FileUp} onClick={() => { fechar(); setImportando(true); }}>Importar planilha</ItemMenu>}
                  {podeBaixar && <ItemMenu id="baixar-planilha" icone={Download} download href="/api/importacao/categorias-financeiras/exportar" onClick={fechar}>Baixar planilha</ItemMenu>}
                  <ItemMenu id="configurar-padrao" icone={Settings2} onClick={() => { fechar(); setPadraoAberto(true); }}>Configurar categorias padrão</ItemMenu>
                </>
              )}
            </MenuAcoes>
          </span>
        </AcoesDaPagina>
        <GavetaImportacao entidade="categorias-financeiras" aberto={importando} onFechar={() => setImportando(false)} onConcluido={() => void carregar()} />
      </div>

      {/* Receita / Despesa / A classificar: em blocos da mesma largura, colados na tabela */}
      <div>
        <AbasEmBloco abas={abas} valor={aba} onChange={setAba} rotulo="Receita ou despesa" />
        {carregando ? (
          <p className="text-sm text-ink-muted py-6 text-center">Carregando…</p>
        ) : erro ? (
          <ErroAoCarregar oque="as categorias" motivo={erro} onTentar={() => { setCarregando(true); void carregar(); }} />
        ) : aba === "CLASSIFICAR" ? (
          <div className="pt-3"><AbaClassificar itens={itens} pendentes={pendentes} uso={uso} busca={busca} podeEditar={podeEditar} aoAplicar={carregar} limparBusca={() => setBusca("")} /></div>
        ) : (
          <Arvore
            tipo={aba} itens={itens} busca={busca} situacao={situacao} abertos={abertos} alternar={alternar}
            podeCriar={podeCriar} podeEditar={podeEditar} semGrupos={!temGrupo} criandoPlano={criandoPlano} criarPlano={criarPlano}
            novo={(grupoId) => abrirNovo(aba, grupoId)} editar={abrirEditar} excluir={excluir} reativar={reativar} limparFiltros={() => { setBusca(""); setSituacao("ativas"); }}
          />
        )}
      </div>

      {form && (
        <FormCategoria form={form} itens={itens} onFechar={() => setForm(null)} aoCriarGrupo={(g) => setItens((s) => [...s, g])}
          aoSalvar={async (grupoId) => { setForm(null); if (grupoId) setAbertos((s) => new Set(s).add(grupoId)); await carregar(); }} />
      )}
      {emUso && (
        <ExcluirCategoriaEmUso categoria={emUso} itens={itens} onFechar={() => setEmUso(null)}
          abrirPadrao={() => { setEmUso(null); setPadraoAberto(true); }} aoConcluir={async () => { setEmUso(null); await carregar(); }} />
      )}
      <ConfigurarCategoriasPadrao aberto={padraoAberto} onFechar={() => setPadraoAberto(false)} itens={itens} podeEditar={podeEditar} />
    </div>
  );
}

/* ───────────────────────── Árvore de um tipo ───────────────────────── */

function BotaoIcone({ rotulo, onClick, children, perigo, dados }: { rotulo: string; onClick: () => void; children: React.ReactNode; perigo?: boolean; dados?: Record<string, string> }) {
  return (
    <button type="button" onClick={onClick} title={rotulo} aria-label={rotulo} {...dados}
      className={cn("p-1.5 rounded-md text-acento hover:bg-acento-claro", perigo && "text-atrasado hover:bg-atrasado-claro")}>
      {children}
    </button>
  );
}

function Arvore({ tipo, itens, busca, situacao, abertos, alternar, podeCriar, podeEditar, semGrupos, criandoPlano, criarPlano, novo, editar, excluir, reativar, limparFiltros }: {
  limparFiltros: () => void; tipo: TipoCategoria; itens: Item[]; busca: string; situacao: SituacaoCategoria; abertos: Set<string>; alternar: (id: string) => void;
  podeCriar: boolean; podeEditar: boolean; semGrupos: boolean; criandoPlano: boolean; criarPlano: () => void;
  novo: (grupoId: string) => void; editar: (c: Item) => void; excluir: (c: Item) => void; reativar: (c: Item) => void;
}) {
  const arvore = useMemo(() => arvoreDoTipo(itens, tipo, { busca, situacao }), [itens, tipo, busca, situacao]);
  const vazio = !arvore.grupos.length && !arvore.semGrupo.length;
  // Quantas categorias cada grupo tem DE FATO (ativas e inativas, com ou sem busca): é o que o DELETE confere. Antes o
  // botão olhava só as da aba/busca e um grupo com inativas mostrava "Excluir" que dava 409 (caçada C-7)
  const totalNoGrupo = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of itens) if (c.grupoId) m.set(c.grupoId, (m.get(c.grupoId) ?? 0) + 1);
    return m;
  }, [itens]);

  const linhaCategoria = (c: Item, recuo: boolean) => (
    <li key={c.id} data-categoria={c.id} data-inativa={c.ativo === false || undefined}
      className={cn("flex items-center gap-2 py-2.5 pr-2 border-b border-surface-border last:border-b-0", recuo ? "pl-10 sm:pl-14" : "pl-3")}>
      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: c.cor || corDado.cinza }} aria-hidden="true" />
      <span className={cn("flex-1 min-w-0 text-sm truncate", c.ativo === false ? "text-ink-subtle" : "text-ink")}>
        {c.nome}{c.ativo === false && " (inativa)"}
      </span>
      {podeEditar && (
        <>
          {c.ativo === false
            ? <BotaoIcone rotulo={`Reativar ${c.nome}`} onClick={() => reativar(c)} dados={{ "data-reativar": c.id }}><RotateCcw className="w-4 h-4" /></BotaoIcone>
            : <BotaoIcone rotulo={`Editar ${c.nome}`} onClick={() => editar(c)} dados={{ "data-editar": c.id }}><Pencil className="w-4 h-4" /></BotaoIcone>}
          <BotaoIcone rotulo={`Excluir ${c.nome}`} onClick={() => excluir(c)} perigo dados={{ "data-excluir": c.id }}><Trash2 className="w-4 h-4" /></BotaoIcone>
        </>
      )}
    </li>
  );

  if (vazio) {
    return (
      <div className="border border-t-0 border-surface-border rounded-b-lg p-6 text-center space-y-3" data-plano-vazio>
        {busca || situacao === "inativas"
          ? <SemResultado compacto busca={busca} frase={busca ? undefined : `Nenhuma categoria ${deTipo(tipo)} inativa.`} onLimpar={limparFiltros} />
          : <PrimeiraVez compacto frase={`Nenhuma categoria ${deTipo(tipo)}.`} />}
        {!busca && situacao !== "inativas" && semGrupos && podeCriar && (
          <Button onClick={criarPlano} loading={criandoPlano} data-criar-plano>
            <Sparkles className="w-4 h-4" /> Criar o plano padrão
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="border border-t-0 border-surface-border rounded-b-lg overflow-hidden" data-arvore={tipo}>
      <div className="flex items-center gap-1.5 px-3 py-2.5 bg-surface-alt text-xs font-medium text-ink-muted border-b border-surface-border">
        Nome da categoria
        <Dica rotulo="Sobre categorias financeiras" lado="direita"
          texto="Os grupos numerados (3.01, 4.01…) organizam as categorias e não são escolhidos nas contas. Excluir uma categoria em uso leva os lançamentos dela para outra." />
      </div>
      <ul>
        {arvore.grupos.map(({ grupo, categorias }) => {
          const aberto = !!busca || abertos.has(grupo.id);
          return (
            <li key={grupo.id} data-grupo={grupo.id} className="border-b border-surface-border last:border-b-0">
              <div className="flex items-center gap-1 py-2 pr-2 pl-1 bg-surface-alt/40">
                <button type="button" onClick={() => alternar(grupo.id)} aria-expanded={aberto} data-alternar-grupo={grupo.id}
                  className="flex-1 min-w-0 flex items-center gap-1.5 text-left px-2 py-1 rounded-md hover:bg-surface-alt">
                  {aberto ? <ChevronDown className="w-4 h-4 text-ink-muted shrink-0" /> : <ChevronRight className="w-4 h-4 text-ink-muted shrink-0" />}
                  <span className={cn("text-sm font-semibold truncate", grupo.ativo === false ? "text-ink-subtle" : "text-ink")}>{rotuloGrupo(grupo)}</span>
                  <span className="text-xs text-ink-subtle shrink-0">({categorias.length})</span>
                </button>
                {podeCriar && grupo.ativo !== false && (
                  <BotaoIcone rotulo={`Nova categoria em ${grupo.nome}`} onClick={() => novo(grupo.id)} dados={{ "data-novo-no-grupo": grupo.id }}><Plus className="w-4 h-4" /></BotaoIcone>
                )}
                {podeEditar && (
                  <>
                    <BotaoIcone rotulo={`Editar ${grupo.nome}`} onClick={() => editar(grupo)} dados={{ "data-editar": grupo.id }}><Pencil className="w-4 h-4" /></BotaoIcone>
                    {!totalNoGrupo.get(grupo.id) && (
                      <BotaoIcone rotulo={`Excluir ${grupo.nome}`} onClick={() => excluir(grupo)} perigo dados={{ "data-excluir": grupo.id }}><Trash2 className="w-4 h-4" /></BotaoIcone>
                    )}
                  </>
                )}
              </div>
              {aberto && categorias.length > 0 && <ul>{categorias.map((c) => linhaCategoria(c, true))}</ul>}
            </li>
          );
        })}
        {arvore.semGrupo.length > 0 && (
          <li data-sem-grupo className="border-b border-surface-border last:border-b-0">
            <div className="px-3 py-2.5 text-sm font-semibold text-ink-muted bg-surface-alt/40">Sem grupo</div>
            <ul>{arvore.semGrupo.map((c) => linhaCategoria(c, true))}</ul>
          </li>
        )}
      </ul>
      {podeCriar && !busca && situacao !== "inativas" && (
        <div className="border-t border-surface-border px-3 py-2">
          <button type="button" onClick={criarPlano} disabled={criandoPlano} data-completar-plano className="inline-flex items-center gap-1.5 text-xs font-medium text-acento hover:underline disabled:opacity-60">
            <Sparkles className="w-3.5 h-3.5" aria-hidden /> Completar com o plano padrão
          </button>
        </div>
      )}
    </div>
  );
}

/* ───────────────────────── A classificar ───────────────────────── */

interface Escolha { marcada: boolean; tipo: TipoCategoria | ""; grupoId: string }

function AbaClassificar({ itens, pendentes, uso, busca, podeEditar, aoAplicar, limparBusca }: {
  limparBusca: () => void;
  itens: Item[]; pendentes: Item[]; uso: Record<string, UsoCategoria>; busca: string; podeEditar: boolean; aoAplicar: () => Promise<void>;
}) {
  const grupos = useMemo(() => itens.filter((c) => c.grupo && c.ativo !== false), [itens]);
  const sugestao = useCallback((c: Item): Escolha => {
    const u = uso[c.id];
    const s = u ? sugestaoDeUso(u) : null;
    const tipo: TipoCategoria | "" = s === "RECEITA" || s === "DESPESA" ? s : "";
    const gp = grupoPadraoDoNome(c.nome, tipo || null);
    const tipoFinal = tipo || gp?.tipo || "";
    const grupo = gp ? grupos.find((g) => g.tipo === gp.tipo && g.codigo === gp.codigo) : undefined;
    return { marcada: false, tipo: tipoFinal, grupoId: grupo && grupo.tipo === tipoFinal ? grupo.id : "" };
  }, [uso, grupos]);
  const [escolhas, setEscolhas] = useState<Record<string, Escolha>>({});
  const [salvando, setSalvando] = useState(false);
  const de = (c: Item) => escolhas[c.id] ?? sugestao(c);
  const mudar = (c: Item, p: Partial<Escolha>) => setEscolhas((s) => ({ ...s, [c.id]: { ...de(c), ...p } }));

  const visiveis = aClassificar(pendentes, { busca });
  const marcadas = visiveis.filter((c) => de(c).marcada);
  const semTipo = marcadas.filter((c) => !de(c).tipo);

  const aplicar = async () => {
    if (semTipo.length) { toast(`Escolha Receita ou Despesa para ${semTipo.map((c) => c.nome).join(", ")}.`, "erro"); return; }
    setSalvando(true);
    try {
      const r = await fetch("/api/categorias-financeiras/classificar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itens: marcadas.map((c) => ({ id: c.id, tipo: de(c).tipo, grupoId: de(c).grupoId || null })) }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) { toast(d?.erro ?? "Não foi possível classificar. Tente de novo.", "erro"); return; }
      toast(`${pl(d.classificadas, "categoria classificada", "categorias classificadas")}.`);
      setEscolhas({});
      await aoAplicar();
    } finally { setSalvando(false); }
  };

  return (
    <div className="space-y-3" data-aba-classificar>
      <p className="text-sm text-ink-muted flex items-center gap-1.5">
        Categorias de antes do plano: aparecem nos dois lados até serem classificadas.
        <Dica rotulo="A classificar" texto="A sugestão vem de onde cada uma é usada. Classificar não muda nenhuma conta." />
      </p>
      <div className="border border-surface-border rounded-lg overflow-hidden">
        <ul>
          {visiveis.map((c) => {
            const e = de(c);
            const u = uso[c.id];
            const s = u ? sugestaoDeUso(u) : null;
            const gruposDoTipo = grupos.filter((g) => g.tipo === e.tipo);
            return (
              <li key={c.id} data-classificar={c.id} className="grid gap-2 p-3 border-b border-surface-border last:border-b-0 sm:grid-cols-[auto_1fr_150px_220px] sm:items-center">
                <label className="flex items-start gap-2 sm:contents">
                  <input type="checkbox" checked={e.marcada} disabled={!podeEditar} onChange={(ev) => mudar(c, { marcada: ev.target.checked })}
                    className="mt-1 sm:mt-0 w-4 h-4 accent-acento" aria-label={`Classificar ${c.nome}`} data-marcar={c.id} />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink truncate">{c.nome}</span>
                    <span className="block text-xs text-ink-muted">{textoUso(u)}</span>
                    {s && (
                      <span className={cn("inline-block mt-1 text-[11px] font-medium px-1.5 py-0.5 rounded", s === "AMBOS" ? "bg-atencao-claro text-atencao-texto" : "bg-acento-claro text-acento")} data-sugestao={s}>
                        {ROTULO_SUGESTAO[s]}
                      </span>
                    )}
                    {s === "AMBOS" && (
                      <span className="block text-xs text-ink-muted mt-1">Ao escolher um lado, as contas do outro continuam com ela até alguém trocar.</span>
                    )}
                  </span>
                </label>
                <Select value={e.tipo} disabled={!podeEditar} aria-label={`Tipo de ${c.nome}`} data-tipo={c.id}
                  onChange={(ev) => mudar(c, { tipo: ev.target.value as TipoCategoria | "", grupoId: "", marcada: true })}>
                  <option value="">Tipo…</option>
                  <option value="RECEITA">{ROTULO_TIPO.RECEITA}</option>
                  <option value="DESPESA">{ROTULO_TIPO.DESPESA}</option>
                </Select>
                <Select value={e.grupoId} disabled={!podeEditar || !e.tipo} aria-label={`Grupo de ${c.nome}`} data-grupo-de={c.id}
                  onChange={(ev) => mudar(c, { grupoId: ev.target.value, marcada: true })}>
                  <option value="">Sem grupo</option>
                  {gruposDoTipo.map((g) => <option key={g.id} value={g.id}>{rotuloGrupo(g)}</option>)}
                </Select>
              </li>
            );
          })}
          {!visiveis.length && <li><SemResultado compacto busca={busca} rotulo="Limpar pesquisa" onLimpar={limparBusca} /></li>}
        </ul>
      </div>
      {podeEditar && (
        <div className="flex justify-end">
          <Button onClick={aplicar} loading={salvando} disabled={!marcadas.length} data-aplicar>
            Aplicar{marcadas.length ? ` (${marcadas.length})` : ""}
          </Button>
        </div>
      )}
    </div>
  );
}

/* ───────────────────────── Cadastrar / editar ───────────────────────── */

function FormCategoria({ form: inicial, itens, onFechar, aoSalvar, aoCriarGrupo }: {
  form: Formulario; itens: Item[]; onFechar: () => void;
  /** O grupo onde a categoria ficou: a árvore abre nele */
  aoSalvar: (grupoId: string | null) => Promise<void>;
  aoCriarGrupo: (g: Item) => void;
}) {
  const [f, setF] = useState(inicial);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const [novoGrupo, setNovoGrupo] = useState(false);
  const grupos = itens.filter((c) => c.grupo && c.tipo === f.tipo && (c.ativo !== false || c.id === f.grupoId))
    .sort((a, b) => (a.codigo ?? "").localeCompare(b.codigo ?? "", "pt-BR", { numeric: true }));
  const titulo = `${f.id ? "Editar" : "Nova"} ${f.grupo ? "grupo" : "categoria"} ${deTipo(f.tipo)}`;

  // O Enter do formulário não passa pelo `loading` do botão: sem esta trava, Enter repetido gravava várias (caçada C-4)
  const gravando = useRef(false);
  const salvar = async () => {
    if (gravando.current) return;
    const e: Record<string, string> = {};
    if (!f.nome.trim()) e.nome = "Informe o nome.";
    setErros(e);
    if (Object.keys(e).length) return;
    gravando.current = true;
    setSalvando(true);
    try {
      const corpo = f.id
        ? { nome: f.nome.trim(), cor: f.cor, ...(f.grupo ? { codigo: f.codigo.trim() || null } : { grupoId: f.grupoId || null }) }
        : { nome: f.nome.trim(), tipo: f.tipo, grupo: false, cor: f.cor, grupoId: f.grupoId || null };
      const r = await fetch(f.id ? `/api/categorias-financeiras/plano/${f.id}` : "/api/categorias-financeiras/plano", {
        method: f.id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) {
        if (d?.campos) setErros(d.campos);
        toast(d?.erro ?? "Não foi possível salvar. Tente de novo.", "erro");
        return;
      }
      toast(f.id ? "Alterações salvas." : "Categoria criada.");
      await aoSalvar(f.grupo ? null : f.grupoId || null);
    } finally { gravando.current = false; setSalvando(false); }
  };

  // O grupo nasce daqui (o Cadastrar só tem as duas categorias, como no Conta Azul) e já fica escolhido
  const criarGrupo = async (v: Record<string, string>) => {
    const r = await fetch("/api/categorias-financeiras/plano", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nome: v.nome, codigo: v.codigo || null, tipo: f.tipo, grupo: true }),
    });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d?.id) throw new Error(d?.erro ?? "Não foi possível criar o grupo. Tente de novo.");
    aoCriarGrupo(d);
    return { value: d.id as string, label: rotuloGrupo(d) };
  };
  // A cor da etiqueta fica dentro do campo do nome: a gaveta tem só os dois campos
  const cor = (
    <input type="color" value={f.cor} onChange={(e) => setF({ ...f, cor: e.target.value })} aria-label="Cor da etiqueta" title="Cor da etiqueta" data-campo="cor"
      className="absolute right-2 top-1/2 -translate-y-1/2 h-6 w-6 rounded border border-surface-border bg-white p-0.5 cursor-pointer" />
  );

  return (
    // Gaveta lateral, como no Conta Azul (docs/financeiro/paridade-demais-telas.md, Parte 4); guarda o rascunho
    <Drawer
      aberto onFechar={onFechar} titulo={titulo[0].toUpperCase() + titulo.slice(1)} largura="w-full sm:w-[480px]"
      alteracoesNaoSalvas={JSON.stringify(f) !== JSON.stringify(inicial)}
      rodape={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button type="button" loading={salvando} onClick={() => void salvar()} data-salvar-categoria>{f.id ? "Salvar" : "Cadastrar"}</Button>
        </div>
      }
    >
      <form className="space-y-4" data-form-categoria onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
        {f.grupo ? (
          <div className="grid grid-cols-[110px_1fr] gap-3">
            <FormField label="Número" error={erros.codigo} hint={f.tipo === "DESPESA" ? "Ex.: 4.01" : "Ex.: 3.01"}>
              <Input value={f.codigo} maxLength={20} onChange={(e) => setF({ ...f, codigo: e.target.value })} data-campo="codigo" inputMode="decimal" />
            </FormField>
            <FormField label="Nome do grupo" required error={erros.nome}>
              <div className="relative">
                <Input value={f.nome} maxLength={120} autoFocus onChange={(e) => setF({ ...f, nome: e.target.value })} data-campo="nome" className="pr-10" />
                {cor}
              </div>
            </FormField>
          </div>
        ) : (
          <>
            <FormField label="Descrição" required error={erros.nome}>
              <div className="relative">
                <Input value={f.nome} maxLength={120} autoFocus onChange={(e) => setF({ ...f, nome: e.target.value })} data-campo="nome" className="pr-10" />
                {cor}
              </div>
            </FormField>
            <FormField label="Aparecer dentro da categoria" error={erros.grupoId} dica="O grupo em que ela fica na lista e nos relatórios. Mudar de grupo não muda os lançamentos.">
              <BuscaSelect
                value={f.grupoId} onChange={(v) => setF((x) => ({ ...x, grupoId: v }))} placeholder="Sem grupo" rotulo="Aparecer dentro da categoria"
                options={grupos.map((g) => ({ value: g.id, label: rotuloGrupo(g) }))} atributos={{ "data-campo": "grupoId" }}
                acao={{ rotulo: "Novo grupo…", onClick: () => setNovoGrupo(true) }}
              />
            </FormField>
          </>
        )}
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </form>
      <CadastroRapidoModal
        aberto={novoGrupo} onFechar={() => setNovoGrupo(false)} titulo={`Novo grupo ${deTipo(f.tipo)}`} criar={criarGrupo}
        campos={[
          { nome: "codigo", label: "Número", placeholder: f.tipo === "DESPESA" ? "Ex.: 4.01" : "Ex.: 3.01", maxLength: 20 },
          { nome: "nome", label: "Nome do grupo", obrigatorio: true, maxLength: 120 },
        ]}
        onCriado={(o) => { setNovoGrupo(false); setF((x) => ({ ...x, grupoId: o.value })); }}
      />
    </Drawer>
  );
}
