"use client";

import { useFaixaDeAbas } from "@/components/ui/aba-ativa-visivel";
import { useState } from "react";
import Link from "next/link";
import { MoreHorizontal, Trash2, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { ChevronLeft, FileText, History, Info, Link2, Paperclip, Phone, Plus, QrCode, Wrench, X } from "lucide-react";
import { cn, formatarData, formatarTelefone } from "@/lib/utils";
import { meiosDoContato } from "@/lib/clientes/ficha";
import type { DadosDoLocal } from "@/lib/localizacoes/ficha-server";
import { usePainelSobreLista } from "@/components/listagem/painel-sobre-lista";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { InativarRegistro } from "@/components/ui/inativar-registro";
import { desfazerInativacao } from "@/components/clientes/inativar-conjunto";
import { useExcluirLocal } from "@/components/clientes/excluir-local";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { AtividadesDoCliente } from "@/components/clientes/atividades-cliente";
import { HistoricoDoCadastro } from "@/components/clientes/historico-cadastro";
import { ContatosNoContexto } from "@/components/cadastro-rapido/contatos-no-contexto";
import { UnidadesManager } from "@/components/forms/unidades-manager";
import { AnexosManager } from "@/components/forms/anexos-manager";

const ABAS = [
  ["geral", "Geral", FileText], ["vinculos", "Vínculos", Link2], ["atendimento", "Atendimento", Wrench], ["anexos", "Anexos", Paperclip], ["historico", "Histórico", History],
] as const;
type Aba = (typeof ABAS)[number][0];
export const abaDoLocal = (aba?: string): Aba => ABAS.find(([id]) => id === aba)?.[0] ?? "geral";

/** O local aberto: os dados, o que está ligado a ele, os atendimentos, os anexos e o histórico; os contatos à direita */
export function FichaLocalizacao({ local, cliente, contatos, vinculos, anexos, inativadoCom, abaInicial, podeEditar, verEtiquetas, novaOs = false }: DadosDoLocal & {
  abaInicial?: string; podeEditar: boolean; verEtiquetas: boolean;
  /** Quem pode criar OS abre a Nova OS já com o cliente e o local */
  novaOs?: boolean;
}) {
  const router = useRouter();
  const painel = usePainelSobreLista();
  const [aba, setAba] = useState<Aba>(abaDoLocal(abaInicial));
  const faixaDeAbas = useFaixaDeAbas<HTMLDivElement>(aba);
  // Cada aba busca quando é aberta e continua montada: trocar de aba não perde o que foi digitado na Geral
  const [abertas, setAbertas] = useState<ReadonlySet<Aba>>(() => new Set<Aba>(["geral", abaDoLocal(abaInicial)]));
  const abrir = (a: Aba) => { setAba(a); setAbertas((s) => new Set(s).add(a)); };
  const nomeCliente = cliente.nomeFantasia?.trim() || cliente.nome;
  const totais: Partial<Record<Aba, number>> = { vinculos: vinculos.reduce((s, g) => s + g.total, 0), anexos: anexos?.length ?? 0 };
  // O principal não sai do cadastro: sem Inativar nem Excluir
  const podeSair = !(local.principal && local.ativo);
  const excluir = useExcluirLocal({ local, aoExcluir: () => router.push("/localizacoes"), aoInativar: () => router.refresh() });
  const responsavel = contatos.find((c) => c.id === local.contatoResponsavelId);

  return (
    <div className="space-y-4" data-ficha-localizacao={local.id}>
      <header className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex flex-1 items-start gap-2 min-w-0">
          {!painel && <Link href="/localizacoes" aria-label="Voltar às localizações" className="p-2 -ml-2 rounded-lg text-ink-muted hover:text-ink hover:bg-white"><ChevronLeft className="w-5 h-5" aria-hidden /></Link>}
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-ink tracking-tight break-words flex items-baseline gap-x-3 flex-wrap" data-nome-local>
              <span className="min-w-0">{local.nome}</span>
              <span className="text-xs font-normal italic text-ink-muted">Atualizado em {formatarData(local.atualizadoEm, "dd/MM/yyyy HH:mm")}</span>
            </h1>
            <Link href={`/clientes/${cliente.id}`} className="text-sm text-ink-muted hover:text-primary-600 hover:underline break-words" data-cliente-do-local>{nomeCliente}</Link>
          </div>
        </div>
        <div className="flex items-center gap-2 sm:order-last empty:hidden">
          {podeSair && excluir && (
            <MenuAcoes rotulo="Mais opções" largura="min-w-44" dadosGatilho={{ "data-opcoes-local": "" }} gatilho={<MoreHorizontal className="w-5 h-5" aria-hidden />}
              classeGatilho="inline-flex items-center justify-center w-11 h-11 rounded-lg border border-surface-border bg-white text-ink-muted hover:text-ink">
              {(fechar) => <ItemMenu id="excluir" icone={Trash2} perigo onClick={() => { fechar(); void excluir(); }} dados={{ "data-excluir-local": local.id }}>Excluir</ItemMenu>}
            </MenuAcoes>
          )}
          {painel && (
            <button type="button" onClick={painel.fechar} aria-label="Fechar e voltar à lista" title="Fechar (Esc)" data-fechar-local
              className="inline-flex items-center justify-center w-11 h-11 rounded-lg border border-surface-border bg-white text-ink-muted hover:text-ink">
              <X className="w-5 h-5" aria-hidden />
            </button>
          )}
        </div>
        <div className="flex w-full sm:w-auto items-center gap-2 flex-wrap empty:hidden">
          {verEtiquetas && (
            <Link href={`/qrcodes/imprimir?unidades=${local.id}&de=${encodeURIComponent(`/localizacoes/${local.id}`)}`} className="btn-secondary min-h-[44px]" title="Imprimir as etiquetas dos equipamentos deste local" data-etiquetas-local>
              <QrCode className="w-4 h-4" aria-hidden /> QR Code
            </Link>
          )}
          {novaOs && local.ativo && cliente.ativo && (
            <Link href={`/ordens/nova?clienteId=${cliente.id}&unidadeId=${local.id}`} className="btn-primary min-h-[44px] sm:order-1" data-nova-os-local>
              <Plus className="w-4 h-4" aria-hidden /> Nova OS
            </Link>
          )}
          {!(local.principal && local.ativo) && (
            <InativarRegistro url={`/api/unidades/${local.id}`} modulo="clientes" acaoInativar="editar" acaoReativar="editar"
              ativo={local.ativo} nome={local.nome} entidade="local" variante="botao" comMotivo={false} />
          )}
        </div>
      </header>

      <div ref={faixaDeAbas} role="tablist" aria-label="Localização" className="flex gap-1 border-b border-surface-border overflow-x-auto">
        {ABAS.map(([id, rotulo, Icone]) => (
          <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => abrir(id)} data-aba={id}
            className={cn("inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px whitespace-nowrap",
              aba === id ? "border-primary-500 text-primary-600" : "border-transparent text-ink-muted hover:text-ink")}>
            <Icone className="w-4 h-4" aria-hidden /> {rotulo}
            {(!!totais[id] || (id === "anexos" && !!anexos)) && <span className="text-[10px] bg-surface-alt text-ink-muted px-1.5 py-0.5 rounded-full tabular-nums">{totais[id]}</span>}
          </button>
        ))}
      </div>

      <div role="tabpanel" hidden={aba !== "geral"} data-painel-aba="geral">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] items-start">
          <div className="flex flex-col gap-4 min-w-0">
            {local.principal && local.ativo && (
              <p className="flex items-start gap-2 rounded-card border border-acento/20 bg-acento-claro text-ink px-4 py-3 text-sm" data-aviso-principal>
                <Info className="w-4 h-4 mt-0.5 shrink-0 text-acento" aria-hidden /> Local principal do cliente: não pode ser inativado. Para inativar, torne outro local o principal.
              </p>
            )}
            {!local.ativo && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-surface-border bg-white px-4 py-3 text-sm text-ink" data-aviso-inativo>
                <p>Local inativo: não aparece em novas OS, orçamentos e contratos.{inativadoCom && <span className="block text-ink-muted">Inativado com {inativadoCom}.</span>}</p>
                {inativadoCom && podeEditar && <button type="button" className="btn-secondary min-h-[44px]" onClick={() => void desfazerInativacao(`/api/unidades/${local.id}`, () => router.refresh())} data-desfazer-conjunto><Undo2 className="w-4 h-4" aria-hidden /> Desfazer</button>}
              </div>
            )}
            <ProtegerSaida>
              <UnidadesManager key={`${local.id}-${local.ativo}`} clienteId={cliente.id} unidadesIniciais={[local]} enderecoCliente={cliente} contatos={contatos}
                somenteLeitura={!podeEditar} unico={podeEditar ? local.id : undefined} aoSalvarUnico={() => router.refresh()} />
            </ProtegerSaida>
          </div>
          <aside className="rounded-card border border-surface-border bg-white p-4 space-y-4" data-contatos-local>
            {(local.telefone || responsavel) && (
              <dl className="space-y-3 text-sm">
                {local.telefone && (
                  <div>
                    <dt className="text-xs text-ink-muted">Telefone do local</dt>
                    <dd><a href={`tel:${local.telefone.replace(/\D/g, "")}`} className="inline-flex items-center gap-1.5 text-ink tabular-nums hover:underline"><Phone className="w-3.5 h-3.5 text-ink-muted" aria-hidden />{formatarTelefone(local.telefone)}</a></dd>
                  </div>
                )}
                {responsavel && <div data-responsavel-local><dt className="text-xs text-ink-muted">Contato responsável</dt><dd className="font-medium text-ink">{responsavel.nome}</dd></div>}
              </dl>
            )}
            {podeEditar ? <div data-sem-aviso><ContatosNoContexto clienteId={cliente.id} aoMudar={() => router.refresh()} /></div> : (
              <section className="space-y-2">
                <h2 className="text-xs font-semibold text-ink">Contatos</h2>
                {contatos.length === 0 ? <p className="text-sm text-ink-muted">Nenhum contato cadastrado.</p> : (
                  <ul className="space-y-2">
                    {contatos.map((c) => <li key={c.id} className="text-sm"><p className="font-medium text-ink">{c.nome}</p><p className="text-ink-muted break-words">{meiosDoContato(c).join(" · ")}</p></li>)}
                  </ul>
                )}
              </section>
            )}
          </aside>
        </div>
      </div>

      {abertas.has("vinculos") && (
        <div role="tabpanel" hidden={aba !== "vinculos"} data-painel-aba="vinculos" className="space-y-4">
          {vinculos.length === 0 && <p className="text-sm text-ink-muted">Sem permissão para ver os vínculos. Fale com o administrador.</p>}
          {vinculos.map((g) => (
            <section key={g.id} className="rounded-card border border-surface-border bg-white" data-vinculo={g.id}>
              <h2 className="flex items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-ink border-b border-surface-border">
                <span>{g.titulo} <span className="font-normal text-ink-muted tabular-nums">({g.total})</span></span>
                {g.hrefTodos && g.total > 0 && <Link href={g.hrefTodos} className="text-xs font-medium text-acento hover:underline">Ver todos</Link>}
              </h2>
              {g.itens.length === 0 ? <p className="px-4 py-3 text-sm text-ink-muted">Nenhum registro.</p> : (
                <ul className="divide-y divide-surface-border">
                  {g.itens.map((i) => (
                    <li key={i.id}>
                      <Link prefetch={false} href={i.href} className="block px-4 py-2.5 text-sm hover:bg-surface-page">
                        <span className="font-medium text-ink">{i.titulo}</span>
                        {i.detalhe && <span className="block text-ink-muted break-words">{i.detalhe}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
      {abertas.has("atendimento") && <div role="tabpanel" hidden={aba !== "atendimento"} data-painel-aba="atendimento"><AtividadesDoCliente clienteId={cliente.id} unidadeId={local.id} ativo={aba === "atendimento"} /></div>}
      {abertas.has("anexos") && (
        <div role="tabpanel" hidden={aba !== "anexos"} data-painel-aba="anexos" className="rounded-card border border-surface-border bg-white p-4">
          {anexos ? <AnexosManager base={`/api/unidades/${local.id}/anexos`} anexosIniciais={anexos} somenteLeitura={!podeEditar} /> : <p className="text-sm text-ink-muted">Anexos do local ainda não disponíveis.</p>}
        </div>
      )}
      {abertas.has("historico") && <div role="tabpanel" hidden={aba !== "historico"} data-painel-aba="historico"><HistoricoDoCadastro url={`/api/unidades/${local.id}/alteracoes`} ativo={aba === "historico"} alvo="local" /></div>}
    </div>
  );
}
