"use client";

import { semAcento } from "@/lib/listagem";
import { ColarPlanilha } from "@/components/orcamento/colar-planilha";
import type { ItemColado } from "@/lib/orcamentos/colar-itens";
import { subirAcimaDoTeclado } from "@/lib/ui/acima-do-teclado";
import type { DaLista } from "@/lib/ia/orcamento/itens";
import { casaCodigo } from "@/lib/cadastros/codigos";
import { descricaoDoCatalogo, juntarPartesDoItem, partesEditaveisDoItem } from "@/lib/orcamentos/proposta";
import { useState, useRef, useEffect, useId, useMemo, type InputHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { LINHAS_TECLADO, linhaDoTeclado } from "@/components/ui/linhas-teclado";
import { noComputador } from "@/components/ui/padrao-janela";
import { cn, formatarMoeda } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { memo } from "react";
import { numeroDigitado } from "@/lib/forms/erros";
import { AlertTriangle, ClipboardPaste, Plus, Trash2, Search, X, Lock, MessageSquarePlus } from "lucide-react";
import {
  CadastroRapidoModal, usePodeCriar, type CampoRapido, type EntidadeCadastro, type PermissaoCriar,
} from "@/components/ui/select-cadastro-rapido";
import { quantidadeDaLinha, round2, totalDaLinhaDaFatura, totalDoItem, totalDoUnitario, unitarioDoTotal, type LinhaGravada } from "@/lib/orcamentos/calculo";
import { materiaisDaLinha } from "@/lib/orcamentos/metros-linha";
import { valorDaLinha, type CobrancaMateriais, type MaterialOrcamento } from "@/lib/orcamentos/materiais";
import { useErrosCtx } from "@/components/ui/formulario-erros";
import { catalogoDoCliente } from "@/lib/precos/catalogo-cliente";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { EquipamentosDaLinha } from "@/components/orcamento/equipamentos-da-linha";
import { AlcaDaLinha, AdicionarPavimento, DestinoDoItem, FaixasAntes, GrupoDaLinha } from "@/components/orcamento/pavimentos";

export interface ItemTabela {
  id: string;            // uuid local
  catalogoId?: string | null;
  descricao: string;
  quantidade: number;
  valorUnitario: number;
  /** Total da linha quando foi DIGITADO (o total manda: o unitário vem dele). Ausente = unitário × qtd. */
  valorTotal?: number | null;
  observacao?: string | null;
  bloqueado?: boolean;
  origemPreco?: "contrato" | "padrao" | "fora_tabela";
  valorPadraoCadastro?: number;
  /** Preço da tabela do cliente para este item (lib/precos/trava-tabela) */
  valorTabela?: number;
  /** O preço já gravado no documento (mudar de volta para ele não pede motivo) */
  valorGravado?: number;
  /** O preço foi digitado nesta tela: a linha oferece "Salvar no cadastro" (não é gravado) */
  precoDigitado?: boolean;
  /** Fatura: a linha como está gravada (o total aprovado fica enquanto quantidade e unitário não mudam) */
  gravada?: LinhaGravada | null;
  /** E3.3 (serviço): snapshot dos materiais/peças da linha; com eles, `valorUnitario` é o BASE e o total = base + ajuste */
  materiais?: MaterialOrcamento[];
  /** E3.3: o total digitado na mão vale (não segue base + ajuste) */
  valorManual?: boolean;
  /** Parte 3 (metros de linha): os metros desta linha, o que o kit cobre e o valor do metro adicional */
  metrosLinha?: number | null;
  metrosPadrao?: number | null;
  valorMetroAdicional?: number | null;
  /** E3.3 (produto): peça derivada de um material de serviço — linha só de leitura, recomposta das linhas de serviço */
  /** Linha derivada dos materiais de um serviço (só leitura). `material`: é um Material cobrado à parte ("Orçamento E2") */
  derivada?: { deServico: string; material?: boolean };
  /** Só na peça derivada: o custo copiado no material (vem só para quem tem "Ver custo e margem"; não é gravado) */
  custoUnit?: number | null;
  /** R5: a linha entrou sugerida pelo que foi visto na OS de origem; o motivo (não é gravado) */
  sugeridaDaOs?: string;
  /** Vistoria: os metros medidos, que valem no lugar do padrão quando os materiais do kit chegam (não é gravado) */
  metrosMedidos?: number | null;
  /** A linha veio da lista lida dos documentos do orçamento (lib/ia/orcamento/itens); salvar a marca como levada (não é gravada) */
  daLista?: DaLista;
  /** Pavimento e ambiente da linha, opcionais, e a posição dela na tela (lib/orcamentos/grupos) */
  pavimento?: string | null;
  ambiente?: string | null;
  ordem?: number | null;
  /** Equipamentos em que o item é feito, opcionais (lib/orcamentos/equipamentos-do-item) */
  equipamentoIds?: string[];
  /** Tabela única (components/orcamento/itens-unicos): de qual lista a linha é (não é gravado) */
  grupo?: GrupoItem;
}

export type GrupoItem = "SERVICO" | "PRODUTO";
export const ROTULO_GRUPO: Record<GrupoItem, string> = { SERVICO: "Serviço", PRODUTO: "Produto" };

export interface CatalogoItem {
  id: string;
  /** Código do produto (número) ou do serviço (ex.: LIMP01): a busca acha por ele */
  codigo?: string | number | null;
  nome: string;
  descricao?: string | null;
  unidade?: string | null;
  valorPadrao?: unknown; // Decimal | number | null
  /** E3.3 (serviço): tem composição (materiais padrão) para materializar ao entrar no orçamento */
  temMateriais?: boolean;
  /** Anotações 03/12 — "Disponível para": vazio = todos os clientes; id = só os clientes dessa tabela (lib/precos/catalogo-cliente) */
  tabelaExclusivaId?: string | null;
  /** Produto: o código no sistema anterior (ex.: Field); a busca acha por ele */
  codigoOrigem?: string | null;
  /** Tabela única: a busca oferece serviços e produtos, com o tipo ao lado */
  grupo?: GrupoItem;
}

/**
 * A tabela de preços do cliente (de /api/clientes/{id}/tabela-preco). Só existe quando o cliente tem tabela
 * ATIVA: o seletor mostra primeiro os itens dela (com o preço dela) e depois o catálogo geral. Sem tabela, o
 * seletor mostra só o catálogo geral com o preço padrão de cada item (lib/precos/catalogo-cliente).
 */
export interface TabelaPrecoCliente {
  id?: string | null;
  nome: string;
  tipo: string;
  itens: Record<string, { valorFinal: number; tipoPreco: string; descontoPercent: number | null }>;
}

/** Cadastro rápido de item de catálogo (produto/serviço) direto da busca. */
export interface CadastroCatalogo {
  entidade: EntidadeCadastro;
  campos: CampoRapido[];
  permissao: PermissaoCriar;
  link?: string;
  /** Cria na API e devolve o item de catálogo (o pai também o inclui no catálogo). */
  criar: (valores: Record<string, string>) => Promise<CatalogoItem>;
}

interface ItensTabelaProps {
  titulo: string;
  /** Explicação da tabela, no ⓘ ao lado do título (ex.: as linhas valem só neste documento) */
  dica?: string;
  labelAdicionar: string;
  /** Rótulo à vista em cima da busca (como no Conta Azul); com ele, a tabela só aparece depois do primeiro item */
  rotuloBusca?: string;
  catalogo: CatalogoItem[];
  itens: ItemTabela[];
  onChange: (itens: ItemTabela[]) => void;
  tabela?: TabelaPrecoCliente | null;
  /**
   * Anotações 03/12 — a tabela LIGADA ao cliente (ativa ou não; null = cliente sem tabela): decide o que a busca
   * oferece — só o geral (sem tabela) ou os da tabela dele primeiro e depois o geral; o exclusivo de outra tabela nunca.
   * (hooks/use-tabela-preco-cliente › tabelaId)
   */
  tabelaDoClienteId?: string | null;
  /** "Alterar preço de tabela" (Orçamentos): sem ela, o preço que vem da tabela do cliente fica travado */
  podeAlterarPrecoTabela?: boolean;
  cadastro?: CadastroCatalogo;
  /**
   * O TOTAL da linha também é digitável (orçamento): editar o unitário recalcula o total
   * (unitário × qtd); editar o total recalcula o unitário (total ÷ qtd, em centavos).
   */
  totalEditavel?: boolean;
  /** E3.3: conteúdo extra embaixo da linha (o painel de materiais do serviço) */
  extraLinha?: (it: ItemTabela) => React.ReactNode;
  /** Informação sob a linha (disponível em estoque, custo e margem) — também nas peças derivadas */
  infoLinha?: (it: ItemTabela, totalDaLinha: number) => React.ReactNode;
  /**
   * O que `extraLinha` e `infoLinha` usam além do item. Com ela, só a linha que mudou é redesenhada a cada tecla (no
   * orçamento de 120 itens, redesenhar todas atrasava a digitação); sem ela, as duas são chamadas sempre.
   */
  dependenciasDaLinha?: readonly unknown[];
  /** E3.3: avisa quem adicionou um item do catálogo (para materializar a composição do serviço) */
  onAdicionadoDoCatalogo?: (it: ItemTabela, c: CatalogoItem) => void;
  /** "Orçamento E2": regra de cobrança dos materiais do orçamento (o total da linha de serviço depende dela) */
  regraMateriais?: CobrancaMateriais | null;
  /**
   * ERRO NO CAMPO: o nome da lista no formulário (ex.: "servicos"). Dentro de <ErrosDoFormulario>, a célula
   * "servicos.2.quantidade" com erro fica marcada (borda vermelha, aria-invalid, mensagem embaixo da linha) e o erro
   * da lista inteira ("servicos": nenhum item) fica embaixo da tabela, junto da busca.
   */
  nome?: string;
  /** Tabela única: a chave do erro da linha ("produtos.0"), quando não é `nome.i` */
  chaveDaLinha?: (i: number) => string;
  /** Tabela única: mostra Serviço ou Produto em cada linha; na linha em branco, a pessoa escolhe */
  comGrupo?: boolean;
  /** Tabela única: os cadastros rápidos da busca (Novo serviço e Novo produto) */
  cadastros?: CadastroCatalogo[];
}

function novoId() {
  return Math.random().toString(36).slice(2);
}

/** A regra única de lib/forms/erros ("1.500" é mil e quinhentos, também na quantidade: era 1,5); vazio/ruim = 0 */
export const lerNumeroBR = (texto: string): number => numeroDigitado(texto) ?? 0;
const mostrarNumero = (v: number, casas?: number) =>
  !Number.isFinite(v) ? "" : casas != null
    ? v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas })
    : String(round2(v)).replace(".", ",");

