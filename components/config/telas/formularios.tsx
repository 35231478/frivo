"use client";

import { ExcluirRegistro } from "@/components/exclusao/excluir-registro";
import { toast } from "@/components/ui/avisos";
import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { Dica } from "@/components/ui/dica";
import { InativarRegistro } from "@/components/ui/inativar-registro";
import { Drawer } from "@/components/ui/drawer";
import { TelaCadastroApoio } from "@/components/config/tela-cadastro-apoio";
import { SomenteLeitura, erroDaResposta, usePodeGerenciarConfig } from "@/components/config/permissao-config";
import { ErroAoCarregar } from "@/components/cadastros/cadastro-padrao";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { CampoBusca, ListaVazia, SkeletonLista } from "@/components/listagem/listagem-ui";
import { AbasSituacao, type AbaAtivosInativos } from "@/components/listagem/abas-situacao";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { PLANILHA } from "@/lib/planilha";
import { formatarData } from "@/lib/utils";
import { ConstrutorPerguntas, MAX_DESCRICAO, comChave, copiarPerguntas, type PerguntaTela } from "@/components/config/formularios/construtor";
import { MODELOS_FORMULARIO, type ModeloFormulario } from "@/lib/formularios/modelos";
import { duplicarPergunta, ehEscolha, erroSemPerguntas, opcoesDaEscolha, problemaDaCondicao, problemaDaPergunta } from "@/lib/formularios/perguntas";
import { pontosParaGravar } from "@/lib/os/ficha/formularios-field";
import {
  Plus, Pencil, Check, Copy, FilePlus2,
  ListChecks, Link2, History, Loader2, ExternalLink, Boxes, Wrench, AlertTriangle,
} from "lucide-react";

const AJUDA = "Perguntas que o técnico responde no celular, por equipamento. Qual formulário vale para cada tipo de equipamento e de OS fica em Tipos de equipamento. Arquivar tira o formulário das próximas OS; as respostas já dadas continuam no histórico.";

// Modelo único (22/12): a lista no padrão do Field (Nome, Visibilidade, Perguntas, Criado em, Última atualização)
const COLUNAS: ColunaPro[] = [
  { id: "nome", titulo: "Nome", obrigatoria: true, minimo: 160 },
  { id: "visibilidade", titulo: "Visibilidade", largura: 112 },
  { id: "campos", titulo: "Perguntas", largura: 96, alinhar: "direita" },
  { id: "criadoEm", titulo: "Criado em", largura: 140 },
  { id: "atualizadoEm", titulo: "Última atualização", largura: 150 },
  { id: "acoes", titulo: "Ações", semTitulo: true, fixa: true, largura: 116, alinhar: "direita" },
];

const ABAS: readonly { id: AbaAtivosInativos; label: string }[] = [{ id: "ativos", label: "Ativos" }, { id: "inativos", label: "Arquivados" }];
type Visibilidade = "PUBLICO" | "INTERNO";
const ROTULO_VISIBILIDADE: Record<Visibilidade, string> = { PUBLICO: "Público", INTERNO: "Interno" };
const DICA_VISIBILIDADE = "Público: as respostas saem no relatório do cliente. Interno: ficam só na gestão.";

