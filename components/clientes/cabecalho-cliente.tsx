"use client";

import Link from "next/link";
import { AirVent, Calculator, ChevronDown, ChevronLeft, ClipboardPlus, FileSignature, MessageSquareWarning, Pencil, Plus, Printer, Send, Star, X } from "lucide-react";
import { usePainelSobreLista } from "@/components/listagem/painel-sobre-lista";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { StatusPill } from "@/components/ui/status-pill";
import { cn, formatarCpfCnpj, formatarData } from "@/lib/utils";
import type { ItemNovo, SinalCliente } from "@/lib/clientes/cabecalho";

const ICONE_NOVO: Record<ItemNovo["id"], React.ComponentType<{ className?: string }>> = {
  os: ClipboardPlus, equipamento: AirVent, reclamacao: MessageSquareWarning, orcamento: Calculator, contrato: FileSignature, documentacao: Send,
};

// O selo da satisfação: o mesmo ícone Star da lista de clientes (components/clientes/satisfacao-cliente.tsx)
const IconeEstrela = () => <Star className="w-3.5 h-3.5 text-atencao-texto fill-atencao" aria-hidden data-icone-estrela />;

/**
 * Leva H — o cabeçalho da ficha do cliente: voltar, nome, a linha de identificação e só os sinais que importam
 * (lib/clientes/cabecalho). À direita, as ações: na consulta, o botão único "Novo ▾" + Editar + Inativar/Reativar;
 * na edição, Cancelar / Salvar (o formulário passa em `acoes`). Fica preso no topo ao rolar (desktop).
 */