/**
 * Campo numérico em pt-BR (vírgula) que não "pula" enquanto se digita: guarda o texto digitado e
 * só reformata ao sair do campo ou quando o valor muda por fora (ex.: o total recalculou o unitário).
 */
export function CampoNumero({ valor, onValor, casas, className, ...props }: {
  valor: number; onValor: (v: number) => void; casas?: number;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type">) {
  const [texto, setTexto] = useState(mostrarNumero(valor, casas));
  const focado = useRef(false);
  useEffect(() => { if (!focado.current) setTexto(mostrarNumero(valor, casas)); }, [valor, casas]);
  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      {...props}
      value={texto}
      onFocus={(e) => { focado.current = true; e.currentTarget.select(); }}
      onBlur={() => { focado.current = false; setTexto(mostrarNumero(valor, casas)); }}
      onChange={(e) => {
        const t = e.target.value.replace(/[^\d.,]/g, "");
        setTexto(t);
        onValor(lerNumeroBR(t));
      }}
      className={cn(
        "w-full text-right bg-white sm:bg-transparent border border-surface-border sm:border-transparent sm:hover:border-surface-border text-ink rounded-md px-1 sm:px-2 py-1.5 sm:py-0.5",
        "focus:outline-none focus:border-acento focus:bg-white focus:ring-2 focus:ring-acento/15 tabular-nums",
        className,
      )}
    />
  );
}

/**
 * Observação do item — aparece no orçamento do cliente. Fica no lugar próprio dela, logo ABAIXO da descrição (como
 * no PDF: menor, cinza, itálico), e não numa coluna no meio da linha ("Orçamento E"). Vazia: só um link discreto
 * "+ Observação" (no computador, aparece ao passar o mouse na linha ou com o foco do teclado).
 */