interface Campo {
  id?: string; label: string; descricao?: string | null; tipo: string; obrigatorio: boolean; ordem: number; opcoes?: unknown; pontos?: unknown;
  condicoes?: { campoOrigemId: string; operador: string; valor: string }[] | null;
}
/** Data e hora como no Field: 24/08/2026 17:36 */
const dataHora = (d: string) => formatarData(d, "dd/MM/yyyy HH:mm");
/** Limite do nome do formulário (o mesmo do Field) */
const MAX_NOME = 255;
// CF-02 (decisão do Edione, 17/12): o "Tipo de OS vinculado" do formulário saiu (não decidia nada: vale o vínculo por tipo
// de equipamento e de OS, em Tipos de equipamento). O valor antigo fica no banco; a tela não lê nem grava mais.
interface Formulario {
  id: string; nome: string; descricao?: string | null; campos: Campo[];
  visibilidade?: Visibilidade; avaliado?: boolean; criadoEm?: string; atualizadoEm?: string;
}
type DadosGerais = { nome: string; descricao: string; visibilidade: Visibilidade; avaliado: boolean };
const GERAIS_VAZIO: DadosGerais = { nome: "", descricao: "", visibilidade: "PUBLICO", avaliado: false };
const geraisDe = (f: Formulario): DadosGerais => ({ nome: f.nome, descricao: f.descricao ?? "", visibilidade: f.visibilidade ?? "PUBLICO", avaliado: !!f.avaliado });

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
const opcoesParaGravar = (c: Campo) => (ehEscolha(c.tipo) && Array.isArray(c.opcoes)
  ? (c.opcoes as unknown[]).map((o) => String(o).trim()).filter(Boolean)
  : c.opcoes);

