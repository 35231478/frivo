"use client";

import { useRef, useState } from "react";
import { AlertTriangle, Loader2, Plus, X } from "lucide-react";
import { EntradaDesconto } from "@/components/orcamento/entrada-desconto";
import { Button } from "@/components/ui/button";
import { BuscaSelect } from "@/components/ui/busca-select";
import { Dica } from "@/components/ui/dica";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { InputNumero } from "@/components/ui/input-numero";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { MAX_PARCELAS } from "@/lib/financeiro/parcelas";
import { chaveHojeBR } from "@/lib/fuso";
import {
  comDescricao, comOpcao, foraDaTabela, issDoCartao, LIMITE_CONDICAO, LIMITE_TEXTO_ORCAR, materiaisDoCartao, metrosDoCartao, planoDoCartao, textoDaOrigem, totaisDoCartao, valoresDoItem,
  type FaltasEntrada, type FaltasOrcar, type FormularioOrcar, type ItemOrcar,
} from "@/lib/ia/orcar";
import { vencimentoDoSaldo } from "@/lib/orcamentos/entrada";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";

/**
 * Frivo IA, "Orçamento pela conversa": os campos do cartão, na ordem da tela Novo orçamento. Cada item mostra de onde veio
 * o preço; em branco, o aviso fica no item. Nada é gravado aqui: quem grava é o Confirmar do cartão
 * (components/ia/cartao-proposta-ia). As contas são as de lib/ia/orcar.
 */
const FORA = "fora-do-cadastro";
/** O nome inteiro, em mais de uma linha: a capacidade do aparelho fica no fim dele */
const NOME_INTEIRO = "[&_.truncate]:whitespace-normal [&_.truncate]:text-left [&_[role=combobox]]:h-auto [&_[role=combobox]]:min-h-10";
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const listar = (l: string[]) => (l.length < 2 ? l[0] ?? "" : `${l.slice(0, -1).join(", ")} e ${l.at(-1)}`);
const numeroBr = (n: number) => n.toLocaleString("pt-BR");