function ObservacaoItem({ valor, onChange, descricao }: { valor: string; onChange: (v: string) => void; descricao: string }) {
  const [aberta, setAberta] = useState(!!valor);
  const ref = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const ajustar = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };
  useEffect(() => { if (valor) setAberta(true); }, [valor]);
  useEffect(ajustar, [aberta, valor]);
  const mostrar = aberta || !!valor;

  if (!mostrar) {
    return (
      <button
        type="button"
        onClick={() => { setAberta(true); setTimeout(() => ref.current?.focus(), 0); }}
        className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-subtle hover:text-primary-600 rounded px-1 -ml-0.5 sm:opacity-0 sm:group-hover/linha:opacity-100 sm:group-focus-within/linha:opacity-100 focus:opacity-100 transition-opacity"
        title="Observação do item: aparece no orçamento do cliente"
        data-abrir-observacao
      >
        <MessageSquarePlus className="w-3 h-3" aria-hidden /> Observação
      </button>
    );
  }
  return (
    <div className="min-w-0" data-observacao-item>
      <label htmlFor={id} className="sr-only">Observação do item · aparece no orçamento do cliente</label>
      <textarea
        id={id}
        ref={ref}
        rows={1}
        value={valor}
        aria-label={`Observação de ${descricao || "item"}`}
        title="Observação do item: aparece no orçamento do cliente"
        onChange={(e) => onChange(e.target.value)}
        onInput={ajustar}
        onBlur={() => { if (!valor.trim()) setAberta(false); }}
        placeholder="Observação (sai para o cliente)"
        className={cn(
          "block w-full resize-none overflow-hidden rounded text-xs leading-snug italic text-ink-muted placeholder:text-ink-subtle placeholder:not-italic",
          "bg-transparent border border-transparent px-1 py-0.5 hover:border-surface-border",
          "focus:outline-none focus:bg-white focus:not-italic focus:text-ink focus:border-acento focus:ring-2 focus:ring-acento/15",
        )}
      />
    </div>
  );
}

/**
 * Anotações 01/12 — a descrição cadastrada do item, numa linha própria embaixo do nome (não mais colada nele no mesmo
 * campo). Texto de várias linhas, discreto; editar recompõe o "Nome — descrição" que o orçamento grava (um jeito só).
 * Apagar tudo tira a descrição do item.
 */
function DescricaoItem({ valor, nome, onChange }: { valor: string; nome: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const ajustar = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };
  useEffect(ajustar, [valor]);
  return (
    <textarea
      ref={ref}
      rows={1}
      value={valor}
      aria-label={`Descrição de ${nome || "item"}`}
      title="Descrição do item: sai no orçamento do cliente, embaixo do nome"
      onChange={(e) => onChange(e.target.value)}
      onInput={ajustar}
      placeholder="Descrição do item"
      data-descricao-cadastrada
      className={cn(
        "block w-full resize-none overflow-hidden rounded text-xs leading-snug text-ink-muted placeholder:text-ink-subtle",
        "bg-transparent border border-transparent px-1 py-0.5 hover:border-surface-border",
        "focus:outline-none focus:bg-white focus:text-ink focus:border-acento focus:ring-2 focus:ring-acento/15",
      )}
    />
  );
}

/**
 * O nome do item. No celular, quebra em mais linhas em vez de sair cortado ("Instalação de split 12.000…"): é o que a
 * pessoa confere com o cliente na frente. Uma linha só de texto: o Enter não abre outra, e a quebra colada vira espaço.
 */
function NomeDoItem({ valor, onChange, className, ...props }: { valor: string; onChange: (v: string) => void } & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange">) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const ajustar = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  };
  useEffect(ajustar, [valor]);
  useEffect(() => { window.addEventListener("resize", ajustar); return () => window.removeEventListener("resize", ajustar); }, []);
  return (
    <textarea {...props} ref={ref} rows={1} value={valor}
      onChange={(e) => onChange(e.target.value.replace(/[\r\n]+/g, " "))}
      // O Enter não quebra a linha do nome: segue para o próximo campo (components/ui/linhas-teclado)
      data-enter-segue
      onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
      className={cn("block resize-none overflow-hidden", className)} />
  );
}

// Desktop: Descrição (com a observação embaixo) | Qtd | Unitário | Total | (excluir) — linhas compactas, tipo planilha
// Celular: a quantidade é estreita, e o unitário e o total dividem o resto: a 390, "128.450,90" cabe inteiro nos dois
const COLUNAS = "grid grid-cols-[3.75rem_minmax(0,1fr)_minmax(0,1fr)] sm:grid-cols-[minmax(0,1fr)_4.5rem_7.25rem_7.25rem_2rem] gap-x-2 sm:gap-x-3";
const rotuloCelular = "block sm:sr-only text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-0.5";

/** Uma linha da tabela: redesenha só quando alguma das `deps` muda (a quantidade delas é sempre a mesma) */
const Linha = memo(function Linha({ desenhar }: { deps: readonly unknown[]; desenhar: () => React.ReactNode }) { return <>{desenhar()}</>; },
  (a, b) => a.deps.length === b.deps.length && a.deps.every((d, i) => Object.is(d, b.deps[i])));

