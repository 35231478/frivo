"use client";

import { toast } from "@/components/ui/avisos";
import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { Dica } from "@/components/ui/dica";
import { InativarRegistro } from "@/components/ui/inativar-registro";
import { Drawer } from "@/components/ui/drawer";
import { SelectCadastroRapido } from "@/components/ui/select-cadastro-rapido";
import { TIPO_OS } from "@/components/cadastro-rapido/definicoes";
import { TelaCadastroApoio } from "@/components/config/tela-cadastro-apoio";
import { SomenteLeitura, erroDaResposta, usePodeGerenciarConfig } from "@/components/config/permissao-config";
import { ErroAoCarregar } from "@/components/cadastros/cadastro-padrao";
import { CampoBusca, ListaVazia, SkeletonLista } from "@/components/listagem/listagem-ui";
import { ABAS_ATIVOS_INATIVOS, AbasSituacao, type AbaAtivosInativos } from "@/components/listagem/abas-situacao";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { PLANILHA } from "@/lib/planilha";
import { formatarData } from "@/lib/utils";
import { ConstrutorPerguntas, comChave, type PerguntaTela } from "@/components/config/formularios/construtor";
import { MODELOS_FORMULARIO, type ModeloFormulario } from "@/lib/formularios/modelos";
import { duplicarPergunta, opcoesDaEscolha, problemaDaPergunta } from "@/lib/formularios/perguntas";
import { pontosParaGravar } from "@/lib/os/ficha/formularios-field";
import {
  Plus, Pencil, Check, Copy, FilePlus2,
  ListChecks, Link2, History, Loader2, ExternalLink, Boxes, Wrench, AlertTriangle,
} from "lucide-react";

const AJUDA = "Perguntas que o técnico responde no celular, por equipamento. Qual formulário vale para cada tipo de equipamento e de OS fica em Tipos de equipamento. Inativar tira o formulário das próximas OS; as respostas já dadas continuam no histórico.";

const COLUNAS: ColunaPro[] = [
  { id: "nome", titulo: "Nome", obrigatoria: true, minimo: 160 },
  { id: "tipoOs", titulo: "Tipo de OS", largura: 220 },
  { id: "campos", titulo: "Perguntas", largura: 96, alinhar: "direita" },
  { id: "acoes", titulo: "Ações", semTitulo: true, fixa: true, largura: 116, alinhar: "direita" },
];

interface Campo { id?: string; label: string; tipo: string; obrigatorio: boolean; ordem: number; opcoes?: unknown; pontos?: unknown }
interface Formulario { id: string; nome: string; descricao?: string; tipoOsId?: string | null; campos: Campo[]; tipoOs?: { id: string; nome: string; cor: string } | null }
interface TipoOs { id: string; nome: string; cor: string; descricao?: string | null; ativo?: boolean }

const porNome = (a: { nome: string }, b: { nome: string }) => a.nome.localeCompare(b.nome, "pt-BR");

/** Lê uma lista da API; falha (rede, status ou resposta que não é lista) vira erro com a mensagem a mostrar (C4) */
async function lerLista<T>(url: string, reserva: string): Promise<T[]> {
  const r = await fetch(url).catch(() => null);
  if (!r) throw new Error("Erro de conexão ao carregar. Tente de novo.");
  if (!r.ok) throw new Error(await erroDaResposta(r, reserva));
  const d = await r.json().catch(() => null);
  if (!Array.isArray(d)) throw new Error(reserva);
  return d as T[];
}

/** Erro de leitura das abas da gaveta + "Tentar de novo" (muda `tentativa`, que refaz a leitura) */
function useErroCarga() {
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  return { erro, tentativa, tentar: { falhou: setErro, denovo: () => { setErro(""); setTentativa((n) => n + 1); } } };
}
/** A escolha grava só as opções preenchidas; o resto do `opcoes` vai como veio (campo não mexido não muda) */
const opcoesParaGravar = (c: Campo) => (c.tipo === "MULTIPLA_ESCOLHA" && Array.isArray(c.opcoes)
  ? (c.opcoes as unknown[]).map((o) => String(o).trim()).filter(Boolean)
  : c.opcoes);

