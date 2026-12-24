"use client";

import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowDownUp, ArrowUp, Info, Pencil, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { confirmar, toast } from "@/components/ui/avisos";
import { StatusPill } from "@/components/ui/status-pill";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { AcoesComBotao, ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { CampoCadastro } from "@/components/cadastros/campo-cadastro";
import { SeletorCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { SEM_PERMISSAO_CONCILIAR } from "@/lib/financeiro/conciliacao-permissao";
import {
  DIAS_APROXIMADA, ROTULO_TIPO_AUTOMACAO, TIPOS_AUTOMACAO, type Automacao, type PreferenciasComAutomatica, type TipoAutomacao,
} from "@/lib/financeiro/conciliacao";
import {
  CAMPOS_CONDICAO, CAMPOS_CONDICAO_DOCUMENTO, condicaoPorExtenso, errosDasCondicoes, MAX_CONDICOES, MAX_TEXTO_CONDICAO, MODELOS_AUTOMACAO, MODELOS_AUTOMACAO_DOCUMENTO,
  operadoresDe, ROTULO_CAMPO_CONDICAO, ROTULO_CONDICAO_DOCUMENTO, ROTULO_OPERADOR, type CampoCondicaoDocumento, type CondicaoAutomacao, type OperadorCondicao,
} from "@/lib/financeiro/conciliacao-regras";
import { MSG_AUTOMATICA } from "@/lib/financeiro/conciliacao-automatica";
import { ErroAoCarregar, PrimeiraVez } from "@/components/ui/sem-dado";

const INTERRUPTOR = "relative inline-flex h-[26px] w-[46px] shrink-0 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-acento focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed";

/** O liga e desliga sem rótulo à vista (o rótulo é o cabeçalho da coluna e o nome da linha) */
function Chave({ ligada, onMudar, rotulo, desabilitada, nome }: { ligada: boolean; onMudar: (v: boolean) => void; rotulo: string; desabilitada: boolean; nome: string }) {
  return (
    <button type="button" role="switch" aria-checked={ligada} aria-label={rotulo} disabled={desabilitada} onClick={() => onMudar(!ligada)} data-chave={nome}
      className={cn(INTERRUPTOR, ligada ? "bg-acento" : "bg-surface-border")}>
      <span className={cn("pointer-events-none inline-block h-[22px] w-[22px] mt-[2px] rounded-full bg-white shadow-md transition-transform", ligada ? "translate-x-[22px]" : "translate-x-[2px]")} />
    </button>
  );
}

type AbaConfigurar = "automacoes" | "preferencias";

/**
 * Configuração da conciliação automática, em tela cheia como no Conta Azul: Automações (as regras) e Preferências (os
 * dois tipos de par, com Sugerir o par e Ativar conciliação). Vale para todas as contas da empresa.
 */
export function ConfigurarConciliacao({ aberto, onFechar, preferencias }: { aberto: boolean; onFechar: () => void; preferencias: PreferenciasComAutomatica }) {
  const [aba, setAba] = useState<AbaConfigurar>("automacoes");
  // A aba volta para a primeira só quando a janela abre (não a cada atualização da tela atrás)
  useEffect(() => { if (aberto) setAba("automacoes"); }, [aberto]);
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Configuração da conciliação automática" telaCheia="cartao">
      <div className="card p-4 pt-2 space-y-5" data-janela-configurar data-cartao-janela>
        <div className="flex gap-6 border-b border-surface-border" role="tablist">
          {([["automacoes", "Automações"], ["preferencias", "Preferências"]] as const).map(([k, r]) => (
            <button key={k} type="button" role="tab" aria-selected={aba === k} onClick={() => setAba(k)} data-aba-configurar={k}
              className={cn("-mb-px border-b-2 px-1 pb-2 text-sm font-semibold", aba === k ? "border-primary-600 text-primary-700" : "border-transparent text-ink-muted hover:text-ink")}>{r}</button>
          ))}
        </div>
        {aba === "automacoes" ? <Automacoes aberto={aberto} onFechar={onFechar} /> : <Preferencias preferencias={preferencias} onFechar={onFechar} />}
      </div>
    </Modal>
  );
}

const TIPOS_DE_PAR = [
  { id: "exata", titulo: "Correspondência exata", regra: "Mesmo valor e mesma data.", sugerir: "exata", conciliar: "conciliarExata" },
  { id: "aproximada", titulo: "Correspondência aproximada", regra: `Mesmo valor, até ${DIAS_APROXIMADA} dias antes ou depois.`, sugerir: "aproximada", conciliar: "conciliarAproximada" },
] as const;

function Preferencias({ preferencias, onFechar }: { preferencias: PreferenciasComAutomatica; onFechar: () => void }) {
  const podeConc = usePermissoes().pode("financeiro", "conciliar");
  const router = useRouter();
  const [p, setP] = useState(preferencias);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => setP(preferencias), [preferencias]);
  async function salvar() {
    setSalvando(true);
    try {
      const r = await gravarConferindoMudanca("/api/financeiro/conciliacao/preferencias", { ...p, antes: preferencias });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      toast("Preferências salvas.");
      onFechar();
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setSalvando(false); }
  }
  return (
    <div className="space-y-4" data-preferencias>
      <div>
        <h3 className="text-sm font-semibold text-ink">Ative a conciliação automática</h3>
        <p className="text-sm text-ink-muted mt-0.5">{MSG_AUTOMATICA.dica}</p>
      </div>
      <div className="rounded-card border border-surface-border divide-y divide-surface-border">
        <div className="hidden sm:grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_8rem_9rem] gap-4 bg-surface-alt px-4 py-2 text-xs font-medium text-ink-muted">
          <span>Tipo de configuração</span><span>Regra</span><span className="text-center">Sugerir o par</span><span className="text-center">Ativar conciliação</span>
        </div>
        {TIPOS_DE_PAR.map((t) => (
          <div key={t.id} className="grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_8rem_9rem] gap-x-4 gap-y-2 px-4 py-3 items-center" data-tipo-par={t.id}>
            <span className="text-sm font-medium text-ink">{t.titulo}</span>
            <span className="text-sm text-ink-muted">{t.regra}</span>
            {([["Sugerir o par", t.sugerir], ["Ativar conciliação", t.conciliar]] as const).map(([rotulo, campo]) => (
              <span key={campo} className="flex items-center justify-between sm:justify-center gap-3">
                <span className="sm:hidden text-sm text-ink">{rotulo}</span>
                <Chave ligada={p[campo]} onMudar={(v) => setP((x) => ({ ...x, [campo]: v }))} rotulo={`${rotulo}: ${t.titulo}`} desabilitada={!podeConc} nome={campo} />
              </span>
            ))}
          </div>
        ))}
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="outline" onClick={onFechar}>Cancelar</Button>
        <Button onClick={salvar} loading={salvando} disabled={!podeConc} title={podeConc ? undefined : SEM_PERMISSAO_CONCILIAR} data-salvar-preferencias>Salvar</Button>
      </div>
    </div>
  );
}