export function ItensTabela({ titulo, dica, labelAdicionar, catalogo, itens, onChange, tabela, tabelaDoClienteId = null, podeAlterarPrecoTabela = false, cadastro, totalEditavel = false, extraLinha, infoLinha, dependenciasDaLinha, onAdicionadoDoCatalogo, regraMateriais, nome, chaveDaLinha, comGrupo = false, cadastros, rotuloBusca }: ItensTabelaProps) {
  // ERRO NO CAMPO: os erros das células ("servicos.2.quantidade") e o da lista ("servicos") vêm do formulário
  const form = useErrosCtx();
  const idErro = useId();
  const chave = (i: number, campo: string) => `${chaveDaLinha ? chaveDaLinha(i) : `${nome}.${i}`}.${campo}`;
  const erroDe = (k: string) => (nome && form ? form.erroDe(k) : undefined);
  const erroLista = nome ? erroDe(nome) : undefined;
  useEffect(() => { if (nome && form) form.registrarRotulo(nome, titulo); }, [nome, titulo, form]);
  // Entrou um item: o "adicione ao menos um" some
  useEffect(() => { if (erroLista && itens.length) form?.limpar(nome!); }, [itens.length]); // eslint-disable-line react-hooks/exhaustive-deps
  /** A célula com erro: borda vermelha + aria-invalid + aria-describedby (a mensagem fica embaixo da linha) */
  const celula = (i: number, campo: string) => {
    const k = chave(i, campo);
    const erro = erroDe(k);
    return {
      erro,
      wrapper: { "data-campo-nome": nome ? k : undefined, "data-campo-com-erro": erro ? "" : undefined },
      input: erro ? { "aria-invalid": true as const, "aria-describedby": `${idErro}-${i}-${campo}` } : {},
      classe: erro ? "!border-atrasado ring-1 ring-atrasado/30" : "",
    };
  };
  // A linha que não foi redesenhada guarda as funções de antes: elas leem daqui a lista, os erros e o `onChange` de agora
  const agora = useRef({ itens, onChange, form, chave });
  agora.current = { itens, onChange, form, chave };
  const limparCelula = (id: string, ...campos: string[]) => {
    const { itens, form, chave } = agora.current;
    if (!nome || !form) return;
    const i = itens.findIndex((x) => x.id === id);
    if (i >= 0) for (const c of campos) if (form.erroDe(chave(i, c))) form.limpar(chave(i, c));
  };
  function atualizar(id: string, patch: Partial<ItemTabela>) {
    if ("descricao" in patch) limparCelula(id, "descricao");
    if ("quantidade" in patch) limparCelula(id, "quantidade");
    if ("valorUnitario" in patch) limparCelula(id, "valorUnitario");
    if ("valorTotal" in patch) limparCelula(id, "valorTotal");
    agora.current.onChange(agora.current.itens.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }
  const comMateriais = (it: ItemTabela) => !!it.materiais?.length;
  // Unitário e quantidade mandam no total; o total digitado manda no unitário.
  // Com materiais (E3.3): unitário/quantidade mudam a BASE (o total segue base + ajuste); o total digitado vira valor manual
  function mudarQuantidade(it: ItemTabela, digitada: number) {
    const quantidade = quantidadeDaLinha(digitada);
    if (comMateriais(it)) return atualizar(it.id, { quantidade, materiais: materiaisDaLinha(it.materiais!, { ...it, quantidade }) });
    atualizar(it.id, { quantidade, valorTotal: totalEditavel ? totalDoUnitario(quantidade, it.valorUnitario) : it.valorTotal });
  }
  function mudarUnitario(it: ItemTabela, valorUnitario: number) {
    if (comMateriais(it)) return atualizar(it.id, { valorUnitario, precoDigitado: true });
    atualizar(it.id, { valorUnitario, precoDigitado: true, valorTotal: totalEditavel ? totalDoUnitario(it.quantidade, valorUnitario) : it.valorTotal });
  }
  function mudarTotal(it: ItemTabela, valorTotal: number) {
    if (comMateriais(it)) return atualizar(it.id, { valorTotal, valorManual: true });
    atualizar(it.id, { valorTotal, valorUnitario: unitarioDoTotal(valorTotal, it.quantidade), precoDigitado: true });
  }
  function remover(id: string) {
    agora.current.onChange(agora.current.itens.filter((it) => it.id !== id));
  }
  // A linha nova recebe o foco no que falta: a descrição ou, já escrita na busca, o preço
  const focar = useRef<{ id: string; campo: string } | null>(null);
  const lista = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const f = focar.current;
    const campo = f && lista.current?.querySelector<HTMLElement>(`[data-linha="${f.id}"] [data-campo="${f.campo}"]`);
    if (!campo) return;
    focar.current = null;
    campo.focus();
  }, [itens]);
  /** A linha sem cadastro: em branco ou com o que a pessoa já digitou na busca */
  function adicionarLivre(descricao = "") {
    const id = novoId();
    focar.current = { id, campo: descricao ? "unitario" : "descricao" };
    onChange([...itens, { id, descricao, quantidade: 1, valorUnitario: 0, ...(comGrupo && { grupo: "SERVICO" as const }) }]);
  }
  /** A linha que o item do cadastro vira, com o preço da tabela do cliente quando há */
  function doCadastro(c: CatalogoItem): ItemTabela {
    const padrao = c.valorPadrao == null ? 0 : Number(c.valorPadrao);
    const tItem = tabela?.itens[c.id];
    let valorUnitario = padrao;
    let bloqueado = false;
    // Sem tabela vinculada: comportamento padrão (sem badge).
    // Com tabela: item presente => "contrato"; ausente (do catálogo geral, embaixo na busca) => "fora_tabela".
    let origemPreco: ItemTabela["origemPreco"] = tabela ? "fora_tabela" : undefined;
    if (tItem) {
      valorUnitario = tItem.valorFinal;
      // Preço de tabela: SEMPRE travado; só quem tem "Alterar preço de tabela" edita (com motivo — lib/precos/trava-tabela)
      bloqueado = !podeAlterarPrecoTabela;
      origemPreco = "contrato";
    }
    return {
      id: novoId(),
      catalogoId: c.id,
      descricao: descricaoDoCatalogo(c.nome, c.descricao),
      quantidade: 1,
      valorUnitario,
      bloqueado,
      origemPreco,
      valorPadraoCadastro: padrao,
      ...(tItem ? { valorTabela: tItem.valorFinal } : {}),
      ...(c.grupo && { grupo: c.grupo }),
    };
  }
  function adicionarDoCatalogo(c: CatalogoItem) {
    const novo = doCadastro(c);
    // No computador, o foco segue para a quantidade do item escolhido (no celular, a pesquisa continua com o teclado)
    if (noComputador()) focar.current = { id: novo.id, campo: "quantidade" };
    onChange([...itens, novo]);
    onAdicionadoDoCatalogo?.(novo, c);
  }

  // Colar de planilha: null = fechado; o texto = o que foi colado na busca
  const [colando, setColando] = useState<string | null>(null);
  const cadastroVisivel = useMemo(() => { const v = catalogoDoCliente(catalogo, tabelaDoClienteId ?? tabela?.id ?? null, tabela?.itens); return [...v.daTabela, ...v.geral]; }, [catalogo, tabela, tabelaDoClienteId]);
  /** O preço da planilha vale; o travado pela tabela do cliente, não. Sem preço na planilha, o do cadastro */
  function linhaColada(i: ItemColado): ItemTabela {
    const c = i.cadastroId ? cadastroVisivel.find((x) => x.id === i.cadastroId) : undefined;
    const base: ItemTabela = c ? doCadastro(c) : { id: novoId(), descricao: i.descricao, quantidade: 1, valorUnitario: 0, grupo: i.tipo };
    const doTexto = i.valorUnitario !== null && !base.bloqueado;
    return {
      ...base, quantidade: i.quantidade, observacao: i.observacao, pavimento: i.pavimento, ambiente: i.ambiente,
      ...(c && semAcento(c.nome) !== semAcento(i.descricao) && { descricao: i.descricao }),
      ...(doTexto && { valorUnitario: i.valorUnitario!, valorTotal: i.valorTotal ?? undefined }),
    };
  }
  function adicionarColados(lista: { linha: ItemTabela; item: ItemColado }[]) {
    setColando(null);
    onChange([...itens, ...lista.map((x) => x.linha)]);
    // Os materiais padrão entram com o serviço sem preço na planilha; com preço, o da planilha já é o fechado
    for (const { linha, item } of lista) {
      const c = item.valorUnitario === null && linha.catalogoId ? cadastroVisivel.find((x) => x.id === linha.catalogoId) : undefined;
      if (c) onAdicionadoDoCatalogo?.(linha, c);
    }
    toast(lista.length === 1 ? "1 item adicionado." : `${lista.length} itens adicionados.`);
  }

  // Mesmo cálculo do servidor (lib/orcamentos/calculo.ts; com materiais, lib/orcamentos/materiais.ts)
  const totalLinha = (it: ItemTabela) => (comMateriais(it) ? valorDaLinha(it, regraMateriais).valorTotal : totalEditavel ? totalDoItem(it) : totalDaLinhaDaFatura(it));
  const depsDaLinha = (it: ItemTabela, i: number) => [
    it, i, catalogo, regraMateriais, totalEditavel, comGrupo, ...["descricao", "quantidade", "valorUnitario", "valorTotal"].map((c) => erroDe(chave(i, c))),
    ...(dependenciasDaLinha ?? [extraLinha, infoLinha]),
  ];
  const subtotal = round2(itens.reduce((acc, it) => acc + totalLinha(it), 0));

  return (
    <div className="space-y-3" {...LINHAS_TECLADO}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="section-title flex items-center gap-1.5">{titulo}{dica && <Dica texto={dica} rotulo={titulo} />}</h3>
        <div className={cn("text-sm", rotuloBusca && !itens.length && "hidden")}>
          <span className="text-ink-muted">Subtotal: </span>
          <span className="font-bold text-ink tabular-nums" data-subtotal-grupo>{formatarMoeda(subtotal)}</span>
        </div>
      </div>

      <div className={cn("border border-surface-border rounded-lg overflow-hidden", rotuloBusca && !itens.length && "hidden")} role="table" aria-label={titulo} ref={lista} data-itens-tabela>
        <div className={cn(COLUNAS, "hidden sm:grid bg-surface-alt border-b border-surface-border px-3 py-1.5")} role="row">
          {["Descrição", "Qtd", "Unitário", "Total"].map((c, i) => (
            <span key={c} role="columnheader" className={cn("font-semibold text-ink-muted text-[11px] uppercase tracking-wider", i > 0 && "text-right")}>{c}</span>
          ))}
          <span role="columnheader" className="sr-only">Ações</span>
        </div>

        {itens.length === 0 && (
          <PrimeiraVez compacto frase="Nenhum item adicionado." />
        )}

        {itens.map((it, i) => (
          <Linha key={it.id} deps={depsDaLinha(it, i)} desenhar={() => {
          const total = totalLinha(it);
          const cDesc = celula(i, "descricao"), cQtd = celula(i, "quantidade"), cUnit = celula(i, "valorUnitario"), cTot = celula(i, "valorTotal");
          const errosDaLinha = ([["descricao", "Descrição", cDesc], ["quantidade", "Qtd", cQtd], ["valorUnitario", "Unitário", cUnit], ["valorTotal", "Total", cTot]] as const).filter(([, , c]) => c.erro);
          const precoTitulo = it.origemPreco === "contrato" && it.valorPadraoCadastro != null && it.valorPadraoCadastro !== Number(it.valorUnitario)
            ? `Padrão ${formatarMoeda(it.valorPadraoCadastro)} · aplicado ${formatarMoeda(Number(it.valorUnitario) || 0)}`
            : undefined;
          const derivada = !!it.derivada;
          const travado = it.bloqueado || derivada;
          // Anotações 01/12: o item do catálogo grava "Nome — descrição" num texto só (como sempre); aqui o nome fica no
          // campo da linha e a descrição cadastrada vai para a linha PRÓPRIA dela, logo abaixo (editável, recompõe o texto)
          const doCatalogo = !derivada && !!it.catalogoId;
          const partes = doCatalogo ? partesEditaveisDoItem(it.descricao, catalogo.find((c) => c.id === it.catalogoId)?.nome) : { nome: it.descricao, detalhe: null };
          return (
            <div key={it.id} className="border-b border-surface-border last:border-b-0">
            <FaixasAntes id={it.id} />
            <div role="row" data-item-linha {...linhaDoTeclado(!!it.descricao.trim())} data-linha={it.id} data-grupo={it.grupo} data-linha-derivada={derivada ? "true" : undefined} data-valor-manual={it.valorManual && comMateriais(it) ? "true" : undefined} className={cn(COLUNAS, "group/linha relative data-[cai=antes]:shadow-[inset_0_2px_0_0_theme(colors.acento.DEFAULT)] data-[cai=depois]:shadow-[inset_0_-2px_0_0_theme(colors.acento.DEFAULT)] gap-y-2 sm:items-center px-3 py-2.5 sm:py-1 hover:bg-surface-alt/40", derivada && "bg-surface-page/60")}>
              <div role="cell" className="col-span-3 sm:col-span-1 min-w-0" {...cDesc.wrapper}>
              <div className="flex items-start sm:items-center gap-2 min-w-0">
                {!derivada && <AlcaDaLinha id={it.id} nome={partes.nome} />}
                <div className="flex-1 min-w-0 flex flex-wrap sm:flex-nowrap items-center gap-x-1.5">
                  <NomeDoItem
                    valor={partes.nome}
                    onChange={(v) => atualizar(it.id, { descricao: doCatalogo ? juntarPartesDoItem(v, partes.detalhe) : v })}
                    placeholder="Descrição do item"
                    aria-label="Descrição do item"
                    data-campo="descricao"
                    readOnly={derivada}
                    {...cDesc.input}
                    className={cn("flex-[1_0_100%] sm:flex-1 min-w-0 w-full bg-transparent text-ink font-medium sm:font-normal focus:outline-none focus:bg-primary-50/30 rounded px-1 py-1 sm:py-0.5 border border-transparent", cDesc.classe)}
                  />
                  {comGrupo && !derivada && (it.catalogoId || it.materiais ? (
                    <span className="inline-flex shrink-0 items-center rounded bg-surface-linha px-1.5 py-1 text-[10px] font-semibold leading-none text-ink-muted" data-grupo-item={it.grupo}>
                      {ROTULO_GRUPO[it.grupo ?? "SERVICO"]}
                    </span>
                  ) : (
                    <select value={it.grupo ?? "SERVICO"} onChange={(e) => atualizar(it.id, { grupo: e.target.value as GrupoItem })} aria-label="Serviço ou produto" data-grupo-item={it.grupo ?? "SERVICO"}
                      className="h-8 shrink-0 rounded border border-surface-border bg-white px-1 text-xs text-ink sm:h-6 focus:outline-none focus:border-acento">
                      <option value="SERVICO">Serviço</option>
                      <option value="PRODUTO">Produto</option>
                    </select>
                  ))}
                  {derivada && (
                    <span className="inline-flex items-center shrink-0 whitespace-nowrap text-[10px] leading-none font-semibold px-1.5 py-1 rounded bg-acento-claro text-acento" title={`${it.derivada!.material ? "Material" : "Peça"} dos materiais do serviço “${it.derivada!.deServico}”: edite lá`} data-peca-de={it.derivada!.deServico} data-derivada-uso={it.derivada!.material ? "MATERIAL" : "PECA"}>
                      {it.derivada!.material ? "Material" : "Peça"} · {it.derivada!.deServico}
                    </span>
                  )}
                  {comMateriais(it) && it.valorManual && (
                    <span className="inline-flex items-center shrink-0 whitespace-nowrap text-[10px] leading-none font-semibold px-1.5 py-1 rounded bg-atencao-claro text-atencao-texto" title="Total digitado na mão: não segue base + materiais">Valor manual</span>
                  )}
                  {it.origemPreco && (
                    <span
                      className={cn(
                        "inline-flex items-center shrink-0 whitespace-nowrap text-[10px] leading-none font-semibold px-1.5 py-1 rounded",
                        it.origemPreco === "contrato" && "bg-ok-claro text-ok-texto",
                        it.origemPreco === "padrao" && "bg-surface-linha text-ink-muted",
                        it.origemPreco === "fora_tabela" && "bg-atencao-claro text-atencao-texto",
                      )}
                    >
                      {it.origemPreco === "contrato"
                        ? "Preço de contrato"
                        : it.origemPreco === "fora_tabela"
                          ? <><AlertTriangle className="w-3 h-3 mr-0.5" aria-hidden />Fora da tabela</>
                          : "Preço padrão"}
                    </span>
                  )}
                </div>
                {!derivada && <button
                  type="button"
                  onClick={() => remover(it.id)}
                  className="sm:hidden p-2 -mr-1 text-ink-muted hover:text-atrasado hover:bg-atrasado-claro rounded transition-colors"
                  title="Excluir"
                  aria-label={`Excluir ${partes.nome || "item"}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>}
              </div>
              {/* A descrição cadastrada do serviço/produto, na linha própria dela (o PDF mostra igual: menor, embaixo do nome) */}
              {doCatalogo && partes.detalhe != null && (
                <DescricaoItem valor={partes.detalhe} nome={partes.nome} onChange={(d) => atualizar(it.id, { descricao: juntarPartesDoItem(partes.nome, d) })} />
              )}
              {/* Observação: logo abaixo da descrição, discreta (como no PDF). Peça dos materiais não tem: edita-se lá */}
              {!derivada && (
                <div className="flex flex-wrap items-center gap-x-3 pl-0.5 [&>:not(button):not(label)]:w-full">
                  <ObservacaoItem valor={it.observacao ?? ""} onChange={(v) => atualizar(it.id, { observacao: v })} descricao={partes.nome} />
                  <EquipamentosDaLinha ids={it.equipamentoIds} item={partes.nome} onChange={(ids) => atualizar(it.id, { equipamentoIds: ids })} />
                  <GrupoDaLinha id={it.id} />
                </div>
              )}
              </div>

              <label role="cell" className="block" {...cQtd.wrapper}>
                <span className={rotuloCelular}>Qtd</span>
                {derivada ? (
                  <div className="text-right text-ink px-2 py-1.5 sm:py-0.5 tabular-nums" data-campo="quantidade">{String(round2(Number(it.quantidade) || 0)).replace(".", ",")}</div>
                ) : (
                  <CampoNumero valor={Number(it.quantidade) || 0} onValor={(v) => mudarQuantidade(it, v)} aria-label="Quantidade" data-campo="quantidade" {...cQtd.input} className={cQtd.classe} />
                )}
              </label>

              <label role="cell" className="block" {...cUnit.wrapper}>
                <span className={rotuloCelular}>{comMateriais(it) ? "Unit. base" : "Unitário"}</span>
                {travado ? (
                  <div
                    className="flex items-center justify-end gap-1 bg-surface-alt text-ink-muted rounded px-1.5 py-1.5 sm:py-0.5 cursor-not-allowed"
                    title={derivada ? "Preço da peça: edite nos materiais do serviço" : "Preço definido em contrato: não pode ser alterado"}
                  >
                    {!derivada && <Lock className="w-3 h-3 shrink-0" />}
                    <span className="font-medium tabular-nums">{formatarMoeda(Number(it.valorUnitario) || 0)}</span>
                  </div>
                ) : (
                  <CampoNumero valor={Number(it.valorUnitario) || 0} casas={2} onValor={(v) => mudarUnitario(it, v)} title={precoTitulo} aria-label="Valor unitário" data-campo="unitario" {...cUnit.input} className={cUnit.classe} />
                )}
              </label>

              <label role="cell" className="block" {...cTot.wrapper}>
                <span className={rotuloCelular}>Total</span>
                {totalEditavel && !travado ? (
                  <CampoNumero
                    valor={total}
                    casas={2}
                    onValor={(v) => mudarTotal(it, v)}
                    aria-label="Valor total do item"
                    title={comMateriais(it) ? "Total = base + materiais inclusos. Digitar aqui fixa um valor manual" : "Digite o total: o unitário é recalculado (total ÷ quantidade)"}
                    data-campo="total"
                    {...cTot.input}
                    className={cn("font-semibold", cTot.classe)}
                  />
                ) : (
                  <div className="text-right font-semibold text-ink whitespace-nowrap px-2 max-sm:pl-0 py-1.5 sm:py-0.5 tabular-nums" data-campo="total">{valorSemMoeda(total)}</div>
                )}
              </label>

              <div role="cell" className="hidden sm:flex items-center justify-center">
                {!derivada && <button
                  type="button"
                  onClick={() => remover(it.id)}
                  className="p-1 text-ink-muted hover:text-atrasado hover:bg-atrasado-claro rounded transition-colors"
                  title="Excluir"
                  aria-label={`Excluir ${partes.nome || "item"}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>}
              </div>
            </div>
            {/* A mensagem da célula com erro, logo embaixo da linha (a célula é estreita demais para o texto) */}
            {errosDaLinha.length > 0 && (
              <div className="px-3 pb-2 space-y-0.5" data-erros-linha>
                {errosDaLinha.map(([campo, rotulo, c]) => (
                  <p key={campo} id={`${idErro}-${i}-${campo}`} className="text-xs text-atrasado-texto font-medium" data-erro-campo>{rotulo}: {c.erro}</p>
                ))}
              </div>
            )}
            {infoLinha?.(it, total)}
            {extraLinha && !derivada && <div className="px-3">{extraLinha(it)}</div>}
            </div>
          );
          }} />
        ))}
      </div>

      <div className="space-y-1" data-campo-nome={nome} data-campo-com-erro={erroLista ? "" : undefined}>
      {rotuloBusca && <p className="text-sm font-medium text-ink" aria-hidden>{rotuloBusca}<span className="ml-0.5 text-atrasado">*</span></p>}
      <DestinoDoItem />
      <div className={cn("flex flex-wrap items-center gap-2", rotuloBusca && "lg:max-w-5xl")}>
        <BuscaCatalogo catalogo={catalogo} onSelect={adicionarDoCatalogo} onLivre={adicionarLivre} onColar={comGrupo ? setColando : undefined} placeholder={labelAdicionar} tabela={tabela} tabelaDoClienteId={tabelaDoClienteId ?? tabela?.id ?? null} cadastros={cadastros ?? (cadastro ? [cadastro] : [])} erroId={erroLista ? `${idErro}-lista` : undefined} />
        <button
          type="button"
          onClick={() => adicionarLivre()}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-600 hover:text-primary-700 hover:bg-primary-50 px-3 py-2 rounded-lg transition-colors"
        >
          <Plus className="w-4 h-4" /> Linha em branco
        </button>
        {comGrupo && (
          <button type="button" onClick={() => setColando("")} data-colar-de-planilha
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-primary-600 transition-colors hover:bg-primary-50 hover:text-primary-700 max-sm:min-h-11">
            <ClipboardPaste className="w-4 h-4" aria-hidden /> Colar de planilha
          </button>
        )}
        <AdicionarPavimento />
      </div>
      {colando !== null && <ColarPlanilha inicial={colando} cadastro={cadastroVisivel} linhaDe={linhaColada} totalDe={totalLinha} onAdicionar={adicionarColados} onFechar={() => setColando(null)} />}
      {erroLista && <p id={`${idErro}-lista`} className="text-xs text-atrasado-texto font-medium" data-erro-campo>{erroLista}</p>}
      </div>
    </div>
  );
}