export function FormularioOrcarIA({ valor, onChange, faltas, travado }: {
  valor: FormularioOrcar;
  onChange: (f: FormularioOrcar) => void;
  /** O que o Confirmar achou faltando, no campo de cada coisa */
  faltas: FaltasOrcar | null;
  travado: boolean;
}) {
  // Os materiais do item trocado chegam depois: a mudança parte sempre do valor de agora
  const atual = useRef(valor);
  atual.current = valor;
  const mudar = (v: Partial<FormularioOrcar>) => onChange(comDescricao({ ...atual.current, ...v }));
  const mudarItem = (chave: string, com: (i: ItemOrcar) => ItemOrcar) => mudar({ itens: atual.current.itens.map((i) => (i.chave === chave ? com(i) : i)) });
  const iss = issDoCartao(valor);
  const totais = totaisDoCartao(valor.itens, valor.regra, iss);
  const algumSemPreco = valor.itens.some((i) => i.preco === null);

  return (
    <fieldset disabled={travado} className="mt-2 min-w-0 space-y-3" data-formulario-orcar>
      <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
        <div className="min-w-0"><p className="text-sm font-medium text-ink">Cliente</p><p className="mt-1.5 flex min-h-10 items-center break-words text-ink" data-cliente-orcar>{valor.cliente.nome}</p></div>
        {valor.locais.length > 0 && (
          <FormField label="Local">
            <BuscaSelect rotulo="Local" value={valor.unidadeId} onChange={(unidadeId) => mudar({ unidadeId })} placeholder="Endereço do cliente" disabled={travado}
              options={[...(valor.unidadeId ? [{ value: "", label: "Endereço do cliente" }] : []), ...valor.locais.map((l) => ({ value: l.id, label: l.nome }))]} atributos={{ "data-campo-local": "" }} />
          </FormField>
        )}
      </div>

      <div>
        <p className="text-sm font-medium text-ink">Itens</p>
        <ul className="mt-1 divide-y divide-surface-linha rounded-lg border border-surface-border bg-white">
          {valor.itens.map((i) => (
            <Item key={i.chave} item={i} f={valor} faltas={faltas?.itens[i.chave]} travado={travado} mudar={(com) => mudarItem(i.chave, com)}
              aoTirar={valor.itens.length > 1 ? () => mudar({ itens: atual.current.itens.filter((x) => x.chave !== i.chave) }) : undefined} />
          ))}
        </ul>
        <div className="mt-2 space-y-0.5 pr-3 text-right tabular-nums" data-totais-orcar>
          {totais.valorIss > 0 && <p className="text-ink-muted">ISS ({numeroBr(iss)}%): {formatarMoeda(totais.valorIss)}</p>}
          <p className="font-semibold text-ink">Total: {formatarMoeda(totais.totalGeral)}</p>
          {algumSemPreco && <p className="text-atencao-texto" data-total-parcial>Total sem os itens em branco.</p>}
        </div>
      </div>

      {valor.itens.some(foraDaTabela) && (
        <FormField label="Motivo da alteração do preço de tabela" required error={faltas?.motivo}>
          <Input value={valor.motivoTabela} maxLength={300} onChange={(e) => mudar({ motivoTabela: e.target.value })} data-motivo-orcar />
        </FormField>
      )}

      <Entrada valor={valor.entrada} total={totais.totalGeral} faltas={faltas?.entrada} travado={travado} onChange={(entrada) => mudar({ entrada })} />

      <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))]">
        <FormField label="Prazo de execução dos serviços">
          <Input value={valor.prazo} maxLength={LIMITE_CONDICAO} placeholder="Ex.: 5 dias úteis após aprovação" onChange={(e) => mudar({ prazo: e.target.value })} data-prazo-orcar />
        </FormField>
        <FormField label="Validade do orçamento" formato="data">
          <InputData aria-label="Validade do orçamento" value={valor.validade} onChange={(validade) => mudar({ validade })} disabled={travado} />
        </FormField>
        <FormField label="Garantia dos serviços">
          <Input value={valor.garantiaServico} maxLength={LIMITE_CONDICAO} onChange={(e) => mudar({ garantiaServico: e.target.value })} data-garantia-servico-orcar />
        </FormField>
        <FormField label="Garantia das peças">
          <Input value={valor.garantiaPecas} maxLength={LIMITE_CONDICAO} onChange={(e) => mudar({ garantiaPecas: e.target.value })} data-garantia-pecas-orcar />
        </FormField>
      </div>
      {valor.condicoes && (
        <p className="text-xs text-ink-muted" data-condicoes-orcar>
          {maiuscula(listar(valor.condicoes.quais))} do orçamento {valor.condicoes.codigo}. <AbrirOrcamento id={valor.condicoes.id} codigo={valor.condicoes.codigo} />
        </p>
      )}
      <FormField label="Descrição" dica="Resumo da proposta, exibido ao cliente.">
        <Textarea rows={2} value={valor.descricao} maxLength={LIMITE_TEXTO_ORCAR} onChange={(e) => mudar({ descricao: e.target.value, descricaoDigitada: true })} data-descricao-orcar />
      </FormField>
    </fieldset>
  );
}