const campoAut = "w-full h-10 px-3 rounded-lg border border-surface-border bg-white text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary-500";
const CONDICAO_VAZIA: CondicaoAutomacao = { campo: "DESCRICAO", operador: "CONTEM", valor: "" };

/** O mesmo editor serve às regras da conciliação e às de Importações: mudam a rota, a permissão, os campos e os textos */
const ESCOPOS = {
  extrato: {
    rota: "/api/financeiro/conciliacao/automacoes", acao: "conciliar", semPermissao: SEM_PERMISSAO_CONCILIAR,
    campos: CAMPOS_CONDICAO as readonly CampoCondicaoDocumento[], rotulos: ROTULO_CAMPO_CONDICAO as Partial<Record<CampoCondicaoDocumento, string>>, campoInicial: "DESCRICAO" as CampoCondicaoDocumento,
    modelos: MODELOS_AUTOMACAO as readonly ModeloAutomacao[], intro: "Regras para lançar o que se repete no extrato: tarifa, combustível, rendimento.",
    ordem: "Quando mais de uma regra serve para a linha do banco, vale a que está mais em cima.",
    sozinha: "Cria e concilia sozinha", aviso: "Criar e conciliar sozinha vale só para as próximas importações.",
    chave: "Criar o lançamento e conciliar sozinha", chaveDica: "Desligada, a regra só preenche o lançamento novo.",
    exemplo: "Ex.: posto shell, posto ipiranga", exemploNome: "Ex.: Tarifas do banco", descricaoVazia: "A do banco",
  },
  documento: {
    rota: "/api/contas-pagar/importacoes/automacoes", acao: "fluxoCaixa", semPermissao: "Sem permissão para lançar despesas. Fale com o administrador.",
    campos: CAMPOS_CONDICAO_DOCUMENTO, rotulos: ROTULO_CONDICAO_DOCUMENTO as Partial<Record<CampoCondicaoDocumento, string>>, campoInicial: "CONTRAPARTE" as CampoCondicaoDocumento,
    modelos: MODELOS_AUTOMACAO_DOCUMENTO as readonly ModeloAutomacao[], intro: "Regras para os documentos que se repetem: energia, telefone, contabilidade.",
    ordem: "Quando mais de uma regra serve para o documento, vale a que está mais em cima.",
    sozinha: "Cria a conta sozinha", aviso: "Criar a conta sozinha vale só para os próximos documentos lidos.",
    chave: "Criar a conta sozinha", chaveDica: "Só com o documento lido por inteiro e sem outro lançamento parecido. Desligada, a regra só preenche.",
    exemplo: "Ex.: energia, saneamento", exemploNome: "Ex.: Conta de luz", descricaoVazia: "A do documento",
  },
} as const;
interface ModeloAutomacao { id: string; titulo: string; texto: string; tipo: TipoAutomacao; nome: string; valor: string }
export type EscopoRegras = keyof typeof ESCOPOS;
interface FormAutomacao {
  id?: string; nome: string; tipo: TipoAutomacao; condicoes: CondicaoAutomacao[]; descricao: string; categoriaId: string; contraparteId: string; centroCustoId: string; conciliar: boolean; ativo: boolean;
}
const AUTOMACAO_VAZIA: Omit<FormAutomacao, "condicoes"> = { nome: "", tipo: "DESPESA", descricao: "", categoriaId: "", contraparteId: "", centroCustoId: "", conciliar: false, ativo: true };