function BuscaCatalogo({
  catalogo,
  onSelect,
  onLivre,
  onColar,
  placeholder,
  tabela,
  tabelaDoClienteId,
  cadastros,
  erroId,
}: {
  catalogo: CatalogoItem[];
  onSelect: (c: CatalogoItem) => void;
  /** O que não está no cadastro entra como linha comum, com o texto já digitado */
  onLivre: (descricao: string) => void;
  /** Linhas de planilha coladas na busca */
  onColar?: (texto: string) => void;
  placeholder: string;
  tabela?: TabelaPrecoCliente | null;
  tabelaDoClienteId: string | null;
  cadastros: CadastroCatalogo[];
  /** A lista está com erro (nenhum item): a busca fica marcada e descrita pela mensagem */
  erroId?: string;
}) {
  const [query, setQuery] = useState("");
  const [aberto, setAberto] = useState(false);
  /** O cadastro rápido aberto (o índice na lista) e o nome já digitado na busca */
  const [novo, setNovo] = useState<{ i: number; nome: string } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const caixaTexto = useRef<HTMLInputElement>(null);
  // Pelas setas: os itens, "Usar sem cadastrar" e "Novo serviço/produto", na ordem da tela (-1 = nenhum destacado)
  const listaRef = useRef<HTMLDivElement>(null);
  const [ativo, setAtivo] = useState(-1);
  const paradas = () => [...(listaRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
  useEffect(() => {
    paradas().forEach((b, i) => b.toggleAttribute("data-opcao-ativa", i === ativo));
    paradas()[ativo]?.scrollIntoView?.({ block: "nearest" });
  });

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  // Anotações 03/12 (lib/precos/catalogo-cliente): cliente sem tabela vê só o catálogo geral; com tabela, os itens da
  // tabela dele primeiro (com o preço dela) e depois o geral; o item exclusivo da tabela de OUTRO cliente nunca aparece.
  const q = semAcento(query);
  const casa = (c: CatalogoItem) => !q || semAcento(c.nome).includes(q) || semAcento(c.descricao ?? "").includes(q)
    || casaCodigo(c.codigo, q) || (c.codigoOrigem ?? "").toLowerCase().includes(q);
  const visiveis = catalogoDoCliente(catalogo, tabelaDoClienteId, tabela?.itens);
  const daTabela = visiveis.daTabela.filter(casa);
  const geral = visiveis.geral.filter(casa);
  // Até 30 de cada grupo (a busca afina): os da tabela vêm antes, e o geral aparece embaixo mesmo com tabela grande
  const LIMITE = 30;
  const mostrarTabela = daTabela.slice(0, LIMITE);
  const mostrarGeral = geral.slice(0, LIMITE);
  const filtrados = [...mostrarTabela, ...mostrarGeral];
  const restantes = daTabela.length + geral.length - filtrados.length;
  const comGrupos = !!tabelaDoClienteId && daTabela.length > 0;
  const digitado = query.trim();
  const livre = digitado && !filtrados.some((c) => semAcento(c.nome) === q) ? digitado : "";
  const usarLivre = () => { onLivre(digitado); setQuery(""); setAberto(false); };

  return (
    <div className="flex-1 min-w-[240px]" ref={ref} onFocus={(e) => { if (e.target instanceof HTMLInputElement) subirAcimaDoTeclado(ref.current); }}>
      {/* Ícone, campo e lista na mesma caixa */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-subtle pointer-events-none" />
        <input
          type="text"
          ref={caixaTexto}
          data-nova-linha
          role="combobox" aria-expanded={aberto} aria-autocomplete="list" autoComplete="off"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setAberto(true); setAtivo(-1); }}
          // Com erro, o foco que o salvar põe aqui não abre a lista: ela cobria a mensagem. O toque e a digitação abrem
          onFocus={() => { if (!erroId) setAberto(true); }}
          onClick={() => setAberto(true)}
          onPaste={(e) => { const t = e.clipboardData.getData("text/plain"); if (onColar && /[\t\n]/.test(t.trim())) { e.preventDefault(); setAberto(false); onColar(t); } }}
          onKeyDown={(e) => {
            // Enter dentro de um formulário não envia o formulário: escolhe o destacado ou o primeiro item achado (varredura 16/12, 2.4)
            if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
              e.preventDefault();
              const destacado = aberto ? paradas()[ativo] : undefined;
              if (destacado) { setAtivo(-1); destacado.click(); return; }
              const primeiro = q ? filtrados[0] : undefined;
              if (primeiro) { onSelect(primeiro); setQuery(""); setAberto(false); }
            } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (!aberto) { setAberto(true); setAtivo(0); return; }
              // Com algo digitado, o primeiro achado já é o do Enter: a seta parte dele
              const n = paradas().length, de = ativo < 0 && q && filtrados.length ? 0 : ativo;
              if (n) setAtivo(e.key === "ArrowDown" ? Math.min(de + 1, n - 1) : Math.max(de - 1, 0));
            } else if (e.key === "Escape" && aberto) {
              // Fecha só a lista: o Esc seguinte é da tela
              e.preventDefault(); e.stopPropagation(); setAberto(false); setAtivo(-1);
            } else if (e.key === "Tab") { setAberto(false); setAtivo(-1); }
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          aria-invalid={erroId ? true : undefined} aria-describedby={erroId}
          className={cn(
            "w-full bg-white border rounded-lg pl-9 pr-9 py-2 text-sm text-ink placeholder:text-ink-subtle focus:outline-none focus:ring-4 transition-all",
            erroId ? "border-atrasado focus:border-atrasado focus:ring-atrasado/15" : "border-surface-border focus:border-primary-500 focus:ring-primary-500/10",
          )}
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-ink-subtle hover:text-ink"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        {aberto && (
          <div ref={listaRef} className="absolute z-20 left-0 right-0 top-full mt-1 max-h-64 overflow-y-auto bg-white border border-surface-border rounded-lg shadow-card-hover [&_[data-opcao-ativa]]:bg-primary-50">
            {filtrados.length === 0 && (
              <p className="px-3 py-3 text-xs text-ink-subtle italic">
                {catalogo.length === 0 && cadastros.length === 1
                  ? `Nenhum ${cadastros[0].entidade.singular} cadastrado.`
                  : "Nenhum item encontrado."}
              </p>
            )}
            {comGrupos && mostrarTabela.length > 0 && <CabecalhoGrupo data-grupo-busca="tabela">{tabela?.nome ? `Tabela “${tabela.nome}”` : "Tabela do cliente"}</CabecalhoGrupo>}
            {mostrarTabela.map((c) => <OpcaoCatalogo key={c.id} c={c} tabela={tabela} onClick={() => { onSelect(c); setQuery(""); setAberto(false); }} />)}
            {comGrupos && mostrarGeral.length > 0 && <CabecalhoGrupo data-grupo-busca="geral">Catálogo geral</CabecalhoGrupo>}
            {mostrarGeral.map((c) => <OpcaoCatalogo key={c.id} c={c} tabela={tabela} onClick={() => { onSelect(c); setQuery(""); setAberto(false); }} />)}
            {restantes > 0 && (
              <p className="px-3 py-2 text-xs text-ink-subtle border-t border-surface-border" data-catalogo-restantes>
                {`Mais ${restantes}. ${q ? "Continue digitando" : "Digite o nome ou o código"} para achar.`}
              </p>
            )}
            {/* Sem cadastro (só nesta lista) e o cadastro rápido, no rodapé do dropdown */}
            {(cadastros.length > 0 || livre) && (
              <div className="sticky bottom-0 divide-y divide-surface-border border-t border-surface-border bg-surface-alt">
                {livre && (
                  <button type="button" onClick={usarLivre} data-item-livre
                    className="w-full flex items-center gap-2 px-3 py-2.5 text-left text-sm font-semibold text-primary-600 hover:bg-primary-50">
                    <Plus className="w-4 h-4 shrink-0" /><span className="min-w-0 break-words">Usar “{livre}” sem cadastrar</span>
                  </button>
                )}
                {cadastros.map((c, i) => (
                  <BotaoCadastroRapido key={c.entidade.singular} cadastro={c} semItens={catalogo.length === 0} variosCadastros={cadastros.length > 1}
                    nome={filtrados.length === 0 ? query.trim() : ""} onAbrir={(nome) => { caixaTexto.current?.focus({ preventScroll: true }); setNovo({ i, nome }); setAberto(false); }} />
                ))}
              </div>
            )}
          </div>
        )}

      </div>

      {cadastros.map((c, i) => (
        <CadastroRapidoModal
          key={c.entidade.singular}
          aberto={novo?.i === i}
          onFechar={() => setNovo(null)}
          titulo={`Novo ${c.entidade.singular}`}
          contexto="no catálogo"
          campos={c.campos}
          linkCadastroCompleto={c.link}
          valoresIniciais={novo?.nome ? { nome: novo.nome } : {}}
          criar={async (v) => {
            const item = await c.criar(v);
            // Já entra no orçamento como item selecionado
            onSelect(item);
            setQuery("");
            return { value: item.id, label: item.nome };
          }}
          onCriado={() => setNovo(null)}
        />
      ))}

    </div>
  );
}

