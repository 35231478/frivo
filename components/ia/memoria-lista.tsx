"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, Pencil, Trash2 } from "lucide-react";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { AbasEmBloco } from "@/components/listagem/abas-em-bloco";
import { CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { CaixasEscolhas } from "@/components/listagem/filtro-escolhas";
import { LinhaPesquisa } from "@/components/listagem/linha-pesquisa";
import { SelectFiltro } from "@/components/listagem/listagem-ui";
import { BuscaSimplesUrl, ConteudoUrl, ListaUrl, PaginacaoUrl, TabelaProUrl, useListaUrl } from "@/components/listagem/lista-url";
import { MaisFiltros } from "@/components/listagem/mais-filtros";
import type { ColunaPro } from "@/components/listagem/tabela-pro";
import { confirmar, toast } from "@/components/ui/avisos";
import { BuscaSelect, type OpcaoBusca } from "@/components/ui/busca-select";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { Drawer } from "@/components/ui/drawer";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { AcoesComBotao, ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { Select } from "@/components/ui/select";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { StatusPill } from "@/components/ui/status-pill";
import { FORMAS_DA_PARCELA } from "@/lib/financeiro/parcelas";
import { ehApelido, lerRegraDeVencimento } from "@/lib/ia/memoria";
import { ABAS_MEMORIA, OPCOES_TIPO_MEMORIA, SITUACAO_MEMORIA, type AbaMemoria } from "@/lib/ia/memoria-lista";
import type { LinhaMemoria } from "@/lib/ia/memoria-server";
import { TAMANHO_OPERACIONAL } from "@/lib/listagem";
import { PLANILHA } from "@/lib/planilha";
import { cn, formatarData, formatarDataHora, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";

const AJUDA = "Regras aprendidas com as correções feitas nos cartões da Frivo IA. Depois de três correções iguais, o cartão pergunta, e só o Sim grava. Preço, senha e dado bancário nunca são aprendidos.";
const COLUNAS: ColunaPro[] = [
  { id: "quando", titulo: "Vale para", dica: "O nome dito na frase, o cliente ou todos os clientes", ordenar: "quando", obrigatoria: true, minimo: 150, classe: "truncate" },
  { id: "usa", titulo: "Usa", ordenar: "usa", minimo: 160, classe: "truncate" },
  { id: "tipo", titulo: "Regra", ordenar: "tipo", largura: 176, classe: "truncate" },
  { id: "onde", titulo: "Onde é usada", largura: 190, classe: "truncate", saiSemEspaco: 1 },
  { id: "por", titulo: "Confirmada por", ordenar: "por", largura: 150, classe: "truncate" },
  { id: "em", titulo: "Confirmada em", ordenar: "em", largura: 152 },
  { id: "usos", titulo: "Usos", ordenar: "usos", largura: 72, alinhar: "direita" },
  { id: "ultimo", titulo: "Último uso", largura: 168, classe: "truncate" },
  { id: "situacao", titulo: "Situação", ordenar: "situacao", largura: 112 },
  { id: "acoes", titulo: "Ações", fixa: true, grudada: true, largura: 104, alinhar: "direita" },
];

const Traco = () => <span className={PLANILHA.apagado}>—</span>;
const Situacao = ({ l }: { l: LinhaMemoria }) => (
  <span className="inline-flex items-center gap-1">
    <StatusPill tom={l.situacao === "RECUSADA" ? "previsto" : l.parada ? "atencao" : "ok"} data-situacao-memoria={l.situacao}>{SITUACAO_MEMORIA(l)}</StatusPill>
    {l.parada && l.situacao === "ATIVA" && <Dica rotulo="Não usada" lado="esquerda" texto="O cadastro da regra está inativo ou foi excluído. Editar ou excluir a regra." />}
  </span>
);
function UltimoUso({ l }: { l: LinhaMemoria }) {
  if (!l.ultimoUso) return <Traco />;
  const texto = [formatarData(l.ultimoUso.em), l.ultimoUso.rotulo].filter(Boolean).join(" · ");
  return l.ultimoUso.href ? <Link prefetch={false} href={l.ultimoUso.href} className={cn(PLANILHA.apagado, "hover:text-primary-600 hover:underline")} title={texto}>{texto}</Link> : <span className={PLANILHA.apagado}>{texto}</span>;
}

async function pedir(id: string, metodo: "PUT" | "DELETE", corpo?: object): Promise<string | null> {
  try {
    const r = await fetch(`/api/ia/memoria/${encodeURIComponent(id)}`, { method: metodo, ...(corpo && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }) });
    if (r.ok) return null;
    return ((await r.json().catch(() => null)) as { erro?: string } | null)?.erro ?? "Não foi possível salvar. Tente de novo.";
  } catch { return "Sem conexão. Tente de novo."; }
}

function Editar({ l, equipes, onFechar, onSalvo }: { l: LinhaMemoria; equipes: OpcaoBusca[]; onFechar: () => void; onSalvo: () => void }) {
  const r = l.tipo === "vencimento" ? lerRegraDeVencimento(l.valor) : null;
  const [dito, setDito] = useState(l.dito ?? ""), [valor, setValor] = useState(l.parada && !r && l.tipo !== "forma_pagamento" ? "" : l.valor);
  const [modo, setModo] = useState(r?.modo ?? "dias"), [n, setN] = useState(String(r?.n ?? ""));
  const [erro, setErro] = useState(""), [salvando, setSalvando] = useState(false);
  const novo = l.tipo === "vencimento" ? `${modo}:${n}` : valor;

  async function salvar() {
    if (l.tipo === "vencimento" && !lerRegraDeVencimento(novo)) return setErro(modo === "dia" ? "Informe um dia de 2 a 28." : "Informe de 0 a 180 dias.");
    if (!novo) return setErro("Escolha o que a regra usa.");
    setSalvando(true); setErro("");
    const falha = await pedir(l.id, "PUT", { valor: novo, ...(ehApelido(l.tipo) && { dito: dito.trim() }) });
    setSalvando(false);
    if (falha) return setErro(falha);
    toast("Regra salva."); onSalvo();
  }
  return (
    <Drawer aberto onFechar={onFechar} titulo={l.rotulo} tamanho="pequena"
      rodape={<><Button variant="outline" onClick={onFechar} disabled={salvando}>Cancelar</Button><Button onClick={() => void salvar()} loading={salvando} data-salvar-memoria>Salvar</Button></>}>
      <div className="space-y-4" data-editar-memoria={l.id}>
        {ehApelido(l.tipo)
          ? <FormField label="Nome dito" required><Input value={dito} maxLength={60} onChange={(e) => setDito(e.target.value)} disabled={salvando} data-dito-memoria /></FormField>
          : <div><p className="mb-1.5 text-sm font-medium text-ink">Vale para</p><p className="text-sm text-ink">{l.quando}</p></div>}
        {l.tipo === "cliente" && <FormField label="Cliente" required><ClienteCombobox value={valor} onChange={(id) => setValor(id)} initialLabel={valor ? l.usa : ""} disabled={salvando} semCriar soDoTipo /></FormField>}
        {l.tipo === "produto" && <FormField label="Produto" required><SeletorCadastro entidade="produtos" valor={valor} onChange={(v) => setValor(v)} vazio="Selecione" semCriar disabled={salvando} /></FormField>}
        {l.tipo === "equipe" && <FormField label="Equipe" required><BuscaSelect value={valor} onChange={setValor} options={equipes} placeholder="Selecione" rotulo="Equipe" disabled={salvando} /></FormField>}
        {l.tipo === "forma_pagamento" && (
          <FormField label="Forma de pagamento" required>
            <Select value={valor} onChange={(e) => setValor(e.target.value)} disabled={salvando}>{FORMAS_DA_PARCELA.map((f) => <option key={f} value={f}>{LABELS_FORMA_PAGAMENTO[f]}</option>)}</Select>
          </FormField>
        )}
        {l.tipo === "vencimento" && (
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Vencimento" required>
              <Select value={modo} onChange={(e) => setModo(e.target.value as "dias" | "dia")} disabled={salvando} data-modo-vencimento><option value="dias">Dias depois da fatura</option><option value="dia">Dia do mês</option></Select>
            </FormField>
            <FormField label={modo === "dia" ? "Dia" : "Dias"} required><Input inputMode="numeric" value={n} maxLength={3} onChange={(e) => setN(e.target.value.replace(/\D/g, ""))} disabled={salvando} data-n-vencimento /></FormField>
          </div>
        )}
        {erro && <p role="alert" className="text-sm text-atrasado-texto">{erro}</p>}
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-surface-border pt-3 text-sm">
          {[["Onde é usada", l.onde], [l.situacao === "ATIVA" ? "Confirmada por" : "Recusada por", l.por], ["Em", formatarDataHora(l.em)], ["Usos", String(l.usos)]].map(([k, v]) => (
            <div key={k} className="contents"><dt className="text-ink-muted">{k}</dt><dd className="text-ink">{v}</dd></div>
          ))}
        </dl>
      </div>
    </Drawer>
  );
}

function Conteudo({ linhas, contagem, aba, q, total, pagina, porPagina, nenhuma, semTabela, pessoas, equipes }: MemoriaListaProps) {
  const { navegar, limpar } = useListaUrl();
  const sp = useSearchParams(), router = useRouter();
  const [editando, setEditando] = useState<LinhaMemoria | null>(null), [ocupada, setOcupada] = useState<string | null>(null);
  const valor = (k: string) => sp.get(k) ?? "";
  const filtros: FiltroDef[] = [
    { id: "tipo", label: "Regra", params: ["tipo"], etiqueta: () => `Regra: ${OPCOES_TIPO_MEMORIA.filter((o) => valor("tipo").split(",").includes(o.value)).map((o) => o.label).join(", ")}`,
      render: () => <CaixasEscolhas rotulo="Regra" opcoes={OPCOES_TIPO_MEMORIA} valor={valor("tipo")} onChange={(v) => navegar({ tipo: v })} /> },
    { id: "por", label: "Confirmada por", params: ["por"], etiqueta: () => `Confirmada por: ${valor("por")}`,
      render: () => <SelectFiltro rotulo="Confirmada por" valor={valor("por")} onChange={(v) => navegar({ por: v || null })} vazio="Todos" opcoes={pessoas.map((p) => ({ value: p, label: p }))} className="w-full max-w-none" /> },
  ];

  async function fazer(l: LinhaMemoria, metodo: "PUT" | "DELETE", feito: string, corpo?: object) {
    setOcupada(l.id);
    const falha = await pedir(l.id, metodo, corpo);
    setOcupada(null);
    if (falha) return toast(falha, "erro");
    toast(feito); router.refresh();
  }
  async function excluir(l: LinhaMemoria) {
    if (await confirmar({ titulo: "Excluir regra?", mensagem: `${l.quando}: ${l.usa}. A Frivo IA volta a perguntar depois de três novas correções.`, confirmarTexto: "Excluir", perigo: true })) await fazer(l, "DELETE", "Regra excluída.");
  }
  const acoes = (l: LinhaMemoria) => (
    <MenuAcoes rotulo={`Ações: ${l.quando}`} semIcones ocupado={ocupada === l.id} largura="min-w-32" dadosGatilho={{ "data-acoes-memoria": l.id }}>
      {(fechar) => (
        <>
          {l.situacao === "RECUSADA" && <ItemMenu id="usar" icone={Check} onClick={() => { fechar(); void fazer(l, "PUT", "Regra ativa.", { usar: true }); }}>Usar</ItemMenu>}
          <ItemMenu id="editar" icone={Pencil} onClick={() => { fechar(); setEditando(l); }}>Editar</ItemMenu>
          <ItemMenu id="excluir" icone={Trash2} perigo onClick={() => { fechar(); void excluir(l); }}>Excluir</ItemMenu>
        </>
      )}
    </MenuAcoes>
  );

  return (
    <div className="space-y-3" data-pagina-memoria>
      <CabecalhoLista titulo="Memória da empresa" voltar="/configuracoes?aba=empresa" ajuda={<Dica rotulo="Memória da empresa" lado="direita" texto={AJUDA} />} />
      {semTabela && <p role="alert" className="text-sm text-atencao-texto" data-memoria-sem-tabela>A memória da empresa ainda não está disponível. Fale com o suporte do Frivo.</p>}
      {nenhuma ? (
        <div className="card"><PrimeiraVez frase="Nenhuma regra aprendida." texto="Depois de três correções iguais num cartão da Frivo IA, ele pergunta se deve passar a fazer assim." data-memoria-vazia /></div>
      ) : (
        <>
          <LinhaPesquisa busca={<BuscaSimplesUrl placeholder="Pesquisar" rotulo="Pesquisar na memória da empresa" />} maisFiltros={<MaisFiltros filtros={filtros} navegar={navegar} />} />
          <FiltrosAplicados filtros={filtros} navegar={navegar} onLimpar={limpar} comMenu />
          <div>
            <AbasEmBloco rotulo="Situação das regras" valor={aba} onChange={(id) => navegar({ aba: id === "ativas" ? null : id, pagina: null })} abas={ABAS_MEMORIA.map((a) => ({ ...a, numero: contagem[a.id] }))} />
            <div className="overflow-hidden border-x border-b border-surface-border bg-white">
              <ConteudoUrl>
                {linhas.length === 0 ? <SemResultado busca={q} frase={q || filtros.some((f) => valor(f.id)) ? undefined : aba === "recusadas" ? "Nenhuma regra recusada." : "Nenhuma regra ativa."} data-lista-vazia /> : (
                  <TabelaProUrl tela="memoria-da-empresa" padrao="em" dirPadrao="desc" colunas={COLUNAS} colunasNoCabecalho atributos={{ "data-tabela-memoria": true }}
                    cartoes={(
                      <ul className="divide-y divide-surface-border" data-cartoes>
                        {linhas.map((l) => (
                          <li key={l.id} className="space-y-1 px-4 py-3" data-cartao={l.id}>
                            <div className="flex items-start justify-between gap-3">
                              <p className="min-w-0 break-words font-semibold text-ink">{l.quando}</p>
                              <Situacao l={l} />
                            </div>
                            <p className="break-words text-sm text-ink">{l.usa}</p>
                            <p className="text-xs text-ink-muted">{l.rotulo} · {l.onde}</p>
                            <div className="flex items-end justify-between gap-3">
                              <p className="min-w-0 text-xs text-ink-muted">
                                <span className="block">{l.situacao === "ATIVA" ? "Confirmada" : "Recusada"} por {l.por} em {formatarData(l.em)}</span>
                                {l.ultimoUso && <span className="block">{l.usos === 1 ? "1 uso" : `${l.usos} usos`} · <UltimoUso l={l} /></span>}
                              </p>
                              {acoes(l)}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                    linhas={linhas.map((l) => ({
                      id: l.id, aoAbrir: () => setEditando(l), atributos: { "data-regra": l.id }, titulos: { quando: l.quando, usa: l.usa, onde: l.onde, por: l.por },
                      celulas: {
                        quando: <span className={PLANILHA.nome}>{l.quando}</span>,
                        usa: <span className="text-ink">{l.usa}</span>,
                        tipo: <span className={PLANILHA.apagado}>{l.rotulo}</span>,
                        onde: <span className={PLANILHA.apagado}>{l.onde}</span>,
                        por: <span className={PLANILHA.apagado}>{l.por}</span>,
                        em: <span className={PLANILHA.data} title={formatarDataHora(l.em)}>{formatarData(l.em)}</span>,
                        usos: <span className={PLANILHA.numero}>{l.usos}</span>,
                        ultimo: <UltimoUso l={l} />,
                        situacao: <Situacao l={l} />,
                        acoes: <AcoesComBotao>{acoes(l)}</AcoesComBotao>,
                      },
                    }))} />
                )}
              </ConteudoUrl>
              <div className="border-t border-surface-border px-4 py-3">
                <PaginacaoUrl total={total} pagina={pagina} porPagina={porPagina} rotulo="regras" padrao={TAMANHO_OPERACIONAL} />
              </div>
            </div>
          </div>
        </>
      )}
      {editando && <Editar l={editando} equipes={equipes} onFechar={() => setEditando(null)} onSalvo={() => { setEditando(null); router.refresh(); }} />}
    </div>
  );
}

export interface MemoriaListaProps {
  linhas: LinhaMemoria[]; contagem: Record<AbaMemoria, number>; aba: AbaMemoria; q: string;
  total: number; pagina: number; porPagina: number;
  /** A empresa ainda não tem regra nenhuma */
  nenhuma: boolean;
  /** O SQL da memória ainda não foi aplicado */
  semTabela: boolean;
  pessoas: string[]; equipes: OpcaoBusca[];
}

/** Configurações › Memória da empresa: as regras aprendidas, na lista padrão (pesquisa, Mais filtros, abas com contagem e tabela) */
export function MemoriaLista(p: MemoriaListaProps) {
  return <ListaUrl chave="memoria-da-empresa" qAtual={p.q} navegacao={["aba"]}><Conteudo {...p} /></ListaUrl>;
}