function Item({ item: i, f, faltas, travado, mudar, aoTirar }: {
  item: ItemOrcar; f: FormularioOrcar; faltas?: { preco?: string; quantidade?: string }; travado: boolean; mudar: (com: (i: ItemOrcar) => ItemOrcar) => void; aoTirar?: () => void;
}) {
  const [carregando, setCarregando] = useState(false);
  const v = valoresDoItem(i, f.regra);
  const precoTravado = i.tabela !== null && !f.podeAlterarTabela;

  /** Troca o item pelo do cadastro. O serviço traz os materiais e os metros pela mesma consulta da tela Novo orçamento */
  async function trocar(id: string) {
    const o = i.opcoes.find((x) => x.id === id) ?? null;
    const novo = comOpcao(i, o, f.podeAlterarTabela);
    if (o?.tipo !== "SERVICO") { mudar(() => novo); return; }
    setCarregando(true);
    const d = await fetch(`/api/orcamentos/materiais-padrao?${new URLSearchParams({ servicoId: o.id, ...(f.cliente.id && { clienteId: f.cliente.id }) })}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    setCarregando(false);
    // Sem a composição, o total sairia errado: o item fica como estava
    if (d) mudar((x) => ({ ...novo, quantidade: x.quantidade, materiais: materiaisDoCartao(d.materiais), metros: metrosDoCartao(d.metros, i.metros?.linha) }));
  }

  return (
    <li className="space-y-2 px-3 py-2.5" data-item-orcar={i.chave}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {i.opcoes.length > 0 ? (
            <BuscaSelect className={NOME_INTEIRO} rotulo="Item" value={i.catalogoId ?? FORA} onChange={(id) => void trocar(id)} disabled={travado || carregando}
              options={[...i.opcoes.map((o) => ({ value: o.id, label: o.nome })), { value: FORA, label: `${i.dito} (fora do cadastro)` }]} atributos={{ "data-escolha-item": "" }} />
          ) : (
            <Input aria-label="Item" value={i.nome} maxLength={200} onChange={(e) => mudar((x) => ({ ...x, nome: e.target.value, dito: e.target.value }))} data-nome-item />
          )}
        </div>
        {carregando && <Loader2 className="mt-3 h-4 w-4 shrink-0 animate-spin text-ink-subtle" aria-label="Carregando" />}
        {aoTirar && (
          <button type="button" onClick={aoTirar} aria-label={`Tirar ${i.nome}`} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded text-ink-subtle hover:bg-atrasado-claro hover:text-atrasado">
            <X className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <Numero rotulo="Quantidade" erro={faltas?.quantidade} className="w-20">
          <InputNumero aria-label={`Quantidade de ${i.nome}`} valor={i.quantidade} onChange={(quantidade) => mudar((x) => ({ ...x, quantidade }))} disabled={travado} className="text-right" data-quantidade-item />
        </Numero>
        {i.metros && (
          <Numero rotulo="Metros de linha" className="w-28" dica={`Metros de cada unidade. O kit cobre ${numeroBr(i.metros.padrao)} m; o metro a mais soma ${formatarMoeda(i.metros.valor)}.`}>
            <InputNumero aria-label={`Metros de linha de ${i.nome}`} valor={i.metros.linha} disabled={travado} className="text-right" data-metros-item
              onChange={(m) => mudar((x) => (x.metros ? { ...x, metros: { ...x.metros, linha: m ?? x.metros.padrao } } : x))} />
          </Numero>
        )}
        <Numero rotulo="Preço unitário (R$)" erro={faltas?.preco} className="w-32">
          <InputDinheiro semPrefixo placeholder="" aria-label={`Preço unitário de ${i.nome}`} valor={i.preco} disabled={travado || precoTravado} className={cn("text-right", i.preco === null && "border-atencao")} data-preco-item
            onChange={(preco) => mudar((x) => ({ ...x, preco, origem: preco === null ? "SEM" : "DIGITADO" }))} />
        </Numero>
        <div className="ml-auto flex items-baseline gap-2 text-right sm:block"><p className="text-xs text-ink-muted sm:flex sm:h-5 sm:items-center sm:justify-end">Valor total</p><p className="flex items-center justify-end tabular-nums text-ink sm:h-10" data-total-item>{i.preco === null ? "Em branco" : formatarMoeda(v.total)}</p></div>
      </div>
      <p className={cn("flex items-start gap-1.5 text-xs", i.origem === "SEM" ? "text-atencao-texto" : "text-ink-muted")} data-origem-preco={i.origem}>
        {i.origem === "SEM" && <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />}<span className="min-w-0 break-words">{textoDaOrigem(i)}{precoTravado && ", sem alteração neste perfil"}{i.origem === "ORCAMENTO" && i.base && <>. <AbrirOrcamento id={i.base.id} codigo={i.base.codigo} /></>}</span>
      </p>
      {(v.metros > 0 || v.aParte > 0) && (
        <p className="text-xs text-ink-muted" data-inclusos-item>
          {[v.metros > 0 && `Metros a mais: ${formatarMoeda(v.metros)}, dentro do valor total`, v.aParte > 0 && `Materiais e peças à parte: ${formatarMoeda(v.aParte)}, somados no total`].filter(Boolean).join(". ")}
        </p>
      )}
    </li>
  );
}

/** A entrada, opcional e recolhida como na tela Novo orçamento. Com ela, o cartão lista cada vencimento que o cliente vai ler */
function Entrada({ valor: e, total, faltas, travado, onChange }: {
  valor: FormularioOrcar["entrada"]; total: number; faltas?: FaltasEntrada; travado: boolean; onChange: (e: FormularioOrcar["entrada"]) => void;
}) {
  if (!e) {
    const hoje = chaveHojeBR();
    return (
      <Button type="button" variant="secondary" size="sm" data-por-entrada
        onClick={() => onChange({ tipo: "PERCENTUAL", valor: 0, vencimento: hoje, parcelas: 1, primeiro: vencimentoDoSaldo(hoje) })}><Plus className="h-3.5 w-3.5" aria-hidden /> Entrada</Button>
    );
  }
  const plano = e.valor > 0 && !faltas ? planoDoCartao(e, total) : [];
  return (
    <div className="space-y-2" data-entrada>
      <div className="grid items-start gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))]">
        <FormField label="Entrada" required error={faltas?.entrada}>
          <EntradaDesconto rotulo="Entrada" valor={{ tipo: e.tipo, valor: e.valor }} onChange={(d) => onChange({ ...e, tipo: d.tipo, valor: d.valor })} />
        </FormField>
        <FormField label="Data da entrada" required error={faltas?.dataEntrada}>
          <InputData aria-label="Data da entrada" value={e.vencimento} disabled={travado} onChange={(vencimento) => onChange({ ...e, vencimento })} />
        </FormField>
        <FormField label="Parcelas do saldo" required>
          <Select value={String(e.parcelas)} onChange={(x) => onChange({ ...e, parcelas: Number(x.target.value) })} data-parcelas-saldo>
            {Array.from({ length: MAX_PARCELAS - 1 }, (_, k) => <option key={k} value={k + 1}>{k ? `${k + 1} parcelas mensais` : "1 parcela"}</option>)}
          </Select>
        </FormField>
        <FormField label={e.parcelas > 1 ? "Primeiro vencimento do saldo" : "Vencimento do saldo"} required error={faltas?.primeiro}>
          <InputData aria-label="Vencimento do saldo" value={e.primeiro} disabled={travado} onChange={(primeiro) => onChange({ ...e, primeiro })} />
        </FormField>
      </div>
      {plano.length > 1 && (
        <ul className="space-y-0.5 text-xs tabular-nums text-ink-muted" aria-label="Vencimentos" data-plano-orcar>
          {plano.map((p, k) => <li key={k}>{k ? `${k + 1}/${plano.length}` : "Entrada"} · {formatarData(p.vencimento)} · {formatarMoeda(p.valor)}</li>)}
        </ul>
      )}
      <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)} data-tirar-entrada><X className="h-3.5 w-3.5" aria-hidden /> Remover entrada</Button>
    </div>
  );
}

/** O orçamento anterior abre em outra guia: o cartão fica como está */
const AbrirOrcamento = ({ id, codigo }: { id: string; codigo: string }) => (
  <a href={`/orcamentos/${id}`} target="_blank" rel="noopener" className="whitespace-nowrap text-acento hover:underline" data-abrir-base={id}>Abrir {codigo}</a>
);

function Numero({ rotulo, erro, dica, className, children }: { rotulo: string; erro?: string; dica?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <p className="flex h-5 items-center gap-1 whitespace-nowrap text-xs text-ink-muted" aria-hidden={!dica}>{rotulo}{dica && <Dica rotulo={rotulo} texto={dica} />}</p>
      {children}
      {erro && <p className="mt-1 text-xs text-atrasado-texto" role="alert" data-erro-item>{erro}</p>}
    </div>
  );
}
