"use client";

import { LogoBanco } from "@/components/financeiro/logo-banco";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Plus } from "lucide-react";
import { BuscaSelect, type OpcaoBusca } from "@/components/ui/busca-select";
import { cn } from "@/lib/utils";
import { chaveHojeBR } from "@/lib/fuso";
import { CADASTROS, type DefCadastro, type EntidadeCadastro } from "@/lib/cadastros/registro";
import { opcoesCadastro, type ItemCadastro } from "@/lib/cadastros/opcoes";
import { SERVICO } from "@/components/cadastro-rapido/definicoes";
import { BotaoEditarNoContexto, CadastroRapidoModal, EdicaoNoContextoModal, usePodeCriar, type CampoRapido, type PermissaoCriar } from "@/components/ui/select-cadastro-rapido";

/**
 * Lista completa de um cadastro (ativos e inativos), para os seletores decidirem o que mostrar.
 * `iniciais`: quando a página já trouxe a lista do servidor, não busca de novo.
 */
export function useCadastro<T extends ItemCadastro = ItemCadastro>(entidade: EntidadeCadastro, iniciais?: T[]) {
  const [itens, setItens] = useState<T[]>(iniciais ?? []);
  const [carregando, setCarregando] = useState(!iniciais);
  const [erro, setErro] = useState("");
  const recarregar = useCallback(async () => {
    setCarregando(true); setErro("");
    try {
      const r = await fetch(`/api/cadastros/${entidade}?ativo=todos`, { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok || !Array.isArray(d)) { setErro(d?.erro ?? `Não foi possível carregar ${CADASTROS[entidade].plural}.`); return; }
      setItens(d as T[]);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setCarregando(false); }
  }, [entidade]);
  useEffect(() => { if (!iniciais) void recarregar(); }, [iniciais, recarregar]);
  return { itens, setItens, carregando, erro, recarregar };
}

/** Mini-formulário do cadastro rápido a partir do registro: só os campos principais (sem grupo). */
export function camposRapidos(def: DefCadastro): CampoRapido[] {
  // Campos booleanos ficam de fora do cadastro rápido (valem o padrão do registro)
  return def.campos.filter((c) => !c.grupo && c.tipo !== "booleano" && c.tipo !== "cadastro").map((c) => ({
    nome: c.key,
    label: c.label,
    obrigatorio: c.obrigatorio,
    placeholder: c.placeholder,
    tipo: c.tipo === "textarea" ? "textarea" : c.tipo === "select" ? "select" : c.tipo === "cor" ? "cor" : "texto",
    opcoes: c.opcoes,
    inputMode: c.tipo === "email" ? "email" : c.tipo === "inteiro" ? "numeric"
      : c.tipo === "moeda" || c.tipo === "numero" ? "decimal" : undefined,
  }));
}

/** O "+ Novo…" do serviço é o mesmo de Orçamentos: nome, unidade e valor. O resto fica no cadastro completo (o link) */
const camposParaCriar = (def: DefCadastro): CampoRapido[] => (def.entidade === "servicos" ? SERVICO.campos : camposRapidos(def));

/** Permissão de criar do registro no formato do cadastro rápido (null = qualquer logado). */
export function permissaoCriarCadastro(def: DefCadastro): PermissaoCriar | undefined {
  return def.permissoes.criar?.map(([modulo, acao]) => ({ modulo, acao }));
}

/** Permissão de editar do registro, no mesmo formato. */
export function permissaoEditarCadastro(def: DefCadastro): PermissaoCriar | undefined {
  return def.permissoes.editar?.map(([modulo, acao]) => ({ modulo, acao }));
}

/** De quem é o cadastro, para o rótulo "Editando o cadastro …": "do cargo", "da categoria de produto". */
export const alvoDoCadastro = (def: DefCadastro) => `d${def.feminino ? "a" : "o"} ${def.singular}`;

/** Carregado só ao abrir: o editor usa o cadastro padrão, que usa este seletor */
const EditorContaFinanceira = dynamic(() => import("@/components/cadastros/editores/editor-conta-financeira").then((m) => m.EditorContaFinanceira), { ssr: false });

/** Os valores atuais do item nos campos do cadastro rápido (como o formulário mostra). */
export function valoresDoItem(def: DefCadastro, item: ItemCadastro): Record<string, string> {
  const registro = item as unknown as Record<string, unknown>;
  return Object.fromEntries(camposRapidos(def).map((c) => {
    const campo = def.campos.find((x) => x.key === c.nome);
    const v = registro[c.nome];
    return [c.nome, v == null ? "" : campo?.formatar ? campo.formatar(String(v)) : String(v)];
  }));
}

/** A conta financeira aparece com o logo do banco no seletor (a opção e o campo escolhido), como na lista de contas */
function iconeDoItem(entidade: EntidadeCadastro, item: ItemCadastro | null) {
  if (entidade !== "contas-bancarias" || !item) return undefined;
  const codigo = typeof item.codigoBanco === "string" ? item.codigoBanco : null;
  const banco = typeof item.banco === "string" ? item.banco : null;
  return <LogoBanco codigoBanco={codigo} banco={banco} semBanco={item.tipo === "CAIXINHA" ? "Caixinha, sem banco" : "Sem banco"} />;
}

/**
 * Seletor padrão de um cadastro (cargo, produto, serviço, categoria…): só ativos para nova
 * escolha; o valor atual continua visível mesmo inativo ("(inativo)"). O valor é o que o
 * registro grava (o id; um cadastro com `chave: "nome"` grava o nome).
 *
 * Princípio 1 (cadastro inline): quem tem a permissão de criar vê "+ Novo …" no fim da lista,
 * que abre o cadastro rápido (campos principais do registro) sem sair da tela — ao salvar, o
 * item criado já fica selecionado. `semCriar` desliga (ex.: filtros de busca).
 *
 * `editavel` (editar no contexto): quem tem a permissão de editar vê um lápis ao lado do seletor, que
 * abre os campos principais do item escolhido sem sair da tela. É edição de REFERÊNCIA — muda o
 * cadastro em todo lugar, e o painel diz isso ("Editando o cadastro do cargo"). Só para cadastros de
 * formulário simples; os de editor próprio continuam no cadastro completo.
 */
export function SeletorCadastro({
  entidade, valor, onChange, itens: itensProp, filtrar, placeholder, vazio, className, disabled, id, nome, semCriar, editavel, aoEditar, aoConhecer, adicionais,
  cadastroSugerido,
}: {
  entidade: EntidadeCadastro;
  valor: string | null | undefined;
  onChange: (valor: string, item: ItemCadastro | null) => void;
  /** Lista já carregada (ativos e inativos); sem ela, o seletor busca sozinho */
  itens?: ItemCadastro[];
  /**
   * Restringe/ordena o que se oferece (ex.: Anotações 03/12, o catálogo que o cliente pode ver —
   * lib/precos/catalogo-cliente). Recebe o valor atual para mantê-lo (editar um registro antigo nunca esvazia o campo).
   */
  filtrar?: (itens: ItemCadastro[], valorAtual: string | null | undefined) => ItemCadastro[];
  /** Primeira opção vazia ("Selecione…"); `vazio` = texto da opção "nenhum" (ex.: "Sem categoria") */
  placeholder?: string;
  vazio?: string;
  className?: string;
  disabled?: boolean;
  id?: string;
  nome?: string;
  /** Sem a opção "+ Novo…" (ex.: seletor usado como filtro) */
  semCriar?: boolean;
  /** Lápis para editar o item escolhido sem sair da tela (edição do cadastro-mãe) */
  editavel?: boolean;
  /** Avisa a tela que o item foi editado aqui (para atualizar o que ela guardou dele) */
  aoEditar?: (item: ItemCadastro) => void;
  /** O item do valor atual, assim que se conhece (também o que já veio escolhido); null = nenhum */
  aoConhecer?: (item: ItemCadastro | null) => void;
  /**
   * Opções de fora do cadastro, no fim da lista e com a seção delas (os colaboradores no seletor de fornecedor da
   * despesa). Escolher uma devolve o valor dela e o item null.
   */
  adicionais?: OpcaoBusca[];
  /**
   * Um cadastro já preenchido para oferecer num botão embaixo do seletor (Ler documento da Nova despesa: o fornecedor
   * da NF-e que não está cadastrado). Salvo, o item novo já fica escolhido. Só com a permissão de criar.
   */
  cadastroSugerido?: { rotulo: string; valores: Record<string, string>; contexto?: string } | null;
}) {
  const def = CADASTROS[entidade];
  const proprio = useCadastro(entidade, itensProp);
  // Itens criados inline quando a página trouxe a lista pronta (itensProp é imutável aqui)
  const [extras, setExtras] = useState<ItemCadastro[]>([]);
  const [modal, setModal] = useState(false);
  // O modal aberto pelo botão do cadastro sugerido (com os valores dele) ou pelo "+ Novo…" da lista (em branco)
  const [comSugestao, setComSugestao] = useState(false);
  // O que foi pesquisado já vai no nome do cadastro novo (também quando a lista achou parecidos)
  const [pesquisado, setPesquisado] = useState("");
  // Itens editados aqui quando a página trouxe a lista pronta (o que foi salvo vale sobre o que veio)
  const [editados, setEditados] = useState<Record<string, ItemCadastro>>({});
  const [editando, setEditando] = useState(false);
  const itens = useMemo(
    () => (itensProp ? [...itensProp, ...extras.filter((e) => !itensProp.some((i) => i.id === e.id))] : proprio.itens).map((i) => editados[i.id] ?? i),
    [itensProp, extras, proprio.itens, editados],
  );
  const carregando = !itensProp && proprio.carregando;
  // Carregando: sem opções (senão o valor atual piscaria como "(cadastro removido)" antes da lista chegar)
  // O valor de uma opção adicional não é do cadastro: não vira "(cadastro removido)"
  const valorAdicional = !!valor && !!adicionais?.some((a) => a.value === valor);
  const opcoes = useMemo(
    () => (carregando ? [] : opcoesCadastro(filtrar ? filtrar(itens, valor) : itens, valorAdicional ? [] : [valor], def.chave, { feminino: def.feminino, porCodigo: def.porCodigo })),
    [carregando, itens, filtrar, valor, valorAdicional, def],
  );
  const textoVazio = vazio ?? placeholder ?? "Selecione…";

  // "+ Novo …": só com a permissão de criar e para cadastros de formulário simples (sem editor próprio)
  const podeCriar = usePodeCriar(permissaoCriarCadastro(def));
  const comCriar = !semCriar && !def.editorProprio && podeCriar;
  // A conta financeira tem editor próprio (os três passos): o "+ Nova…" abre ele aqui mesmo, sem perder o lançamento
  const comConta = !semCriar && podeCriar && entidade === "contas-bancarias";

  const ultimoCriado = useRef<ItemCadastro | null>(null);
  const criar = useCallback(async (valores: Record<string, string>) => {
    const r = await fetch(`/api/cadastros/${entidade}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(valores),
    });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d?.id) throw new Error(d?.erro ?? `Não foi possível criar ${def.feminino ? "a" : "o"} ${def.singular}.`);
    const item = d as ItemCadastro;
    ultimoCriado.current = item;
    if (itensProp) setExtras((s) => [...s, item]);
    else proprio.setItens((s) => [...s, item]);
    return { value: String(item[def.chave] ?? item.id), label: item.nome };
  }, [entidade, def, itensProp, proprio]);

  // Editar no contexto: só cadastro de formulário simples, com a permissão de editar e um item escolhido
  const podeEditar = usePodeCriar(permissaoEditarCadastro(def));
  const escolhido = valor ? opcoes.find((o) => o.valor === valor)?.item ?? null : null;
  const avisarConhecido = useRef(aoConhecer);
  avisarConhecido.current = aoConhecer;
  useEffect(() => { if (!carregando) avisarConhecido.current?.(escolhido); }, [carregando, escolhido]);
  const comEditar = !!editavel && !def.editorProprio && podeEditar && !!escolhido && !disabled && !carregando;
  const editar = useCallback(async (valores: Record<string, string>, alterados: string[]) => {
    if (!escolhido) return;
    const r = await fetch(`/api/cadastros/${entidade}/${escolhido.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(alterados.map((k) => [k, valores[k]]))),
    });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d?.id) throw new Error(d?.erro ?? `Não foi possível salvar ${def.feminino ? "a" : "o"} ${def.singular}.`);
    const item = d as ItemCadastro;
    setEditados((s) => ({ ...s, [item.id]: item }));
    aoEditar?.(item);
    return { value: String(item[def.chave] ?? item.id), label: item.nome };
  }, [entidade, def, escolhido, aoEditar]);
  const Titulo = def.singular[0].toUpperCase() + def.singular.slice(1);

  return (
    <div>
      <div className={comEditar ? "flex items-center gap-1.5" : undefined} data-seletor-com-edicao={comEditar || undefined}>
      {/* Escolha única COM BUSCA (components/ui/busca-select): digitar filtra. Cadastro cresce —
          produto, cliente, equipamento, fornecedor —, então rolar uma lista inteira não serve. */}
      <BuscaSelect
        id={id} nome={nome} className={cn("flex-1 min-w-0", className)} disabled={disabled || carregando}
        value={valor ?? ""} rotulo={Titulo}
        placeholder={carregando ? "Carregando…" : textoVazio}
        atributos={{ "data-seletor-cadastro": entidade }}
        options={[
          ...opcoes.map((o) => ({ value: o.valor, label: o.rotulo, inativo: o.inativo, icone: iconeDoItem(entidade, o.item), atributos: { "data-inativo": o.inativo ? "" : undefined } })),
          ...(carregando ? [] : adicionais ?? []),
        ]}
        acao={(comCriar || comConta) && !carregando ? { rotulo: `${def.feminino ? "Nova" : "Novo"} ${def.singular}…`, onClick: (texto) => { setComSugestao(false); setPesquisado(texto); setModal(true); } } : undefined}
        onChange={(v) => onChange(v, opcoes.find((o) => o.valor === v)?.item ?? null)}
      />
      {comEditar && (
        <BotaoEditarNoContexto rotulo={`Editar ${def.feminino ? "a" : "o"} ${def.singular} selecionad${def.feminino ? "a" : "o"}`} onClick={() => setEditando(true)} />
      )}
      </div>
      {comEditar && escolhido && (
        <EdicaoNoContextoModal
          aberto={editando} onFechar={() => setEditando(false)} escopo="referencia" alvo={alvoDoCadastro(def)}
          campos={camposRapidos(def)} valores={editando ? valoresDoItem(def, escolhido) : {}}
          salvar={editar} onSalvo={() => setEditando(false)} linkCadastroCompleto={def.rota}
          mensagemSucesso={`${Titulo} atualizad${def.feminino ? "a" : "o"}.`}
        />
      )}
      {!itensProp && proprio.erro && <p className="text-xs text-atrasado mt-1">{proprio.erro}</p>}
      {comCriar && cadastroSugerido && !valor && !disabled && !carregando && (
        <button type="button" className="mt-1.5 inline-flex items-center gap-1 text-sm font-medium text-acento hover:underline" data-cadastro-sugerido
          onClick={() => { setComSugestao(true); setModal(true); }}>
          <Plus className="w-4 h-4" aria-hidden />{cadastroSugerido.rotulo}
        </button>
      )}
      {comConta && modal && (
        <EditorContaFinanceira
          aberto item={null} onFechar={() => setModal(false)} hoje={chaveHojeBR()}
          contas={itens.map((i) => ({ id: i.id, nome: i.nome, tipo: typeof i.tipo === "string" ? i.tipo : null, ativo: i.ativo !== false }))}
          onSalvo={(novo) => {
            const item = novo as unknown as ItemCadastro;
            if (itensProp) setExtras((s) => [...s, item]); else proprio.setItens((s) => [...s, item]);
            setModal(false);
            onChange(item.id, item);
          }}
        />
      )}
      {comCriar && (
        <CadastroRapidoModal
          aberto={modal} onFechar={() => setModal(false)}
          titulo={`${def.feminino ? "Nova" : "Novo"} ${def.singular}`}
          contexto={comSugestao ? cadastroSugerido?.contexto : undefined}
          valoresIniciais={comSugestao ? cadastroSugerido?.valores : pesquisado ? { nome: pesquisado } : undefined}
          campos={camposParaCriar(def)} criar={criar} linkCadastroCompleto={def.rota}
          onCriado={(o) => {
            setModal(false);
            onChange(o.value, ultimoCriado.current);
          }}
        />
      )}
    </div>
  );
}