/** Os pontos de cada opção (OS igual ao Field, parte 3): só na escolha que tem pontos; sem eles não vão (ficam como estão) */
const pontosDaPergunta = (c: Campo) => (ehEscolha(c.tipo) && c.pontos != null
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
  const [editando, setEditando] = useState<string | "novo" | null>(null);
  const [abaForm, setAbaForm] = useState<"campos" | "vinculos" | "historico">("campos");
  const [form, setForm] = useState<DadosGerais>(GERAIS_VAZIO);
  const [campos, setCampos] = useState<PerguntaTela[]>([]);
  /** Muda a cada formulário carregado: o construtor recomeça (cartões abertos e prévia) */
  const [carga, setCarga] = useState(0);
  /** Novo formulário: primeiro escolhe por onde começar (em branco ou um modelo pronto) */
  const [escolhendoModelo, setEscolhendoModelo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [aba, setAba] = useState<AbaAtivosInativos>("ativos");
  const [filtroVisibilidade, setFiltroVisibilidade] = useState<"" | Visibilidade>("");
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
  }, []);

  function abrirNovo() {
    setForm(GERAIS_VAZIO);
    setCampos([]);
    setEditando("novo");
    setEscolhendoModelo(true);
    setAbaForm("campos");
    setErro("");
  }

  function usarModelo(m: ModeloFormulario | null) {
    setForm((f) => ({ ...f, nome: m?.nome ?? "" }));
    setCampos((m?.campos ?? []).map((c) => comChave(duplicarPergunta(c))));
    setCarga((n) => n + 1);
    setEscolhendoModelo(false);
  }

  function abrir(f: Formulario) {
    setForm(geraisDe(f));
    setCampos(f.campos.map(comChave)); // o campo vem inteiro (id e opcoes como estão): sem mexer, volta igual
    setCarga((n) => n + 1);
    setEditando(f.id);
    setEscolhendoModelo(false);
    setAbaForm("campos");
    setErro("");
  }

  /** Duplicar o formulário: abre um NOVO com tudo copiado (perguntas sem id); só existe depois do Salvar */
  function duplicarFormulario(f: Formulario) {
    setForm({ ...geraisDe(f), nome: `${f.nome} (cópia)` });
    setCampos(copiarPerguntas(f.campos));
    setCarga((n) => n + 1);
    setEditando("novo");
    setEscolhendoModelo(false);
    setAbaForm("campos");
    setErro("");
  }

  async function salvar() {
    if (!form.nome.trim()) { setErro("Informe o nome do formulário."); return; }
    const semPerguntas = erroSemPerguntas(campos);
    if (semPerguntas) { setErro(semPerguntas); return; }
    const camposValidos = campos.filter((c) => c.label.trim());
    const problema = camposValidos.map((c, i) => [c, problemaDaPergunta(c) ?? problemaDaCondicao(c, i, camposValidos)] as const).find(([, p]) => p);
    if (problema) { setErro(`“${problema[0].label.trim()}”: ${problema[1]}`); return; }

    setSalvando(true); setErro("");
    const origens = new Set(camposValidos.flatMap((c) => (c.condicao ? [c.condicao.origem] : [])));
    const payload = {
      ...form,
      // id dos campos existentes: o servidor atualiza no lugar (removido vira inativo, não é apagado)
      campos: camposValidos.map((c, i) => ({
        id: c.id, label: c.label, ...(c.descricao !== undefined && { descricao: c.descricao }), tipo: c.tipo, obrigatorio: c.obrigatorio, ordem: i + 1,
        opcoes: opcoesParaGravar(c), pontos: pontosDaPergunta(c),
        // A condição vai com a chave da pergunta de origem: a gravada é o próprio id; a nova manda a provisória
        ...(origens.has(c._k) && !c.id && { chave: c._k }),
        ...(c.condicao && { condicao: c.condicao }),
      })),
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
  const filtrados = useMemo(() => (daAba ?? []).filter((f) => (!q || f.nome.toLowerCase().includes(q))
    && (!filtroVisibilidade || (f.visibilidade ?? "PUBLICO") === filtroVisibilidade)), [daAba, q, filtroVisibilidade]);
  const comFiltro = !!q || !!filtroVisibilidade;


  const acoes = (f: Formulario) => (
    <span className="inline-flex items-center justify-end gap-0.5" data-acoes-formulario>
      <button type="button" onClick={() => abrir(f)} aria-label={`${podeGerenciar ? "Editar" : "Ver"} ${f.nome}`} title={podeGerenciar ? "Editar" : "Ver"} data-abrir-formulario={f.id}
        className="p-1.5 text-ink-muted hover:text-primary-600 hover:bg-primary-50 rounded transition-colors">
        {podeGerenciar ? <Pencil className="w-4 h-4" aria-hidden /> : <ListChecks className="w-4 h-4" aria-hidden />}
      </button>
      {podeGerenciar && (
        <button type="button" onClick={() => duplicarFormulario(f)} aria-label={`Duplicar ${f.nome}`} title="Duplicar" data-duplicar-formulario={f.id}
          className="p-1.5 text-ink-muted hover:text-primary-600 hover:bg-primary-50 rounded transition-colors">
          <Copy className="w-4 h-4" aria-hidden />
        </button>
      )}
      {botaoArquivar(f)}
      <ExcluirRegistro tipo="formulario" id={f.id} nome={f.nome} aoExcluir={() => {
        setFormularios((p) => (p ?? []).filter((x) => x.id !== f.id));
        setInativos((p) => (p ? p.filter((x) => x.id !== f.id) : p));
        setEditando((e) => (e === f.id ? null : e));
      }} />
    </span>
  );

  /** Arquivar e desarquivar (o Inativar dos cadastros, com o nome do Field): some das próximas OS, as respostas ficam */
  // Função que devolve o JSX (e não um componente declarado aqui dentro): o modal aberto não remonta a cada render
  function botaoArquivar(f: Formulario, variante: "icone" | "botao" = "icone") {
    const ativo = aba !== "inativos";
    return (
      <InativarRegistro url={`/api/formularios/${f.id}`} modulo="configuracoes" acaoReativar="gerenciar" permitido={podeGerenciar}
        ativo={ativo} nome={f.nome} entidade="formulário" comMotivo={false} variante={variante}
        rotuloInativar="Arquivar" rotuloReativar="Desarquivar"
        textoInativar="O formulário sai das próximas OS. As respostas já dadas continuam no histórico, e ele pode ser desarquivado."
        textoReativar="O formulário volta a valer nas próximas OS."
        atributos={ativo ? { "data-inativar-formulario": f.id } : { "data-reativar-formulario": f.id }}
        reativarCom={{ metodo: "PUT", corpo: { ativo: true } }}
        avisoConcluido={ativo ? "Formulário arquivado. Está na aba Arquivados." : "Formulário desarquivado."}
        aoConcluir={(reativado, salvo) => {
          if (reativado) {
            setInativos((p) => (p ?? []).filter((x) => x.id !== f.id));
            setFormularios((p) => [...(p ?? []), { ...f, ...salvo }].sort(porNome));
          } else {
            setFormularios((p) => (p ?? []).filter((x) => x.id !== f.id));
            setInativos((p) => [...(p ?? []), f].sort(porNome));
          }
          setEditando((e) => (e === f.id ? null : e));
        }} />
    );
  }

  const somenteLeitura = !podeGerenciar;
  const tituloGaveta = editando === "novo" ? "Novo formulário" : (form.nome || (podeGerenciar ? "Editar formulário" : "Formulário"));
  const aberto = editando && editando !== "novo" ? [...(formularios ?? []), ...(inativos ?? [])].find((f) => f.id === editando) ?? null : null;

  return (
    <TelaCadastroApoio titulo="Formulários" descricao="Modelos de formulário das atividades da OS">
      <div className="space-y-4" data-formularios>
        <div className="flex items-center gap-2 flex-wrap">
          <AbasSituacao abas={ABAS} valor={aba} onChange={setAba} rotulo="Situação dos formulários" className="basis-full"
            contagem={formularios && inativos ? { ativos: formularios.length, inativos: inativos.length } : null} />
          <div className="flex-1 min-w-[12rem] max-w-sm">
            <CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar formulário" rotulo="Pesquisar formulário" atalho={false} />
          </div>
          <div className="w-36">
            <Select value={filtroVisibilidade} onChange={(e) => setFiltroVisibilidade(e.target.value as "" | Visibilidade)} aria-label="Filtrar por visibilidade" data-filtro-visibilidade>
              <option value="">Visibilidade</option>
              <option value="PUBLICO">Público</option>
              <option value="INTERNO">Interno</option>
            </Select>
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
            <ListaVazia mensagem={comFiltro ? "Nenhum formulário encontrado" : aba === "inativos" ? "Nenhum formulário arquivado" : "Nenhum formulário cadastrado"} busca={q ? busca.trim() : undefined} onLimpar={() => { setBusca(""); setFiltroVisibilidade(""); }} />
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
                        <dt className="text-ink-subtle">Visibilidade</dt><dd className="text-ink"><SeloVisibilidade v={f.visibilidade} /></dd>
                        <dt className="text-ink-subtle">Perguntas</dt><dd className="text-ink tabular-nums">{f.campos.length}</dd>
                        {f.atualizadoEm && <><dt className="text-ink-subtle">Atualizado</dt><dd className="text-ink tabular-nums">{dataHora(f.atualizadoEm)}</dd></>}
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
              celulas: {
                nome: <span className={PLANILHA.nome}>{f.nome}</span>, visibilidade: <SeloVisibilidade v={f.visibilidade} />,
                campos: <span className="tabular-nums">{f.campos.length}</span>,
                criadoEm: <span className="tabular-nums text-ink-muted">{f.criadoEm ? dataHora(f.criadoEm) : "-"}</span>,
                atualizadoEm: <span className="tabular-nums text-ink-muted">{f.atualizadoEm ? dataHora(f.atualizadoEm) : "-"}</span>,
                acoes: acoes(f),
              },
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
        titulo={aberto?.atualizadoEm ? (
          <span className="inline-flex items-baseline gap-2 min-w-0">
            <span className="truncate">{tituloGaveta}</span>
            <span className="text-xs font-normal italic text-ink-subtle whitespace-nowrap hidden sm:inline" data-atualizado-em>Atualizado em {dataHora(aberto.atualizadoEm)}</span>
          </span>
        ) : tituloGaveta}
        largura="w-full sm:w-[88vw] lg:w-[80vw] lg:max-w-[1120px]"
        acoes={aberto && podeGerenciar && !escolhendoModelo ? (
          <>
            {aba !== "inativos" && (
              <Button type="button" variant="secondary" size="sm" onClick={() => duplicarFormulario(aberto)} data-duplicar-gaveta>
                <Copy className="w-4 h-4" aria-hidden /> Duplicar
              </Button>
            )}
            {botaoArquivar(aberto, "botao")}
          </>
        ) : undefined}
        abas={editando && editando !== "novo" ? [
          { id: "campos", label: "Formulário", icone: ListChecks },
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
            {/* Definições gerais (Field): nome, visibilidade, descrição e formulário avaliado */}
            <fieldset disabled={somenteLeitura} className="space-y-4 min-w-0 rounded-lg border border-surface-border p-4" data-definicoes-gerais>
              <legend className="px-1 text-sm font-semibold text-ink">Definições gerais</legend>
              <FormGrid>
                <FormField label="Nome" required>
                  <Input value={form.nome} maxLength={MAX_NOME} onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))} placeholder="Ex.: Checklist de manutenção preventiva" data-nome-formulario />
                  <span className="block text-right text-[11px] text-ink-subtle tabular-nums mt-0.5" data-contador-nome>{form.nome.length} / {MAX_NOME}</span>
                </FormField>
                <FormField label="Visibilidade" dica={DICA_VISIBILIDADE}>
                  <Select value={form.visibilidade} onChange={(e) => setForm((f) => ({ ...f, visibilidade: e.target.value as Visibilidade }))} data-visibilidade-formulario>
                    <option value="PUBLICO">Público</option>
                    <option value="INTERNO">Interno</option>
                  </Select>
                </FormField>
              </FormGrid>
              <FormField label="Descrição">
                <Textarea value={form.descricao} maxLength={MAX_DESCRICAO} onChange={(e) => setForm((f) => ({ ...f, descricao: e.target.value }))} rows={3} placeholder="Opcional" data-descricao-formulario />
                <span className="block text-right text-[11px] text-ink-subtle tabular-nums mt-0.5" data-contador-descricao>{form.descricao.length} / {MAX_DESCRICAO}</span>
              </FormField>
              <div className="border-t border-surface-border" data-avaliado-formulario>
                <ToggleSwitch checked={form.avaliado} onChange={(v) => setForm((f) => ({ ...f, avaliado: v }))} disabled={somenteLeitura}
                  label="Formulário avaliado" description="Cada opção das perguntas de seleção vale pontos, e as respostas geram pontuação." />
              </div>
            </fieldset>
            <ConstrutorPerguntas key={`${editando}:${carga}`} perguntas={campos} onChange={setCampos} somenteLeitura={somenteLeitura} nomeFormulario={form.nome} avaliado={form.avaliado} />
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
        <Link prefetch={false} href={hrefSecaoConfig("tipos-equipamento")} data-link-vinculos-formulario
          className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-primary-600 hover:text-primary-700">
          <Link2 className="w-4 h-4" aria-hidden /> Vincular em Tipos de equipamento
        </Link>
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
            <Link prefetch={false} href={`/ordens/${s.ordemId}`} className="inline-flex items-center gap-1 text-primary-600 hover:text-primary-700 font-medium">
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

/** Público ou Interno (o formulário antigo, sem a coluna preenchida, é Público) */
function SeloVisibilidade({ v }: { v?: Visibilidade }) {
  const valor = v ?? "PUBLICO";
  return (
    <span data-visibilidade={valor} className={valor === "INTERNO"
      ? "inline-flex items-center text-[11px] font-medium px-2 py-0.5 rounded-full bg-surface-linha text-ink-muted"
      : "inline-flex items-center text-[11px] font-medium px-2 py-0.5 rounded-full bg-primary-50 text-primary-700"}>
      {ROTULO_VISIBILIDADE[valor]}
    </span>
  );
}
