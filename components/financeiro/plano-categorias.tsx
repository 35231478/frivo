"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Ban, ChevronDown, ChevronRight, FolderPlus, Pencil, Plus, RotateCcw, Settings2, Sparkles, Tag, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import { Drawer } from "@/components/ui/drawer";
import { Tabs } from "@/components/ui/tabs";
import { AbasSituacao } from "@/components/listagem/abas-situacao";
import { CampoBusca } from "@/components/listagem/listagem-ui";
import { Dica } from "@/components/ui/dica";
import { ItemMenu, MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import { confirmar, toast } from "@/components/ui/avisos";
import { usePodeCriar } from "@/components/ui/select-cadastro-rapido";
import { permissaoCriarCadastro, permissaoEditarCadastro } from "@/components/cadastros/seletor-cadastro";
import { ConfigurarCategoriasPadrao } from "@/components/financeiro/categorias-padrao";
import { BaixarPlanilha } from "@/components/importacao/baixar-planilha";
import { ImportarPlanilha } from "@/components/importacao/importar-planilha";
import { CADASTROS } from "@/lib/cadastros/registro";
import { corDado } from "@/lib/ui/tokens";
import { cn } from "@/lib/utils";
import {
  aClassificar, arvoreDoTipo, contagemSituacao, deTipo, grupoPadraoDoNome, ROTULO_SUGESTAO, ROTULO_TIPO, rotuloGrupo, sugestaoDeUso,
  type CategoriaPlano, type SituacaoCategoria, type TipoCategoria, type UsoCategoria,
} from "@/lib/financeiro/plano-categorias";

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
function textoUso(u?: UsoCategoria) {
  if (!u) return "Sem uso";
  const partes = [
    u.contasReceber && pl(u.contasReceber, "conta a receber", "contas a receber"),
    u.contasPagar && pl(u.contasPagar, "conta a pagar", "contas a pagar"),
    u.recorrenciasPagar && pl(u.recorrenciasPagar, "recorrência", "recorrências"),
    u.notasCompra && pl(u.notasCompra, "nota de compra", "notas de compra"),
    u.fornecedores && pl(u.fornecedores, "fornecedor", "fornecedores"),
    u.despesasCampo && "despesas de campo",
    u.contratos && pl(u.contratos, "contrato", "contratos"),
    u.recorrenciasReceber && pl(u.recorrenciasReceber, "recorrência a receber", "recorrências a receber"),
    u.padroes && "categoria padrão",
    u.automacoes && pl(u.automacoes, "regra da conciliação", "regras da conciliação"),
  ].filter(Boolean);
  return partes.length ? partes.join(" · ") : "Sem uso";
}

/**
 * Categorias financeiras (Contas a receber, PR 2; proposta 1.5): o plano de receita e o de despesa, com grupos
 * numerados e categorias dentro, com as ações da tela de lá (Cadastrar ▾, Configurar categorias padrão, [+] e
 * editar no grupo, editar e excluir na categoria). A barra segue a das outras listas de Configurações: abas
 * Ativas / Inativas / Todas com o número, a busca (atalho "/") e os botões à direita, com o principal por último;
 * embaixo, as abas de receita e de despesa. A aba "A classificar" é do Frivo: as categorias de antes do plano
 * esperam ali, com a sugestão pelo uso, até alguém aplicar.
 */
export function PlanoCategorias({ abrirPadrao = false }: { abrirPadrao?: boolean } = {}) {
  const [itens, setItens] = useState<Item[]>([]);
  const [uso, setUso] = useState<Record<string, UsoCategoria>>({});
  // As categorias já usadas: o DELETE as inativa em vez de excluir, e a tela diz isso no botão
  const [usadas, setUsadas] = useState<Set<string>>(new Set());
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [aba, setAba] = useState<Aba>("RECEITA");
  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState<SituacaoCategoria>("ativas");
  const [fechados, setFechados] = useState<Set<string>>(new Set());
  const [form, setForm] = useState<Formulario | null>(null);
  const [padraoAberto, setPadraoAberto] = useState(abrirPadrao);
  const [criandoPlano, setCriandoPlano] = useState(false);

  const podeCriar = usePodeCriar(permissaoCriarCadastro(DEF));
  const podeEditar = usePodeCriar(permissaoEditarCadastro(DEF));

  const carregar = useCallback(async () => {
    setErro("");
    try {
      const r = await fetch("/api/categorias-financeiras/plano", { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok || !Array.isArray(d?.itens)) { setErro(d?.erro ?? "Não foi possível carregar as categorias."); return; }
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
      if (!r.ok) { toast(d?.erro ?? "Não foi possível criar o plano padrão.", "erro"); return; }
      toast(d.grupos || d.categorias ? `Plano padrão criado: ${pl(d.grupos, "grupo", "grupos")} e ${pl(d.categorias, "categoria", "categorias")}.` : "O plano padrão já estava completo.");
      await carregar();
    } finally { setCriandoPlano(false); }
  };

  const abrirNovo = (tipo: TipoCategoria, grupo: boolean, grupoId = "") =>
    setForm({ tipo, grupo, nome: "", codigo: "", grupoId, cor: corDado.cinza });
  const abrirEditar = (c: Item) =>
    setForm({ id: c.id, tipo: (c.tipo as TipoCategoria) ?? "RECEITA", grupo: !!c.grupo, nome: c.nome, codigo: c.codigo ?? "", grupoId: c.grupoId ?? "", cor: c.cor || corDado.cinza });

  const excluir = async (c: Item) => {
    const inativa = !c.grupo && usadas.has(c.id);
    const ok = await confirmar(inativa ? {
      titulo: "Inativar categoria",
      mensagem: `Inativar a categoria "${c.nome}"? Ela já foi usada: sai dos seletores e os lançamentos continuam com ela.`,
      confirmarTexto: "Inativar", perigo: true,
    } : {
      titulo: c.grupo ? "Excluir grupo" : "Excluir categoria",
      mensagem: c.grupo
        ? `Excluir o grupo "${rotuloGrupo(c)}"? Só sai se não tiver categoria dentro.`
        : `Excluir a categoria "${c.nome}"? Ela ainda não foi usada e sai de vez.`,
      confirmarTexto: "Excluir", perigo: true,
    });
    if (!ok) return;
    const r = await fetch(`/api/categorias-financeiras/plano/${c.id}`, { method: "DELETE" });
    const d = await r.json().catch(() => null);
    if (!r.ok) { toast(d?.erro ?? (inativa ? "Não foi possível inativar." : "Não foi possível excluir. Tente de novo."), "erro"); return; }
    toast(d.resultado === "inativada" ? "Categoria inativada: ela já tinha uso." : c.grupo ? "Grupo excluído." : "Categoria excluída.");
    await carregar();
  };

  const reativar = async (c: Item) => {
    const r = await fetch(`/api/cadastros/categorias-financeiras/${c.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ativo: true }) });
    const d = await r.json().catch(() => null);
    if (!r.ok) { toast(d?.erro ?? "Não foi possível reativar.", "erro"); return; }
    toast("Categoria reativada.");
    await carregar();
  };

  const alternar = (id: string) => setFechados((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const abas: { id: Aba; label: string; badge?: number }[] = [
    { id: "RECEITA", label: "Categorias de receita" },
    { id: "DESPESA", label: "Categorias de despesa" },
    ...(pendentes.length ? [{ id: "CLASSIFICAR" as const, label: "A classificar", badge: pendentes.length }] : []),
  ];
  const contagem = useMemo(() => (aba === "CLASSIFICAR" || carregando ? null : contagemSituacao(itens, aba)), [itens, aba, carregando]);

  return (
    <div className="space-y-4" data-plano-categorias>
      {/* A barra das listas de Configurações: situação (com o número), busca e os botões à direita, o principal por último */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3" data-barra-categorias>
        {aba !== "CLASSIFICAR" && (
          <div className="flex items-center gap-1.5 w-full sm:w-auto">
            <AbasSituacao abas={SITUACOES} valor={situacao} contagem={contagem} onChange={setSituacao} rotulo="Situação das categorias" />
            <Dica rotulo="Sobre categorias financeiras" lado="direita"
              texto="Os grupos numerados (3.01, 4.01…) organizam as categorias e não são escolhidos nas contas. A categoria já usada é inativada em vez de excluída: sai dos seletores e os lançamentos continuam com ela." />
          </div>
        )}
        <div className="flex-1 sm:min-w-[240px] sm:max-w-sm" data-busca-categorias>
          <CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar categorias…" rotulo="Pesquisar categorias pelo nome ou pelo número do grupo" />
        </div>
        <div className="flex flex-wrap sm:flex-nowrap gap-2 sm:ml-auto shrink-0">
          <BaixarPlanilha entidade="categorias-financeiras" className="flex-1 sm:flex-none" />
          {podeCriar && <ImportarPlanilha entidade="categorias-financeiras" onConcluido={() => void carregar()} className="flex-1 sm:flex-none" />}
          <Button variant="secondary" onClick={() => setPadraoAberto(true)} className="flex-1 sm:flex-none" data-configurar-padrao>
            <Settings2 className="w-4 h-4" /> Configurar categorias padrão
          </Button>
          {podeCriar && (
            <MenuAcoes rotulo="Cadastrar" largura="min-w-64" dadosGatilho={{ "data-cadastrar": "" }}
              classeGatilho="inline-flex items-center justify-center gap-1.5 rounded-lg bg-acento text-white px-4 py-2.5 text-sm font-medium hover:bg-acento-hover w-full sm:w-auto"
              gatilho={<>Cadastrar <ChevronDown className="w-4 h-4" /></>}>
              {(fechar) => (
                <>
                  <ItemMenu id="categoria-receita" icone={Tag} onClick={() => { fechar(); abrirNovo("RECEITA", false); }}>Categoria de receita</ItemMenu>
                  <ItemMenu id="categoria-despesa" icone={Tag} onClick={() => { fechar(); abrirNovo("DESPESA", false); }}>Categoria de despesa</ItemMenu>
                  <SeparadorMenu />
                  <ItemMenu id="grupo-receita" icone={FolderPlus} onClick={() => { fechar(); abrirNovo("RECEITA", true); }}>Grupo de receita</ItemMenu>
                  <ItemMenu id="grupo-despesa" icone={FolderPlus} onClick={() => { fechar(); abrirNovo("DESPESA", true); }}>Grupo de despesa</ItemMenu>
                  <SeparadorMenu />
                  <ItemMenu id="plano-padrao" icone={Sparkles} onClick={() => { fechar(); void criarPlano(); }}>Completar com o plano padrão</ItemMenu>
                </>
              )}
            </MenuAcoes>
          )}
        </div>
      </div>

      {/* Receita / Despesa / A classificar: as abas da casa (sublinhadas), como nas outras telas com seções */}
      <Tabs tabs={abas} active={aba} onChange={(id) => setAba(id as Aba)}>
        {() => carregando ? (
          <p className="text-sm text-ink-muted py-6 text-center">Carregando…</p>
        ) : erro ? (
          <p className="text-sm text-atrasado py-6 text-center">{erro}</p>
        ) : aba === "CLASSIFICAR" ? (
          <AbaClassificar itens={itens} pendentes={pendentes} uso={uso} busca={busca} podeEditar={podeEditar} aoAplicar={carregar} />
        ) : (
          <Arvore
            tipo={aba} itens={itens} busca={busca} situacao={situacao} fechados={fechados} alternar={alternar}
            podeCriar={podeCriar} podeEditar={podeEditar} semGrupos={!temGrupo} criandoPlano={criandoPlano} criarPlano={criarPlano}
            novo={(grupoId) => abrirNovo(aba, false, grupoId)} editar={abrirEditar} excluir={excluir} reativar={reativar} usadas={usadas}
          />
        )}
      </Tabs>

      {form && (
        <FormCategoria form={form} itens={itens} onFechar={() => setForm(null)} aoSalvar={async () => { setForm(null); await carregar(); }} />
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

function Arvore({ tipo, itens, busca, situacao, fechados, alternar, podeCriar, podeEditar, semGrupos, criandoPlano, criarPlano, novo, editar, excluir, reativar, usadas }: {
  tipo: TipoCategoria; itens: Item[]; busca: string; situacao: SituacaoCategoria; fechados: Set<string>; alternar: (id: string) => void;
  podeCriar: boolean; podeEditar: boolean; semGrupos: boolean; criandoPlano: boolean; criarPlano: () => void;
  novo: (grupoId: string) => void; editar: (c: Item) => void; excluir: (c: Item) => void; reativar: (c: Item) => void;
  /** Categorias já usadas: o botão é "Inativar" (o DELETE inativa), não "Excluir" */
  usadas: Set<string>;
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
      {podeEditar && (c.ativo === false ? (
        <BotaoIcone rotulo={`Reativar ${c.nome}`} onClick={() => reativar(c)} dados={{ "data-reativar": c.id }}><RotateCcw className="w-4 h-4" /></BotaoIcone>
      ) : (
        <>
          <BotaoIcone rotulo={`Editar ${c.nome}`} onClick={() => editar(c)} dados={{ "data-editar": c.id }}><Pencil className="w-4 h-4" /></BotaoIcone>
          {usadas.has(c.id) ? (
            <BotaoIcone rotulo={`Inativar ${c.nome}`} onClick={() => excluir(c)} perigo dados={{ "data-excluir": c.id, "data-inativar": c.id }}><Ban className="w-4 h-4" /></BotaoIcone>
          ) : (
            <BotaoIcone rotulo={`Excluir ${c.nome}`} onClick={() => excluir(c)} perigo dados={{ "data-excluir": c.id }}><Trash2 className="w-4 h-4" /></BotaoIcone>
          )}
        </>
      ))}
    </li>
  );

  if (vazio) {
    return (
      <div className="border border-dashed border-surface-border rounded-lg p-6 text-center space-y-3" data-plano-vazio>
        <p className="text-sm text-ink-muted">
          {busca ? `Nenhuma categoria ${deTipo(tipo)}${situacao === "inativas" ? " inativa" : ""} com “${busca}”.`
            : situacao === "inativas" ? `Nenhuma categoria ${deTipo(tipo)} inativa.` : `Nenhuma categoria ${deTipo(tipo)} ainda.`}
        </p>
        {!busca && situacao !== "inativas" && semGrupos && podeCriar && (
          <Button onClick={criarPlano} loading={criandoPlano} data-criar-plano>
            <Sparkles className="w-4 h-4" /> Criar o plano padrão
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="border border-surface-border rounded-lg overflow-hidden" data-arvore={tipo}>
      <div className="px-3 py-2.5 bg-surface-alt text-xs font-medium text-ink-muted border-b border-surface-border">Nome da categoria</div>
      <ul>
        {arvore.grupos.map(({ grupo, categorias }) => {
          const aberto = !!busca || !fechados.has(grupo.id);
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
    </div>
  );
}

/* ───────────────────────── A classificar ───────────────────────── */

interface Escolha { marcada: boolean; tipo: TipoCategoria | ""; grupoId: string }

function AbaClassificar({ itens, pendentes, uso, busca, podeEditar, aoAplicar }: {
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
      if (!r.ok) { toast(d?.erro ?? "Não foi possível classificar.", "erro"); return; }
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
          {!visiveis.length && <li className="p-6 text-center text-sm text-ink-muted">Nenhuma categoria com “{busca}”.</li>}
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

function FormCategoria({ form: inicial, itens, onFechar, aoSalvar }: { form: Formulario; itens: Item[]; onFechar: () => void; aoSalvar: () => Promise<void> }) {
  const [f, setF] = useState(inicial);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const grupos = itens.filter((c) => c.grupo && c.tipo === f.tipo && (c.ativo !== false || c.id === f.grupoId))
    .sort((a, b) => (a.codigo ?? "").localeCompare(b.codigo ?? "", "pt-BR", { numeric: true }));
  const titulo = `${f.id ? "Editar" : "Novo"} ${f.grupo ? "grupo" : "categoria"} ${deTipo(f.tipo)}`.replace("Novo categoria", "Nova categoria");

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
        : { nome: f.nome.trim(), tipo: f.tipo, grupo: f.grupo, cor: f.cor, ...(f.grupo ? { codigo: f.codigo.trim() || null } : { grupoId: f.grupoId || null }) };
      const r = await fetch(f.id ? `/api/categorias-financeiras/plano/${f.id}` : "/api/categorias-financeiras/plano", {
        method: f.id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) {
        if (d?.campos) setErros(d.campos);
        toast(d?.erro ?? "Não foi possível salvar. Tente de novo.", "erro");
        return;
      }
      toast(f.id ? "Alterações salvas." : f.grupo ? "Grupo criado." : "Categoria criada.");
      await aoSalvar();
    } finally { gravando.current = false; setSalvando(false); }
  };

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
              <Input value={f.nome} maxLength={120} autoFocus onChange={(e) => setF({ ...f, nome: e.target.value })} data-campo="nome" />
            </FormField>
          </div>
        ) : (
          <>
            <FormField label="Nome da categoria" required error={erros.nome}>
              <Input value={f.nome} maxLength={120} autoFocus onChange={(e) => setF({ ...f, nome: e.target.value })} data-campo="nome" />
            </FormField>
            <FormField label="Grupo" error={erros.grupoId}>
              <Select value={f.grupoId} onChange={(e) => setF({ ...f, grupoId: e.target.value })} data-campo="grupoId">
                <option value="">Sem grupo</option>
                {grupos.map((g) => <option key={g.id} value={g.id}>{rotuloGrupo(g)}</option>)}
              </Select>
            </FormField>
          </>
        )}
        <FormField label="Cor" hint="Aparece na etiqueta da categoria nas listas.">
          <span className="flex items-center gap-2">
            <input type="color" value={f.cor} onChange={(e) => setF({ ...f, cor: e.target.value })} className="h-10 w-16 rounded-lg border border-surface-border bg-white p-1 cursor-pointer" aria-label="Cor" />
            <span className="text-xs font-mono text-ink-muted">{f.cor}</span>
          </span>
        </FormField>
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </form>
    </Drawer>
  );
}
