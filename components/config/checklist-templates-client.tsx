"use client";

import { semAcento } from "@/lib/listagem";
import { ExcluirRegistro } from "@/components/exclusao/excluir-registro";
import { toast } from "@/components/ui/avisos";
import { useCallback, useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { Dica } from "@/components/ui/dica";
import { Drawer } from "@/components/ui/drawer";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { SomenteLeitura } from "@/components/config/permissao-config";
import { CampoBusca, SkeletonLista } from "@/components/listagem/listagem-ui";
import { ABAS_ATIVOS_INATIVOS, AbasSituacao, type AbaAtivosInativos } from "@/components/listagem/abas-situacao";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { PLANILHA } from "@/lib/planilha";
import { BOTAO_NOME } from "@/components/ui/acoes-linha";
import { Plus, Pencil, Trash2, Check, ArrowUp, Copy, ListChecks } from "lucide-react";
import { InativarRegistro } from "@/components/ui/inativar-registro";
import { opcoesDoItem } from "@/lib/veiculos/checklist";
import { EXPLICACAO_FREQUENCIA, FREQUENCIAS_CHECKLIST, ROTULO_FREQUENCIA, frequenciaValida, rotuloFrequencia } from "@/lib/veiculos/frequencia-checklist";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

const TIPOS_ITEM = [
  { v: "OK_NOK", l: "OK / NOK" },
  { v: "NIVEL", l: "Níveis (opções)" },
  { v: "TEXTO", l: "Texto livre" },
  { v: "FOTO", l: "Foto" },
];

const AJUDA = "Inativar tira o modelo dos próximos preenchimentos; os já feitos continuam no histórico do veículo. O inativado volta pela aba Inativos.";
const PERMISSAO = "Configurações › gerenciar ou Frota › gerenciar";

const COLUNAS: ColunaPro[] = [
  { id: "nome", titulo: "Nome", obrigatoria: true, minimo: 160 },
  { id: "frequencia", titulo: "Frequência", largura: 120 },
  { id: "itens", titulo: "Itens", largura: 80, alinhar: "direita" },
  { id: "preenchidos", titulo: "Preenchimentos", largura: 130, alinhar: "direita" },
  { id: "acoes", titulo: "Ações", semTitulo: true, fixa: true, largura: 220, alinhar: "direita" },
];

interface ItemForm { id?: string; categoria: string; descricao: string; tipo: string; opcoesStr: string; obrigatorio: boolean }
interface Modelo { id: string; nome: string; descricao?: string | null; frequencia: string; ativo?: boolean; itens?: any[]; _count?: { itens?: number; preenchidos?: number } }

/** A regra do alerta (lib/veiculos/checklist › itemGeraAlerta), dita para quem monta o modelo — no ⓘ dos itens (padrão: não repete embaixo de cada item) */
export const DICA_OPCOES = "A primeira opção é o estado saudável e as demais geram alerta (ex.: “Cheio, Médio, Baixo”). Sem opções, vale “OK, NOK”.";
const ITEM_VAZIO: ItemForm = { categoria: "", descricao: "", tipo: "OK_NOK", opcoesStr: "OK, NOK", obrigatorio: true };
const nItens = (t: Modelo) => t._count?.itens ?? t.itens?.length ?? 0;
const nPreenchidos = (t: Modelo) => t._count?.preenchidos ?? 0;

/**
 * VO-24 (cobertura do operacional): o modelo salvo volta da API com os itens ativos, mas sem o `_count` da lista. Juntar
 * por cima da linha antiga guardava o `_count.itens` de antes, e a coluna Itens só acertava ao recarregar a página.
 */
export function mesclarModeloSalvo<T extends Modelo>(lista: T[], salvo: T, novo: boolean): T[] {
  if (novo) return [...lista, salvo];
  return lista.map((t) => (t.id === salvo.id
    ? { ...t, ...salvo, _count: { ...t._count, ...salvo._count, itens: salvo._count?.itens ?? salvo.itens?.length ?? t._count?.itens } }
    : t));
}

/**
 * Frota › Checklists: os modelos de checklist de veículo, no padrão de lista — busca, tabela no desktop
 * e cartões no celular; criar e editar na gaveta. Novo, Editar e Inativar só para quem tem
 * Configurações › Gerenciar ou Frota › Gerenciar (as mesmas permissões que a rota exige); sem elas, a
 * tela é só leitura. Toda gravação avisa (toast): se o servidor recusa, a lista NÃO muda.
 */
export function ChecklistTemplatesClient() {
  const { pode } = usePermissoes();
  // auditoria 05/12, C6: os modelos do "Checklist obrigatório no app" vêm do servidor (page.tsx): criar, renomear,
  // inativar ou reativar aqui refaz a página para a escolha de lá enxergar a mudança sem recarregar
  const router = useRouter();
  const podeGerenciar = pode("configuracoes", "gerenciar") || pode("veiculos", "gerenciar");
  const [modelos, setModelos] = useState<Modelo[] | null>(null);
  const [editando, setEditando] = useState<string | "novo" | null>(null);
  const erros = useErrosDoFormulario();
  const [salvando, setSalvando] = useState(false);
  const [busca, setBusca] = useState("");
  const [aba, setAba] = useState<AbaAtivosInativos>("ativos");

  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [frequencia, setFrequencia] = useState("DIARIO");
  const [itens, setItens] = useState<ItemForm[]>([]);

  const [erroLista, setErroLista] = useState<string | null>(null);
  const carregar = useCallback(async () => {
    setErroLista(null);
    const r = await fetch("/api/checklist-templates").catch(() => null);
    const d = await r?.json().catch(() => null);
    if (r?.ok && Array.isArray(d)) setModelos(d); else setErroLista(d?.erro ?? "");
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  function abrirNovo() {
    setNome(""); setDescricao(""); setFrequencia("DIARIO"); setItens([{ ...ITEM_VAZIO }]);
    setEditando("novo"); erros.limparTudo();
  }
  function abrir(t: Modelo) {
    setNome(t.nome); setDescricao(t.descricao ?? ""); setFrequencia(t.frequencia);
    setItens((t.itens ?? []).map((i: any) => ({
      id: i.id, categoria: i.categoria, descricao: i.descricao, tipo: i.tipo,
      opcoesStr: (i.opcoes ?? []).join(", "), obrigatorio: i.obrigatorio,
    })));
    setEditando(t.id); erros.limparTudo();
  }

  /** Duplicar: um modelo novo com os mesmos itens (sem id: o original não muda) */
  function duplicar(t: Modelo) {
    abrir(t); setNome(`${t.nome} (cópia)`); setItens((l) => l.map((i) => ({ ...i, id: undefined }))); setEditando("novo");
  }

  const addItem = () => setItens((p) => [...p, { ...ITEM_VAZIO, categoria: p[p.length - 1]?.categoria ?? "" }]);
  const updItem = (i: number, k: keyof ItemForm, v: any) => setItens((p) => p.map((it, idx) => (idx === i ? { ...it, [k]: v } : it)));
  // Tirar ou subir um item muda a posição dos outros: os erros marcados deixam de valer
  const removeItem = (i: number) => { erros.limparTudo(); setItens((p) => p.filter((_, idx) => idx !== i)); };
  const subirItem = (i: number) => {
    erros.limparTudo();
    setItens((p) => {
      if (i === 0) return p;
      const n = [...p]; [n[i - 1], n[i]] = [n[i], n[i - 1]];
      return n;
    });
  };

  async function salvar() {
    // Tudo o que falta de uma vez, cada erro no seu campo
    if (!erros.validar({
      ...(!nome.trim() && { nome: "Informe o nome do modelo." }),
      ...(!itens.length && { itens: "Adicione ao menos um item." }),
      ...Object.fromEntries(itens.flatMap((i, n) => [
        ...(!i.categoria.trim() ? [[`categoria-${n}`, "Informe a categoria."]] : []),
        ...(!i.descricao.trim() ? [[`item-${n}`, "Informe o item."]] : []),
      ])),
    })) return;
    setSalvando(true);
    const payload = {
      nome, descricao, frequencia,
      // id dos itens existentes: o servidor atualiza no lugar (removido vira inativo, não é apagado)
      itens: itens.map((i, idx) => ({
        id: i.id, categoria: i.categoria, descricao: i.descricao, tipo: i.tipo,
        opcoes: (i.tipo === "OK_NOK" || i.tipo === "NIVEL") ? opcoesDoItem({ tipo: i.tipo, opcoes: i.opcoesStr.split(",") }) : [],
        obrigatorio: i.obrigatorio, ordem: idx,
      })),
    };
    try {
      const novo = editando === "novo";
      const res = await fetch(novo ? "/api/checklist-templates" : `/api/checklist-templates/${editando}`, { method: novo ? "POST" : "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      if (!res.ok) { erros.erroDaApi(await res.json().catch(() => null), "Não foi possível salvar o modelo. Tente de novo."); return; }
      const salvo: Modelo = await res.json();
      setModelos((p) => mesclarModeloSalvo(p ?? [], salvo, novo));
      router.refresh(); // C6: o "Checklist obrigatório no app" (lista do servidor) vê o modelo novo/renomeado
      setEditando(null);
      toast(novo ? "Modelo de checklist criado." : "Modelo de checklist salvo.");
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  const q = semAcento(busca);
  const ativos = useMemo(() => (modelos ?? []).filter((t) => t.ativo !== false), [modelos]);
  const inativos = useMemo(() => (modelos ?? []).filter((t) => t.ativo === false), [modelos]);
  const daAba = aba === "inativos" ? inativos : ativos;
  const filtrados = useMemo(() => (q ? daAba.filter((t) => semAcento(t.nome).includes(q)) : daAba), [daAba, q]);
  const somenteLeitura = !podeGerenciar;

  /** Na tabela, Editar e Excluir com o nome à vista; no cartão do celular, os ícones */
  const acoes = (t: Modelo, cartao = false) => (
    <span className={`inline-flex items-center justify-end ${cartao ? "gap-0.5" : "gap-1.5"}`}>
      <button type="button" onClick={() => abrir(t)} aria-label={`${podeGerenciar ? "Editar" : "Ver"} ${t.nome}`} title={podeGerenciar ? "Editar" : "Ver"} data-abrir-modelo={t.id}
        className={cartao ? "p-1.5 text-ink-muted hover:text-primary-600 hover:bg-primary-50 rounded transition-colors" : `${BOTAO_NOME} text-primary-700 hover:border-primary-300 hover:bg-primary-50`}>
        {!cartao ? (podeGerenciar ? "Editar" : "Ver") : podeGerenciar ? <Pencil className="w-4 h-4" aria-hidden /> : <ListChecks className="w-4 h-4" aria-hidden />}
      </button>
      <ExcluirRegistro tipo="checklist-veiculo" id={t.id} nome={t.nome} permitido={podeGerenciar} variante={cartao ? "icone" : "nome"}
        aoExcluir={() => { setModelos((p) => (p ?? []).filter((x) => x.id !== t.id)); setEditando((e) => (e === t.id ? null : e)); }} />
      {podeGerenciar && (
        <button type="button" onClick={() => duplicar(t)} aria-label={`Clonar ${t.nome}`} title="Clonar" data-duplicar-modelo={t.id}
          className="p-1.5 text-ink-muted hover:text-primary-600 hover:bg-primary-50 rounded transition-colors"><Copy className="w-4 h-4" aria-hidden /></button>
      )}
      {/* Inativar e reativar: o botão padrão dos cadastros (impacto: preenchimentos e o bloqueio do
          modelo do checklist diário obrigatório, GET /api/checklist-templates/[id]/impacto) */}
      <InativarRegistro url={`/api/checklist-templates/${t.id}`} modulo="configuracoes" acaoReativar="gerenciar" permitido={podeGerenciar}
        ativo={t.ativo !== false} nome={t.nome} entidade="modelo de checklist" comMotivo={false}
        atributos={t.ativo !== false ? { "data-inativar-modelo": t.id } : { "data-reativar-modelo": t.id }}
        reativarCom={{ metodo: "PUT", corpo: { ativo: true } }}
        avisoConcluido={t.ativo !== false ? "Modelo de checklist inativado. Está na aba Inativos." : "Modelo de checklist reativado."}
        aoConcluir={(ativo) => { setModelos((p) => (p ?? []).map((x) => (x.id === t.id ? { ...x, ativo } : x))); router.refresh(); }} />
    </span>
  );

  return (
    <div className="space-y-4" data-checklists-veiculo>
      <div className="flex items-center gap-2 flex-wrap">
        <AbasSituacao abas={ABAS_ATIVOS_INATIVOS} valor={aba} onChange={setAba} rotulo="Situação dos modelos" className="basis-full"
          contagem={modelos ? { ativos: ativos.length, inativos: inativos.length } : null} />
        <div className="flex-1 min-w-[12rem] max-w-sm">
          <CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar modelo" rotulo="Pesquisar modelo de checklist" atalho={false} />
        </div>
        <Dica texto={AJUDA} rotulo="Checklists de veículo" />
        {podeGerenciar && (
          <Button type="button" onClick={abrirNovo} className="ml-auto shrink-0" data-novo-modelo>
            <Plus className="w-4 h-4" aria-hidden /> Novo modelo
          </Button>
        )}
      </div>

      {erroLista !== null ? (
        <div className="border border-surface-border rounded-lg"><ErroAoCarregar oque="os modelos" motivo={erroLista} onTentar={() => void carregar()} /></div>
      ) : modelos === null ? (
        <div className="border border-surface-border rounded-lg"><SkeletonLista linhas={3} /></div>
      ) : filtrados.length === 0 ? (
        <div className="border border-surface-border rounded-lg">
          {q
            ? <SemResultado busca={busca.trim()} onLimpar={() => setBusca("")} />
            : <PrimeiraVez frase={aba === "inativos" ? "Nenhum modelo inativo." : "Nenhum modelo de checklist cadastrado."} acao={podeGerenciar && aba !== "inativos" && <AcaoVazio rotulo="Novo modelo" onClick={abrirNovo} />} />}
        </div>
      ) : (
        <>
          {/* Celular: cada registro vira um cartão */}
          <ul className="sm:hidden space-y-2" data-cartoes>
              {filtrados.map((t) => (
                <li key={t.id} data-cartao={t.id} className="border border-surface-border rounded-lg bg-white p-3 flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-ink break-words">{t.nome}</p>
                    <dl className="mt-1.5 grid grid-cols-[auto,1fr] gap-x-3 gap-y-0.5 text-xs">
                      <dt className="text-ink-subtle">Frequência</dt><dd className="text-ink">{rotuloFrequencia(t.frequencia)}</dd>
                      <dt className="text-ink-subtle">Itens</dt><dd className="text-ink tabular-nums">{nItens(t)}</dd>
                      <dt className="text-ink-subtle">Preenchimentos</dt><dd className="text-ink tabular-nums">{nPreenchidos(t)}</dd>
                    </dl>
                  </div>
                  <div className="shrink-0">{acoes(t, true)}</div>
                </li>
              ))}
            </ul>
          <TabelaPro
          tela="config-checklists-veiculo" quebra="sm" className="hidden sm:block border border-surface-border rounded-lg overflow-hidden" colunas={COLUNAS} atributos={{ "data-tabela-modelos": true }}
          barra={<span className="text-xs text-ink-muted" data-total-modelos>{filtrados.length} {filtrados.length === 1 ? "modelo" : "modelos"}</span>}
          linhas={filtrados.map((t) => ({
            id: t.id, atributos: { "data-modelo": t.id }, titulos: { nome: t.nome },
            celulas: {
              nome: <span className={PLANILHA.nome}>{t.nome}</span>, frequencia: rotuloFrequencia(t.frequencia),
              itens: <span className="tabular-nums">{nItens(t)}</span>, preenchidos: <span className="tabular-nums">{nPreenchidos(t)}</span>, acoes: acoes(t),
            },
          }))}
        />
        </>
      )}

      {somenteLeitura && <SomenteLeitura permissao={PERMISSAO} />}

      <Drawer
        aberto={!!editando}
        onFechar={() => setEditando(null)}
        titulo={editando === "novo" ? "Novo modelo de checklist" : (nome || "Modelo de checklist")}
        rodape={podeGerenciar ? (
          <>
            <Button type="button" variant="secondary" onClick={() => setEditando(null)}>Cancelar</Button>
            <Button type="button" loading={salvando} onClick={salvar} data-salvar-modelo><Check className="w-4 h-4" aria-hidden /> Salvar</Button>
          </>
        ) : (
          <Button type="button" variant="secondary" onClick={() => setEditando(null)}>Fechar</Button>
        )}
      >
        <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-4" data-form-modelo>
          <ResumoDeErros />
          {somenteLeitura && <SomenteLeitura permissao={PERMISSAO} />}
          <fieldset disabled={somenteLeitura} className="space-y-4 min-w-0">
            <FormGrid cols={3}>
              <FormField label="Nome" name="nome" required className="sm:col-span-2"><Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Checklist diário" data-nome-modelo /></FormField>
              {/* FR 4: a frequência vale. "Sem checklist", o sino e o app do colaborador cobram um checklist por período */}
              <FormField label="Frequência" hint={EXPLICACAO_FREQUENCIA[frequenciaValida(frequencia)]}>
                <Select value={frequencia} onChange={(e) => setFrequencia(e.target.value)} data-frequencia-modelo>
                  {FREQUENCIAS_CHECKLIST.map((f) => <option key={f} value={f}>{ROTULO_FREQUENCIA[f]}</option>)}
                </Select>
              </FormField>
            </FormGrid>
            <FormField label="Descrição"><Input value={descricao} onChange={(e) => setDescricao(e.target.value)} /></FormField>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-ink-muted uppercase flex items-center gap-1">Itens
                <Dica texto={DICA_OPCOES} rotulo="Itens" />
              </p>
              {itens.map((it, i) => (
                <div key={i} className="border border-surface-border bg-white rounded-lg p-3 space-y-3" data-item-modelo>
                  <div className="flex items-start gap-2">
                    <span className="text-xs text-ink-muted w-4 shrink-0 tabular-nums pt-2.5">{i + 1}</span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 flex-1 min-w-0">
                      <FormField label={`Categoria do item ${i + 1}`} name={`categoria-${i}`} rotuloOculto className="min-w-0">
                        <Input value={it.categoria} onChange={(e) => updItem(i, "categoria", e.target.value)} placeholder="Categoria (ex.: Motor)" aria-label={`Categoria do item ${i + 1}`} />
                      </FormField>
                      <FormField label={`Descrição do item ${i + 1}`} name={`item-${i}`} rotuloOculto className="min-w-0">
                        <Input value={it.descricao} onChange={(e) => updItem(i, "descricao", e.target.value)} placeholder="Item (ex.: Nível do óleo)" aria-label={`Descrição do item ${i + 1}`} />
                      </FormField>
                    </div>
                    {podeGerenciar && (
                      <span className="inline-flex items-center shrink-0 pt-1.5">
                        <button type="button" onClick={() => subirItem(i)} disabled={i === 0} aria-label={`Subir o item ${i + 1}`} title="Subir" className="p-1 text-ink-muted hover:text-ink disabled:opacity-30"><ArrowUp className="w-4 h-4" aria-hidden /></button>
                        <button type="button" onClick={() => removeItem(i)} aria-label={`Excluir o item ${i + 1}`} title="Excluir" className="p-1 text-ink-muted hover:text-atrasado"><Trash2 className="w-4 h-4" aria-hidden /></button>
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:pl-6">
                    <Select value={it.tipo} onChange={(e) => updItem(i, "tipo", e.target.value)} aria-label={`Tipo do item ${i + 1}`}>{TIPOS_ITEM.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}</Select>
                    {(it.tipo === "OK_NOK" || it.tipo === "NIVEL") && (
                      <Input value={it.opcoesStr} onChange={(e) => updItem(i, "opcoesStr", e.target.value)} placeholder="Opções separadas por vírgula" aria-label={`Opções do item ${i + 1}`} className="sm:col-span-2" />
                    )}
                    <label className="flex items-center gap-2 text-sm text-ink-muted">
                      <input type="checkbox" checked={it.obrigatorio} onChange={(e) => updItem(i, "obrigatorio", e.target.checked)} className="rounded border-surface-border text-primary-600 focus:ring-primary-500" />
                      Obrigatório
                    </label>
                  </div>
                </div>
              ))}
              {podeGerenciar && (
                <FormField label="Itens do modelo" name="itens" valor={itens.length} rotuloOculto className="items-start">
                  <Button type="button" variant="ghost" onClick={addItem} className="text-xs h-7 px-2.5" data-adicionar-item><Plus className="w-3 h-3" aria-hidden /> Adicionar item</Button>
                </FormField>
              )}
            </div>
          </fieldset>
        </div>
        </ErrosDoFormulario>
      </Drawer>
    </div>
  );
}