/** Os pontos de cada opção (OS igual ao Field, parte 3): só na escolha que tem pontos; sem eles não vão (ficam como estão) */
const pontosDaPergunta = (c: Campo) => (c.tipo === "MULTIPLA_ESCOLHA" && c.pontos != null
  ? pontosParaGravar(opcoesDaEscolha(opcoesParaGravar(c)), (c.pontos ?? null) as Record<string, number> | null)
  : undefined);

/**
 * Configurações › Formulários: os modelos de formulário (checklist) das atividades da OS, no padrão de
 * lista — busca, tabela no desktop e cartões no celular. Novo, Editar e Inativar só para quem tem
 * Configurações › Gerenciar (o servidor recusa de qualquer jeito); sem ela, a tela é só leitura.
 * Toda gravação avisa (toast) e nenhuma falha fica em silêncio.
 */
export function TelaFormularios() {
  const podeGerenciar = usePodeGerenciarConfig();
  const [formularios, setFormularios] = useState<Formulario[] | null>(null);
  const [tiposOs, setTiposOs] = useState<TipoOs[]>([]);
  const [editando, setEditando] = useState<string | "novo" | null>(null);
  const [abaForm, setAbaForm] = useState<"campos" | "vinculos" | "historico">("campos");
  const [form, setForm] = useState({ nome: "", descricao: "", tipoOsId: "" });
  const [campos, setCampos] = useState<PerguntaTela[]>([]);
  /** Novo formulário: primeiro escolhe por onde começar (em branco ou um modelo pronto) */
  const [escolhendoModelo, setEscolhendoModelo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [aba, setAba] = useState<AbaAtivosInativos>("ativos");
  const [inativos, setInativos] = useState<Formulario[] | null>(null);

  // auditoria 05/12, C4: falha na leitura é ERRO (mensagem + Tentar de novo), não "Nenhum formulário cadastrado"
  const [erroLista, setErroLista] = useState("");
  async function carregarLista() {
    setErroLista(""); setFormularios(null); setInativos(null);
    const reserva = "Não foi possível carregar os formulários.";
    try {
      const [at, inat] = await Promise.all([lerLista<Formulario>("/api/formularios", reserva), lerLista<Formulario>("/api/formularios?inativos=1", reserva)]);
      setFormularios(at); setInativos(inat);
    } catch (e) { setErroLista((e as Error).message); }
  }
  useEffect(() => {
    void carregarLista();
    fetch("/api/tipos-os").then((r) => (r.ok ? r.json() : [])).then((d) => setTiposOs(Array.isArray(d) ? d : [])).catch(() => {});
  }, []);

  function abrirNovo() {
    setForm({ nome: "", descricao: "", tipoOsId: "" });
    setCampos([]);
    setEditando("novo");
    setEscolhendoModelo(true);
    setAbaForm("campos");
    setErro("");
  }

  function usarModelo(m: ModeloFormulario | null) {
    setForm((f) => ({ ...f, nome: m?.nome ?? "" }));
    setCampos((m?.campos ?? []).map((c) => comChave(duplicarPergunta(c))));
    setEscolhendoModelo(false);
  }

  function abrir(f: Formulario) {
    setForm({ nome: f.nome, descricao: f.descricao ?? "", tipoOsId: f.tipoOsId ?? "" });
    setCampos(f.campos.map(comChave)); // o campo vem inteiro (id e opcoes como estão): sem mexer, volta igual
    setEditando(f.id);
    setEscolhendoModelo(false);
    setAbaForm("campos");
    setErro("");
  }

  /** Duplicar o formulário: abre um NOVO com tudo copiado (perguntas sem id); só existe depois do Salvar */
  function duplicarFormulario(f: Formulario) {
    setForm({ nome: `${f.nome} (cópia)`, descricao: f.descricao ?? "", tipoOsId: f.tipoOsId ?? "" });
    setCampos(f.campos.map((c) => comChave(duplicarPergunta(c))));
    setEditando("novo");
    setEscolhendoModelo(false);
    setAbaForm("campos");
    setErro("");
  }

  async function salvar() {
    if (!form.nome.trim()) { setErro("Informe o nome do formulário."); return; }
    const camposValidos = campos.filter((c) => c.label.trim());
    if (camposValidos.length === 0) { setErro("Adicione pelo menos uma pergunta."); return; }
    const problema = camposValidos.map((c) => [c, problemaDaPergunta(c)] as const).find(([, p]) => p);
    if (problema) { setErro(`“${problema[0].label.trim()}”: ${problema[1]}`); return; }

    setSalvando(true); setErro("");
    const payload = {
      ...form,
      tipoOsId: form.tipoOsId || null,
      // id dos campos existentes: o servidor atualiza no lugar (removido vira inativo, não é apagado)
      campos: camposValidos.map((c, i) => ({ id: c.id, label: c.label, tipo: c.tipo, obrigatorio: c.obrigatorio, ordem: i + 1, opcoes: opcoesParaGravar(c), pontos: pontosDaPergunta(c) })),
    };

    try {
      const novo = editando === "novo";
      const res = await fetch(novo ? "/api/formularios" : `/api/formularios/${editando}`, {
        method: novo ? "POST" : "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      if (!res.ok) { setErro(await erroDaResposta(res, novo ? "Não foi possível criar o formulário." : "Não foi possível salvar o formulário.")); return; }
      const salvo: Formulario = await res.json();
      setFormularios((p) => (novo ? [...(p ?? []), salvo] : (p ?? []).map((f) => (f.id === salvo.id ? salvo : f))).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
      setEditando(null);
      toast(novo ? "Formulário criado." : "Formulário salvo.");
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  const q = busca.trim().toLowerCase();
  const daAba = aba === "inativos" ? inativos : formularios;
  const filtrados = useMemo(() => (q ? (daAba ?? []).filter((f) => f.nome.toLowerCase().includes(q)) : daAba ?? []), [daAba, q]);

  const chipTipo = (f: Formulario) => f.tipoOs
    ? <span className="inline-flex items-center gap-1.5 text-[11px] text-ink-muted bg-surface-page border border-surface-border px-2 py-0.5 rounded-full max-w-full"><span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: f.tipoOs.cor }} aria-hidden /><span className="truncate">{f.tipoOs.nome}</span></span>
    : <span className="text-ink-subtle">Genérico</span>;

  const acoes = (f: Formulario) => (
    <span className="inline-flex items-center justify-end gap-0.5" data-acoes-formulario>
      <button type="button" onClick={() => abrir(f)} aria-label={`${podeGerenciar ? "Editar" : "Ver"} ${f.nome}`} title={podeGerenciar ? "Editar" : "Ver"} data-abrir-formulario={f.id}
        className="p-1.5 text-ink-muted hover:text-primary-600 hover:bg-primary-50 rounded transition-colors">
        {podeGerenciar ? <Pencil className="w-4 h-4" aria-hidden /> : <ListChecks className="w-4 h-4" aria-hidden />}
      </button>
      {podeGerenciar && aba !== "inativos" && (
        <button type="button" onClick={() => duplicarFormulario(f)} aria-label={`Duplicar ${f.nome}`} title="Duplicar" data-duplicar-formulario={f.id}
          className="p-1.5 text-ink-muted hover:text-primary-600 hover:bg-primary-50 rounded transition-colors">
          <Copy className="w-4 h-4" aria-hidden />
        </button>
      )}
      {/* Inativar e reativar: o botão padrão dos cadastros (impacto: em quantas combinações é usado) */}
      <InativarRegistro url={`/api/formularios/${f.id}`} modulo="configuracoes" acaoReativar="gerenciar" permitido={podeGerenciar}
        ativo={aba !== "inativos"} nome={f.nome} entidade="formulário" comMotivo={false}
        atributos={aba !== "inativos" ? { "data-inativar-formulario": f.id } : { "data-reativar-formulario": f.id }}
        reativarCom={{ metodo: "PUT", corpo: { ativo: true } }}
        avisoConcluido={aba !== "inativos" ? "Formulário inativado. Está na aba Inativos." : "Formulário reativado."}
        aoConcluir={(ativo, salvo) => {
          if (ativo) {
            setInativos((p) => (p ?? []).filter((x) => x.id !== f.id));
            setFormularios((p) => [...(p ?? []), { ...f, ...salvo }].sort(porNome));
          } else {
            setFormularios((p) => (p ?? []).filter((x) => x.id !== f.id));
            setInativos((p) => [...(p ?? []), f].sort(porNome));
          }
        }} />
    </span>
  );

  const somenteLeitura = !podeGerenciar;
  const tituloGaveta = editando === "novo" ? "Novo formulário" : (form.nome || (podeGerenciar ? "Editar formulário" : "Formulário"));

  return (
    <TelaCadastroApoio titulo="Formulários" descricao="Modelos de formulário das atividades da OS">
      <div className="space-y-4" data-formularios>
        <div className="flex items-center gap-2 flex-wrap">
          <AbasSituacao abas={ABAS_ATIVOS_INATIVOS} valor={aba} onChange={setAba} rotulo="Situação dos formulários" className="basis-full"
            contagem={formularios && inativos ? { ativos: formularios.length, inativos: inativos.length } : null} />
          <div className="flex-1 min-w-[12rem] max-w-sm">
            <CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar formulário" rotulo="Pesquisar formulário" atalho={false} />
          </div>
          <Dica texto={AJUDA} rotulo="Formulários" />
          {podeGerenciar && (
            <Button type="button" onClick={abrirNovo} className="ml-auto shrink-0" data-novo-formulario>
              <Plus className="w-4 h-4" aria-hidden /> Novo formulário
            </Button>
          )}
        </div>

        {erroLista ? (
          <ErroAoCarregar mensagem={erroLista} onTentar={() => void carregarLista()} />
        ) : daAba === null ? (
          <div className="border border-surface-border rounded-lg"><SkeletonLista linhas={4} /></div>
        ) : filtrados.length === 0 ? (
          <div className="border border-surface-border rounded-lg">
            <ListaVazia mensagem={q ? "Nenhum formulário encontrado" : aba === "inativos" ? "Nenhum formulário inativo" : "Nenhum formulário cadastrado"} busca={q ? busca.trim() : undefined} onLimpar={() => setBusca("")} />
          </div>
        ) : (
          <>
            {/* Celular: cada registro vira um cartão */}
            <ul className="sm:hidden space-y-2" data-cartoes>
                {filtrados.map((f) => (
                  <li key={f.id} data-cartao={f.id} className="border border-surface-border rounded-lg bg-white p-3 flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-ink break-words">{f.nome}</p>
                      <dl className="mt-1.5 grid grid-cols-[auto,1fr] gap-x-3 gap-y-0.5 text-xs">
                        <dt className="text-ink-subtle">Tipo de OS</dt><dd className="min-w-0">{chipTipo(f)}</dd>
                        <dt className="text-ink-subtle">Perguntas</dt><dd className="text-ink tabular-nums">{f.campos.length}</dd>
                      </dl>
                    </div>
                    <div className="shrink-0">{acoes(f)}</div>
                  </li>
                ))}
              </ul>
            <TabelaPro
            tela="config-formularios" quebra="sm" className="hidden sm:block border border-surface-border rounded-lg overflow-hidden" colunas={COLUNAS} atributos={{ "data-tabela-formularios": true }}
            barra={<span className="text-xs text-ink-muted" data-total-formularios>{filtrados.length} {filtrados.length === 1 ? "formulário" : "formulários"}</span>}
            linhas={filtrados.map((f) => ({
              id: f.id, atributos: { "data-formulario": f.id }, titulos: { nome: f.nome },
              celulas: { nome: <span className={PLANILHA.nome}>{f.nome}</span>, tipoOs: chipTipo(f), campos: <span className="tabular-nums">{f.campos.length}</span>, acoes: acoes(f) },
            }))}
            />
          </>
        )}

        {somenteLeitura && <SomenteLeitura />}
      </div>

      {/* Gaveta de cadastro/edição (sem a permissão: só leitura, sem Salvar) */}
      <Drawer
        aberto={!!editando}
        onFechar={() => setEditando(null)}
        titulo={tituloGaveta}
        largura="w-full sm:w-[88vw] lg:w-[80vw] lg:max-w-[1120px]"
        abas={editando && editando !== "novo" ? [
          { id: "campos", label: "Perguntas", icone: ListChecks },
          { id: "vinculos", label: "Vínculos", icone: Link2 },
          { id: "historico", label: "Histórico", icone: History },
        ] : undefined}
        abaAtiva={abaForm}
        onAbaChange={(id) => setAbaForm(id as "campos" | "vinculos" | "historico")}
        rodape={escolhendoModelo ? (
          <Button type="button" variant="secondary" onClick={() => setEditando(null)}>Cancelar</Button>
        ) : abaForm === "campos" && podeGerenciar ? (
          <>
            <Button type="button" variant="secondary" onClick={() => setEditando(null)}>Cancelar</Button>
            <Button type="button" loading={salvando} onClick={salvar} data-salvar-formulario><Check className="w-4 h-4" aria-hidden /> Salvar</Button>
          </>
        ) : (
          <Button type="button" variant="secondary" onClick={() => setEditando(null)}>Fechar</Button>
        )}
      >
        {abaForm === "vinculos" && editando && editando !== "novo" ? (
          <FormularioVinculos formId={editando} />
        ) : abaForm === "historico" && editando && editando !== "novo" ? (
          <FormularioHistorico formId={editando} />
        ) : escolhendoModelo ? (
          <EscolhaDeModelo onEscolher={usarModelo} />
        ) : (
          <div className="space-y-4" data-form-formulario>
            {erro && <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-formulario>{erro}</div>}
            {somenteLeitura && <SomenteLeitura />}
            <fieldset disabled={somenteLeitura} className="space-y-4 min-w-0">
              <FormGrid>
                <FormField label="Nome" required>
                  <Input value={form.nome} onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))} placeholder="Ex.: Checklist de manutenção preventiva" data-nome-formulario />
                </FormField>
                <FormField label="Tipo de OS vinculado" dica="Em branco, o formulário é genérico: vale para qualquer tipo de OS.">
                  {/* Tipo novo nasce aqui mesmo, e o escolhido é corrigido sem sair do formulário (referência) */}
                  <SelectCadastroRapido
                    value={form.tipoOsId} onChange={(v) => setForm((f) => ({ ...f, tipoOsId: v }))} disabled={somenteLeitura}
                    opcoes={tiposOs.filter((t) => t.ativo !== false || t.id === form.tipoOsId).map((t) => ({ value: t.id, label: t.nome }))}
                    entidade={TIPO_OS.entidade} placeholder="Nenhum (genérico)"
                    campos={TIPO_OS.campos} campoBusca="nome" permissao={TIPO_OS.permissao} linkCadastroCompleto={TIPO_OS.link}
                    criar={async (v) => {
                      const t = await TIPO_OS.criar(v);
                      setTiposOs((l) => [...l, { id: t.id, nome: t.nome, cor: t.cor ?? "", ativo: true }]);
                      return { value: t.id, label: t.nome };
                    }}
                    edicao={TIPO_OS.edicao(tiposOs, (t) => setTiposOs((l) => l.map((x) => (x.id === t.id ? { ...x, ...t } : x))))}
                  />
                </FormField>
              </FormGrid>
              <FormField label="Descrição">
                <Textarea value={form.descricao} onChange={(e) => setForm((f) => ({ ...f, descricao: e.target.value }))} rows={1} placeholder="Opcional" className="min-h-[42px]" />
              </FormField>
            </fieldset>
            <ConstrutorPerguntas perguntas={campos} onChange={setCampos} somenteLeitura={somenteLeitura} nomeFormulario={form.nome} />
          </div>
        )}
      </Drawer>
    </TelaCadastroApoio>
  );
}

/** Novo formulário: em branco ou um dos modelos prontos de climatização (só preenche; o dono revisa e salva) */
function EscolhaDeModelo({ onEscolher }: { onEscolher: (m: ModeloFormulario | null) => void }) {
  const cartao = "text-left rounded-lg border border-surface-border bg-white p-3 hover:border-acento focus-visible:border-acento transition-colors";
  return (
    <div className="space-y-3" data-modelos-formulario>
      <p className="text-sm text-ink-muted">Como começar?</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" onClick={() => onEscolher(null)} className={cartao} data-modelo-formulario="branco">
          <span className="flex items-center gap-2 text-sm font-medium text-ink"><FilePlus2 className="w-4 h-4 text-ink-muted" aria-hidden /> Em branco</span>
          <span className="block text-xs text-ink-muted mt-0.5">Sem perguntas prontas</span>
        </button>
        {MODELOS_FORMULARIO.map((m) => (
          <button key={m.id} type="button" onClick={() => onEscolher(m)} className={cartao} data-modelo-formulario={m.id}>
            <span className="flex items-center gap-2 text-sm font-medium text-ink"><ListChecks className="w-4 h-4 text-ink-muted" aria-hidden /> {m.nome}</span>
            <span className="block text-xs text-ink-muted mt-0.5">{m.descricao} · {m.campos.length} perguntas</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// Aba Vínculos — onde este formulário é usado (somente leitura)
// ─────────────────────────────────────────────
interface Vinculo {
  id: string;
  tipoEquipamento: { id: string; nome: string };
  tipoOs: { id: string; nome: string; cor: string };
  obrigatorioConcluir: boolean;
  obrigatorioImpedimento: boolean;
}

function FormularioVinculos({ formId }: { formId: string }) {
  const [vinculos, setVinculos] = useState<Vinculo[] | null>(null);
  const { erro, tentar, tentativa } = useErroCarga();

  useEffect(() => {
    let cancelado = false;
    setVinculos(null); tentar.falhou("");
    lerLista<Vinculo>(`/api/formularios/${formId}/vinculos`, "Não foi possível carregar os vínculos.")
      .then((d) => { if (!cancelado) setVinculos(d); })
      .catch((e: Error) => { if (!cancelado) tentar.falhou(e.message); });
    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formId, tentativa]);

  if (erro) return <ErroAoCarregar mensagem={erro} onTentar={tentar.denovo} />;
  if (vinculos === null) return <div className="flex items-center gap-2 text-sm text-ink-muted py-3"><Loader2 className="w-4 h-4 animate-spin" /> Carregando vínculos…</div>;
  if (vinculos.length === 0) {
    return (
      <div className="text-center py-8 border border-dashed border-surface-border rounded-card">
        <Boxes className="w-6 h-6 text-ink-subtle mx-auto mb-2" />
        <p className="text-sm text-ink-muted">Este formulário ainda não está vinculado a nenhum equipamento.</p>
      </div>
    );
  }
  return (
    <div className="space-y-2" data-vinculos-formulario>
      <p className="text-xs font-semibold text-ink-muted uppercase flex items-center gap-1">Onde é usado
        <Dica texto="Combinações de tipo de equipamento e tipo de OS que pedem este formulário. O vínculo é feito em Tipos de equipamento." rotulo="Onde é usado" />
      </p>
      {vinculos.map((v) => (
        <div key={v.id} className="flex items-center justify-between gap-3 border border-surface-border rounded-lg p-2.5 flex-wrap">
          <div className="flex items-center gap-2 min-w-0 flex-wrap text-sm">
            <span className="inline-flex items-center gap-1.5 text-ink"><Boxes className="w-3.5 h-3.5 text-ink-subtle" /> {v.tipoEquipamento.nome}</span>
            <span className="text-ink-subtle">·</span>
            <span className="inline-flex items-center gap-1"><Wrench className="w-3.5 h-3.5 text-ink-subtle" /></span>
            <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted bg-surface-page border border-surface-border px-1.5 py-0.5 rounded-full"><span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: v.tipoOs.cor }} aria-hidden />{v.tipoOs.nome}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {v.obrigatorioConcluir && <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-success-50 text-success-700 px-2 py-0.5 rounded-full"><Check className="w-3 h-3" /> Concluir</span>}
            {v.obrigatorioImpedimento && <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-atencao-claro text-atencao-texto px-2 py-0.5 rounded-full"><AlertTriangle className="w-3 h-3" /> Impedimento</span>}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─────────────────────────────────────────────
// Aba Histórico — respostas registradas deste formulário
// ─────────────────────────────────────────────
interface RespostaSessao {
  ordemId: string; ordemNumero: string; equipamentoNome: string;
  tecnicoNome: string | null; respondidoEm: string;
}

function FormularioHistorico({ formId }: { formId: string }) {
  const [sessoes, setSessoes] = useState<RespostaSessao[] | null>(null);
  const { erro, tentar, tentativa } = useErroCarga();

  useEffect(() => {
    let cancelado = false;
    setSessoes(null); tentar.falhou("");
    lerLista<RespostaSessao>(`/api/formularios/${formId}/historico`, "Não foi possível carregar o histórico.")
      .then((d) => { if (!cancelado) setSessoes(d); })
      .catch((e: Error) => { if (!cancelado) tentar.falhou(e.message); });
    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formId, tentativa]);

  if (erro) return <ErroAoCarregar mensagem={erro} onTentar={tentar.denovo} />;
  if (sessoes === null) return <div className="flex items-center gap-2 text-sm text-ink-muted py-3"><Loader2 className="w-4 h-4 animate-spin" /> Carregando histórico…</div>;
  if (sessoes.length === 0) {
    return (
      <div className="text-center py-8 border border-dashed border-surface-border rounded-card">
        <History className="w-6 h-6 text-ink-subtle mx-auto mb-2" />
        <p className="text-sm text-ink-muted">Nenhuma resposta registrada ainda.</p>
      </div>
    );
  }
  // Lista (não tabela): cabe na gaveta e no celular sem rolar para o lado
  return (
    <ul className="border border-surface-border rounded-lg divide-y divide-surface-border" data-historico-formulario>
      {sessoes.map((s, i) => (
        <li key={i} className="px-3 py-2 flex items-start justify-between gap-3 text-sm">
          <div className="min-w-0">
            <Link href={`/ordens/${s.ordemId}`} className="inline-flex items-center gap-1 text-primary-600 hover:text-primary-700 font-medium">
              {s.ordemNumero} <ExternalLink className="w-3 h-3" aria-hidden />
            </Link>
            <p className="text-ink truncate">{s.equipamentoNome}</p>
            <p className="text-xs text-ink-muted">{s.tecnicoNome ?? "Sem técnico"}</p>
          </div>
          <span className="text-xs text-ink-muted shrink-0 tabular-nums">{formatarData(s.respondidoEm)}</span>
        </li>
      ))}
    </ul>
  );
}