const nomeDaRegra = (a: Pick<Automacao, "nome" | "texto">) => a.nome || a.texto;
/** As condições da regra, para a lista e para o Editar (a regra antiga vira uma condição só, a do texto dela) */
const condicoesDe = (a: Automacao): CondicaoAutomacao[] => (a.condicoes.length ? a.condicoes : [{ campo: "DESCRICAO", operador: "CONTEM", valor: a.texto }]);

/**
 * Automações: com as condições valendo (até 10, todas), a regra preenche o Novo lançamento da linha do banco e, se a
 * pessoa ligar, cria o lançamento e concilia sozinha ao importar. Valem na ordem da lista: a primeira que casa decide.
 */
export function Automacoes({ aberto, onFechar, escopo = "extrato" }: { aberto: boolean; onFechar?: () => void; escopo?: EscopoRegras }) {
  const e = ESCOPOS[escopo];
  const podeConc = usePermissoes().pode("financeiro", e.acao), semPermissao = e.semPermissao;
  const router = useRouter();
  const categorias = useCadastro("categorias-financeiras");
  const [lista, setLista] = useState<Automacao[] | null>(null);
  const [erro, setErro] = useState("");
  const [form, setForm] = useState<FormAutomacao | null>(null);
  const [ordenando, setOrdenando] = useState<Automacao[] | null>(null);
  const [salvandoOrdem, setSalvandoOrdem] = useState(false);

  const carregar = useCallback(async () => {
    setErro("");
    try {
      const r = await fetch(e.rota);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível carregar as automações. Tente de novo."); return; }
      setLista(d.automacoes);
    } catch { setErro("Sem conexão. Tente de novo."); }
  }, [e.rota]);
  useEffect(() => { if (aberto) { setForm(null); setOrdenando(null); void carregar(); } }, [aberto, carregar]);

  const nomeCategoria = (id: string | null) => (id ? categorias.itens.find((c) => c.id === id)?.nome ?? "—" : "Sem categoria");

  async function excluir(a: Automacao) {
    if (!(await confirmar({ titulo: "Excluir automação?", mensagem: `A regra "${nomeDaRegra(a)}" deixa de valer. O que ela já lançou continua.`, confirmarTexto: "Excluir", perigo: true }))) return;
    const r = await fetch(`${e.rota}/${encodeURIComponent(a.id)}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { toast("Não foi possível excluir. Tente de novo.", "erro"); return; }
    toast("Automação excluída.");
    await carregar();
    router.refresh();
  }
  const mover = (i: number, para: number) => setOrdenando((l) => { if (!l || para < 0 || para >= l.length) return l; const n = [...l]; const [x] = n.splice(i, 1); n.splice(para, 0, x); return n; });
  async function salvarOrdem() {
    if (!ordenando) return;
    setSalvandoOrdem(true);
    try {
      const r = await fetch(`${e.rota}/ordem`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: ordenando.map((a) => a.id) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      toast("Ordem salva.");
      setOrdenando(null);
      await carregar();
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setSalvandoOrdem(false); }
  }

  if (form) return <FormularioAutomacao escopo={escopo} inicial={form} onVoltar={() => setForm(null)} onSalva={async () => { setForm(null); await carregar(); router.refresh(); }} />;

  if (ordenando) {
    return (
      <div className="space-y-4" data-ordenar-automacoes>
        <div>
          <h3 className="text-sm font-semibold text-ink">Ordenar automações</h3>
          <p className="text-sm text-ink-muted mt-0.5">{e.ordem}</p>
        </div>
        <ol className="rounded-card border border-surface-border divide-y divide-surface-border">
          {ordenando.map((a, i) => (
            <li key={a.id} className="flex items-center gap-3 px-4 py-2.5" data-ordem-automacao={a.id}>
              <span className="w-6 text-sm tabular-nums text-ink-muted">{i + 1}</span>
              <span className="min-w-0 flex-1 text-sm text-ink break-words">{nomeDaRegra(a)}</span>
              <button type="button" onClick={() => mover(i, i - 1)} disabled={i === 0} aria-label={`Subir ${nomeDaRegra(a)}`} className="p-2 rounded-lg border border-surface-border text-ink-muted hover:text-ink disabled:opacity-40" data-subir><ArrowUp className="w-4 h-4" /></button>
              <button type="button" onClick={() => mover(i, i + 1)} disabled={i === ordenando.length - 1} aria-label={`Descer ${nomeDaRegra(a)}`} className="p-2 rounded-lg border border-surface-border text-ink-muted hover:text-ink disabled:opacity-40" data-descer><ArrowDown className="w-4 h-4" /></button>
            </li>
          ))}
        </ol>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOrdenando(null)}>Cancelar</Button>
          <Button onClick={() => void salvarOrdem()} loading={salvandoOrdem} data-salvar-ordem>Salvar ordem</Button>
        </div>
      </div>
    );
  }

  const condicaoInicial = (valor = ""): CondicaoAutomacao => ({ ...CONDICAO_VAZIA, campo: e.campoInicial, valor });
  const nova = (inicial: Omit<FormAutomacao, "condicoes"> & { condicoes?: CondicaoAutomacao[] } = AUTOMACAO_VAZIA) => setForm({ condicoes: [condicaoInicial()], ...inicial });
  const Acoes = ({ a }: { a: Automacao }) => (
    <MenuAcoes rotulo={`Ações de ${nomeDaRegra(a)}`} largura="min-w-48">
      {(fechar) => (
        <>
          <ItemMenu id="editar-automacao" icone={Pencil} desabilitado={!podeConc} motivo={podeConc ? null : semPermissao} onClick={() => {
            fechar();
            setForm({ id: a.id, nome: nomeDaRegra(a), tipo: a.tipo, condicoes: condicoesDe(a), descricao: a.descricao ?? "", categoriaId: a.categoriaId ?? "", contraparteId: a.contraparteId ?? "", centroCustoId: a.centroCustoId ?? "", conciliar: a.conciliar, ativo: a.ativo });
          }}>Editar automação</ItemMenu>
          <ItemMenu id="excluir-automacao" icone={Trash2} perigo desabilitado={!podeConc} motivo={podeConc ? null : semPermissao} onClick={() => { fechar(); void excluir(a); }}>Excluir automação</ItemMenu>
        </>
      )}
    </MenuAcoes>
  );
  const Selos = ({ a }: { a: Automacao }) => (
    <span className="flex flex-wrap gap-1.5">
      <StatusPill tom={a.conciliar ? "acento" : "previsto"} tamanho="sm">{a.conciliar ? e.sozinha : "Só preenche"}</StatusPill>
      {!a.ativo && <StatusPill tom="previsto" tamanho="sm">Inativa</StatusPill>}
    </span>
  );
  const Condicoes = ({ a }: { a: Automacao }) => <>{condicoesDe(a).map((c, i) => <span key={i} className="block break-words">{i > 0 && "e "}{i > 0 ? condicaoPorExtenso(c, e.rotulos).replace(/^./, (x) => x.toLowerCase()) : condicaoPorExtenso(c, e.rotulos)}</span>)}</>;
  return (
    <div className="space-y-4" data-lista-automacoes>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm text-ink-muted">{e.intro}</p>
        <div className="flex flex-wrap gap-2">
          {!!lista && lista.length > 1 && <Button size="sm" variant="outline" onClick={() => setOrdenando(lista)} disabled={!podeConc} title={podeConc ? undefined : semPermissao} data-ordenar><ArrowDownUp className="w-4 h-4" />Ordenar automações</Button>}
          <Button size="sm" onClick={() => nova()} disabled={!podeConc} title={podeConc ? undefined : semPermissao} data-nova-automacao><Plus className="w-4 h-4" />Nova automação</Button>
        </div>
      </div>
      {erro && <ErroAoCarregar compacto oque="as automações" motivo={erro} onTentar={() => void carregar()} />}
      {!lista ? !erro && <p className="text-sm text-ink-muted">Carregando…</p> : !lista.length ? (
        <div className="space-y-3" data-automacoes-vazia>
          <PrimeiraVez compacto frase="Nenhuma automação cadastrada." texto="Escolha uma situação comum para começar." />
          <div className="grid gap-3 sm:grid-cols-3">
            {e.modelos.map((m) => (
              <button key={m.id} type="button" disabled={!podeConc} data-modelo-automacao={m.id}
                onClick={() => nova({ ...AUTOMACAO_VAZIA, nome: m.nome, tipo: m.tipo, condicoes: [condicaoInicial(m.valor)] })}
                className="rounded-card border border-surface-border bg-white p-4 text-left hover:border-primary-400 hover:bg-primary-50/50 disabled:opacity-50">
                <span className="block text-sm font-semibold text-ink">{m.titulo}</span>
                <span className="block mt-1 text-xs text-ink-muted">{m.texto}</span>
                <span className="block mt-3 text-sm font-medium text-primary-600">Criar esta regra</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          <ul className="sm:hidden rounded-card border border-surface-border divide-y divide-surface-border" data-cartoes-automacoes>
            {lista.map((a) => (
              <li key={a.id} className="flex items-start gap-2 px-4 py-3 text-sm" data-automacao={a.id}>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="font-medium text-ink break-words">{nomeDaRegra(a)}</p>
                  <p className="text-xs text-ink-muted"><Condicoes a={a} /></p>
                  <p className="text-xs text-ink-muted">{ROTULO_TIPO_AUTOMACAO[a.tipo]} · {nomeCategoria(a.categoriaId)}</p>
                  <Selos a={a} />
                </div>
                <Acoes a={a} />
              </li>
            ))}
          </ul>
          <div className="hidden sm:block overflow-x-auto rounded-card border border-surface-border">
            <table className="w-full text-sm">
              <thead className="bg-surface-alt text-left text-xs text-ink-muted">
                <tr><th className="px-4 py-2 font-medium">Nome</th><th className="px-4 py-2 font-medium">Condições</th><th className="px-4 py-2 font-medium">Lançamento</th><th className="px-4 py-2 font-medium">Ao importar</th><th className="px-4 py-2"><span className="sr-only">Ações</span></th></tr>
              </thead>
              <tbody>
                {lista.map((a) => (
                  <tr key={a.id} className="border-t border-surface-border align-top" data-automacao={a.id}>
                    <td className="px-4 py-2.5 font-medium text-ink">{nomeDaRegra(a)}</td>
                    <td className="px-4 py-2.5 text-ink-muted"><Condicoes a={a} /></td>
                    <td className="px-4 py-2.5 text-ink-muted">{ROTULO_TIPO_AUTOMACAO[a.tipo]}<span className="block">{nomeCategoria(a.categoriaId)}</span></td>
                    <td className="px-4 py-2.5"><Selos a={a} /></td>
                    <td className="px-4 py-2.5 text-right"><AcoesComBotao><Acoes a={a} /></AcoesComBotao></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {onFechar && <div className="flex justify-end pt-2"><Button variant="outline" onClick={onFechar}>Fechar</Button></div>}
    </div>
  );
}

/**
 * Criar regra a partir de uma linha do banco (a tarifa que se repete todo mês), sem sair das pendentes: o mesmo
 * formulário das Automações, já preenchido com a descrição do banco e com o que está no Novo lançamento.
 */
export function RegraDaLinha({ inicial, onFechar, onSalva }: { inicial: FormAutomacao | null; onFechar: () => void; onSalva: () => void }) {
  return (
    <Modal aberto={!!inicial} onFechar={onFechar} titulo="Criar regra para este lançamento" telaCheia>
      {inicial && <div data-regra-da-linha><FormularioAutomacao escopo="extrato" inicial={inicial} onVoltar={onFechar} onSalva={async () => onSalva()} /></div>}
    </Modal>
  );
}

function FormularioAutomacao({ escopo, inicial, onVoltar, onSalva }: { escopo: EscopoRegras; inicial: FormAutomacao; onVoltar: () => void; onSalva: () => Promise<void> }) {
  const t = ESCOPOS[escopo];
  const podeConc = usePermissoes().pode("financeiro", t.acao);
  const categorias = useCadastro("categorias-financeiras");
  const centros = useCadastro("centros-custo");
  const [form, setForm] = useState(inicial);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const mudar = (m: Partial<FormAutomacao>) => setForm((f) => ({ ...f, ...m }));
  const mudarCondicao = (i: number, m: Partial<CondicaoAutomacao>) => setForm((f) => ({ ...f, condicoes: f.condicoes.map((c, j) => (j === i ? { ...c, ...m } : c)) }));
  // O operador da descrição não serve ao valor: trocar o campo recomeça a condição
  const mudarCampo = (i: number, campo: CampoCondicaoDocumento) => mudarCondicao(i, { campo, operador: operadoresDe(campo)[0], valor: "" });

  async function salvar() {
    const e: Record<string, string> = {};
    if (!form.nome.trim()) e.nome = "Informe o nome da regra.";
    for (const [i, m] of Object.entries(errosDasCondicoes(form.condicoes))) e[`condicoes.${i}`] = m;
    if (form.conciliar && !form.categoriaId) e.categoriaId = "Escolha a categoria: a regra cria o lançamento com ela.";
    setErros(e);
    if (Object.keys(e).length) return;
    setSalvando(true);
    try {
      const corpo = {
        nome: form.nome.trim(), tipo: form.tipo, condicoes: form.condicoes, descricao: form.descricao.trim() || null, categoriaId: form.categoriaId || null,
        contraparteId: form.contraparteId || null, centroCustoId: form.centroCustoId || null, conciliar: form.conciliar, ativo: form.ativo,
      };
      const r = await fetch(form.id ? `${t.rota}/${encodeURIComponent(form.id)}` : t.rota, {
        method: form.id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { if (d.campos) setErros(d.campos); toast(d.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      toast(form.id ? "Automação salva." : "Automação criada.");
      await onSalva();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setSalvando(false); }
  }

  const receita = form.tipo === "RECEITA";
  const msg = (k: string) => erros[k] && <span className="block mt-1 text-xs text-atrasado" data-erro-campo={k}>{erros[k]}</span>;
  const obrigatorio = <span className="text-atrasado">*</span>;
  const rotulo = "block text-sm font-medium text-ink mb-1";
  return (
    <div className="space-y-5" data-form-automacao>
      <h3 className="text-base font-semibold text-ink">{form.id ? "Editar automação" : "Nova automação"}</h3>
      <p className="flex items-start gap-2 rounded-lg border border-acento/30 bg-acento-claro px-3 py-2 text-sm text-ink" data-aviso-automacao>
        <Info className="w-4 h-4 mt-0.5 shrink-0 text-acento" aria-hidden />{t.aviso}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className={rotulo}>Nome da regra {obrigatorio}</span>
          <input value={form.nome} onChange={(e) => mudar({ nome: e.target.value })} maxLength={80} placeholder={t.exemploNome} className={campoAut} data-campo-automacao="nome" />
          {msg("nome")}
        </label>
        <label className="block">
          <span className={rotulo}>Tipo {obrigatorio}</span>
          <select value={form.tipo} onChange={(e) => mudar({ tipo: e.target.value as TipoAutomacao, categoriaId: "", contraparteId: "" })} className={campoAut} data-campo-automacao="tipo">
            {TIPOS_AUTOMACAO.map((t) => <option key={t} value={t}>{ROTULO_TIPO_AUTOMACAO[t]}</option>)}
          </select>
        </label>
      </div>

      <fieldset className="rounded-card border border-surface-border p-4 space-y-3" data-condicoes>
        <legend className="px-1 text-sm font-semibold text-ink">Condição</legend>
        <p className="text-xs text-ink-muted">Todas precisam valer. No texto, separe por vírgula para aceitar qualquer um deles.</p>
        {form.condicoes.map((c, i) => (
          <div key={i} className="grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)_2.5rem] gap-2 items-start" data-condicao={i}>
            <label className="block">
              <span className={rotulo}>Quando</span>
              <select value={c.campo} onChange={(e) => mudarCampo(i, e.target.value as CampoCondicaoDocumento)} className={campoAut} data-condicao-campo>
                {t.campos.map((x) => <option key={x} value={x}>{t.rotulos[x]}</option>)}
              </select>
            </label>
            <label className="block">
              <span className={rotulo}>Condição</span>
              <select value={c.operador} onChange={(e) => mudarCondicao(i, { operador: e.target.value as OperadorCondicao })} className={campoAut} data-condicao-operador>
                {operadoresDe(c.campo).map((o) => <option key={o} value={o}>{ROTULO_OPERADOR[o]}</option>)}
              </select>
            </label>
            <label className="block col-span-2 sm:col-span-1">
              <span className={rotulo}>Valor {obrigatorio}</span>
              {c.campo === "VALOR"
                ? <InputDinheiro valor={c.valor === "" ? null : Number(c.valor)} onChange={(v) => mudarCondicao(i, { valor: v == null ? "" : String(v) })} aria-label="Valor da condição" />
                : <input value={c.valor} onChange={(e) => mudarCondicao(i, { valor: e.target.value })} maxLength={MAX_TEXTO_CONDICAO} placeholder={t.exemplo} className={campoAut} data-condicao-valor />}
              {msg(`condicoes.${i}`)}
            </label>
            {form.condicoes.length > 1 && (
              <button type="button" onClick={() => mudar({ condicoes: form.condicoes.filter((_, j) => j !== i) })} aria-label={`Tirar condição ${i + 1}`} data-tirar-condicao
                className="col-span-2 sm:col-span-1 sm:mt-6 h-10 inline-flex items-center justify-center gap-1.5 rounded-lg text-sm text-ink-muted hover:text-atrasado"><Trash2 className="w-4 h-4" /><span className="sm:sr-only">Tirar condição</span></button>
            )}
          </div>
        ))}
        {msg("condicoes")}
        <button type="button" onClick={() => mudar({ condicoes: [...form.condicoes, { ...CONDICAO_VAZIA, campo: t.campoInicial }] })} disabled={form.condicoes.length >= MAX_CONDICOES} data-adicionar-condicao
          title={form.condicoes.length >= MAX_CONDICOES ? `Até ${MAX_CONDICOES} condições.` : undefined}
          className="inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:underline disabled:opacity-50 disabled:no-underline"><Plus className="w-4 h-4" />Adicionar condição</button>
      </fieldset>

      <fieldset className="rounded-card border border-surface-border p-4 space-y-3">
        <legend className="px-1 text-sm font-semibold text-ink">Ação</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <span className={rotulo}>Categoria {form.conciliar && obrigatorio}</span>
            <SeletorCategoria tipo={receita ? "RECEITA" : "DESPESA"} valor={form.categoriaId} onChange={(v) => mudar({ categoriaId: v })} itens={categorias.itens} placeholder={form.conciliar ? "Selecione" : "Opcional"} nome="categoriaId" />
            {msg("categoriaId")}
          </div>
          <div>
            <span className={rotulo}>{receita ? "Cliente" : "Fornecedor"}</span>
            {receita
              ? <ClienteCombobox value={form.contraparteId} onChange={(v) => mudar({ contraparteId: v })} soDoTipo />
              : <CampoCadastro papel="fornecedor" value={form.contraparteId} onChange={(v) => mudar({ contraparteId: v })} placeholder="Opcional" soDoTipo nome="fornecedorId" />}
            {msg("contraparteId")}
          </div>
          <div>
            <span className={rotulo}>Centro de custo</span>
            <SeletorCadastro entidade="centros-custo" valor={form.centroCustoId} itens={centros.itens} vazio="Opcional" onChange={(v) => mudar({ centroCustoId: v })} nome="centroCustoId" />
            {msg("centroCustoId")}
          </div>
          <label className="block">
            <span className={rotulo}>Descrição do lançamento</span>
            <input value={form.descricao} onChange={(e) => mudar({ descricao: e.target.value })} maxLength={300} placeholder={t.descricaoVazia} className={campoAut} data-campo-automacao="descricao" />
          </label>
        </div>
        <div className="border-t border-surface-border" data-conciliar-sozinha>
          <ToggleSwitch checked={form.conciliar} onChange={(v) => mudar({ conciliar: v })} label={t.chave} description={t.chaveDica} />
          <ToggleSwitch checked={form.ativo} onChange={(v) => mudar({ ativo: v })} label="Ativa" />
        </div>
      </fieldset>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="outline" onClick={onVoltar}>Cancelar</Button>
        <Button onClick={() => void salvar()} loading={salvando} disabled={!podeConc} title={podeConc ? undefined : t.semPermissao} data-salvar-automacao>Salvar automação</Button>
      </div>
    </div>
  );
}