/** "Novo serviço" / "Novo produto" no rodapé da busca (só para quem pode criar) */
function BotaoCadastroRapido({ cadastro, nome, semItens, variosCadastros, onAbrir }: {
  cadastro: CadastroCatalogo; nome: string; semItens: boolean; variosCadastros: boolean; onAbrir: (nome: string) => void;
}) {
  if (!usePodeCriar(cadastro.permissao)) return null;
  const tipo = cadastro.entidade.singular;
  return (
    <button type="button" onClick={() => onAbrir(nome)}
      className="w-full flex items-center gap-2 px-3 py-2.5 text-sm font-semibold text-primary-600 hover:bg-primary-50">
      <Plus className="w-4 h-4" />
      {nome ? `Criar “${nome}”${variosCadastros ? ` como ${tipo}` : ""}` : semItens && !variosCadastros ? "Cadastrar agora" : `Novo ${tipo}`}
    </button>
  );
}

function CabecalhoGrupo({ children, ...resto }: { children: React.ReactNode; "data-grupo-busca": string }) {
  return (
    <p {...resto} className="sticky top-0 z-[1] px-3 py-1 bg-surface-alt border-b border-surface-border text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
      {children}
    </p>
  );
}

/** Uma opção da busca: código, nome, descrição (com o código de origem, se tiver) e o preço — o da tabela do cliente quando o item está nela. */
function OpcaoCatalogo({ c, tabela, onClick }: { c: CatalogoItem; tabela?: TabelaPrecoCliente | null; onClick: () => void }) {
  const t = tabela?.itens[c.id];
  const valor = t ? t.valorFinal : c.valorPadrao != null ? Number(c.valorPadrao) : null;
  return (
    <button
      type="button"
      onClick={onClick}
      data-opcao-catalogo={c.id}
      className="w-full text-left px-3 py-2 hover:bg-primary-50 border-b border-surface-border last:border-0 flex items-center justify-between gap-3"
    >
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink truncate">
          {c.codigo != null && <span className="font-mono text-xs text-ink-muted mr-1.5" data-codigo-item>{c.codigo}</span>}
          {c.nome}
          {c.grupo && <span className="ml-1.5 text-xs font-normal text-ink-muted" data-grupo-opcao={c.grupo}>{ROTULO_GRUPO[c.grupo]}</span>}
        </p>
        {(c.descricao || c.codigoOrigem) && (
          <p className="text-xs text-ink-muted truncate">{[c.codigoOrigem && `Cód. origem ${c.codigoOrigem}`, c.descricao].filter(Boolean).join(" · ")}</p>
        )}
      </div>
      <span className={cn(
        "text-xs font-mono shrink-0",
        valor == null ? "text-ink-subtle italic" : t ? "text-success-700 font-semibold" : "text-ink-muted",
      )} data-preco-tabela={t ? "" : undefined}>
        {valor != null ? formatarMoeda(valor) : "—"}
      </span>
    </button>
  );
}