export function CabecalhoCliente({ titulo, subtitulo, voltarHref, voltarRotulo, sinais = [], itensNovo = [], editarHref, inativar, acoes, atualizadoEm, exportar = false }: {
  titulo: string;
  /** Razão social (se o nome mostrado é o fantasia), CPF/CNPJ e cidade — o que existir */
  subtitulo?: string[];
  voltarHref: string;
  voltarRotulo: string;
  sinais?: SinalCliente[];
  itensNovo?: ItemNovo[];
  editarHref?: string | null;
  inativar?: React.ReactNode;
  acoes?: React.ReactNode;
  /** Como no Field: "Atualizado dd/mm/aaaa hh:mm" ao lado do nome (a última gravação do cadastro) */
  atualizadoEm?: Date | string | null;
  /** "Imprimir" (a ficha do cliente para imprimir ou salvar em PDF; "Exportar" na lista baixa xlsx) */
  exportar?: boolean;
}) {
  const sub = (subtitulo ?? []).filter(Boolean);
  // Dentro do painel por cima da lista (como no Field), o X fecha e volta à lista no lugar da seta
  const painel = usePainelSobreLista();
  return (
    <header data-cabecalho-cliente className="md:sticky md:-top-6 z-30 -mx-4 sm:-mx-6 -mt-4 sm:-mt-6 px-4 sm:px-6 pt-5 pb-4 bg-surface-page border-b border-surface-border">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-2 min-w-0 w-full sm:w-auto sm:flex-1">
          {!painel && (
            <Link href={voltarHref} aria-label={voltarRotulo} title={voltarRotulo} data-voltar-cliente
              className="mt-0.5 p-2.5 -m-1 rounded-lg text-ink-muted hover:text-ink hover:bg-white shrink-0">
              <ChevronLeft className="w-5 h-5" />
            </Link>
          )}
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-ink tracking-tight break-words flex items-baseline gap-x-3 flex-wrap" data-titulo-cliente>
              <span className="min-w-0">{titulo}</span>
              {atualizadoEm && <span className="text-xs font-normal italic text-ink-muted" data-atualizado-cliente>Atualizado {formatarData(atualizadoEm, "dd/MM/yyyy HH:mm")}</span>}
            </h1>
            {/* Subtítulo e sinais na mesma linha: o topo fica mais baixo, perto do Field (nome numa linha, o resto em outra) */}
            {(sub.length > 0 || sinais.length > 0) && (
            <div className="flex items-center gap-x-3 gap-y-1.5 flex-wrap mt-1" data-linha-subtitulo-cliente>
            {sub.length > 0 && <p className="min-w-0 text-sm text-ink-muted break-words" data-subtitulo-cliente>{sub.join(" · ")}</p>}
            {sinais.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap" data-sinais-cliente>
                {sinais.map((s) => s.href ? (
                  <Link key={s.id} href={s.href} data-sinal={s.id} title={s.titulo} className="hover:brightness-95">
                    <StatusPill tom={s.tom} className="font-semibold">{s.icone === "estrela" && <IconeEstrela />}{s.rotulo}</StatusPill>
                  </Link>
                ) : (
                  <span key={s.id} title={s.titulo}><StatusPill tom={s.tom} data-sinal={s.id}>{s.icone === "estrela" && <IconeEstrela />}{s.rotulo}</StatusPill></span>
                ))}
              </div>
            )}
            </div>
            )}
          </div>
          {/* No celular, o X fica ao lado do nome (docs/padrao-celular.md, regra 1); as ações, numa linha só */}
          {painel && <BotaoFechar fechar={painel.fechar} className="sm:hidden ml-auto shrink-0" />}
        </div>
        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto sm:justify-end" data-acoes-cliente>
          {acoes}
          {itensNovo.length > 0 && (
            <MenuAcoes rotulo="Novo" largura="min-w-72" dadosGatilho={{ "data-menu-novo": "" }}
              classeGatilho="btn-primary min-h-[44px]"
              gatilho={<><Plus className="w-4 h-4" aria-hidden /> Novo <ChevronDown className="w-4 h-4" aria-hidden /></>}>
              {() => itensNovo.map((i) => (
                <ItemMenu key={i.id} id={`novo-${i.id}`} icone={ICONE_NOVO[i.id]} href={i.href} className="min-h-[44px]">{i.rotulo}</ItemMenu>
              ))}
            </MenuAcoes>
          )}
          {editarHref && (
            <Link href={editarHref} data-editar-cliente className="btn-secondary min-h-[44px]">
              <Pencil className="w-4 h-4" aria-hidden /> Editar
            </Link>
          )}
          {exportar && (
            <button type="button" onClick={() => window.print()} className="btn-secondary min-h-[44px] print:hidden" data-exportar-cliente title="Imprimir a ficha do cliente (ou salvar em PDF)">
              <Printer className="w-4 h-4" aria-hidden /> Imprimir
            </button>
          )}
          {inativar}
          {painel && <BotaoFechar fechar={painel.fechar} className="max-sm:hidden" />}
        </div>
      </div>
    </header>
  );
}

function BotaoFechar({ fechar, className }: { fechar: () => void; className: string }) {
  return (
    <button type="button" onClick={fechar} aria-label="Fechar e voltar à lista" title="Fechar (Esc)" data-fechar-cliente
      className={cn("inline-flex items-center justify-center w-11 h-11 rounded-lg border border-surface-border bg-white text-ink-muted hover:text-ink hover:bg-surface-page print:hidden", className)}>
      <X className="w-5 h-5" aria-hidden />
    </button>
  );
}

/**
 * Razão social (quando o título é o fantasia), CPF/CNPJ formatado e cidade/UF — só o que existe. No cliente aberto, sem o
 * documento: ele é um campo da Geral (linha 113).
 */
export function subtituloDoCliente(c: { nome: string; nomeFantasia?: string | null; cpfCnpj?: string | null; cidade?: string | null; estado?: string | null }, semDocumento = false): string[] {
  const fantasia = c.nomeFantasia?.trim();
  return [
    fantasia && fantasia !== c.nome ? c.nome : "",
    c.cpfCnpj && !semDocumento ? formatarCpfCnpj(c.cpfCnpj) : "",
    [c.cidade?.trim(), c.estado?.trim()].filter(Boolean).join("/"),
  ].filter(Boolean);
}
