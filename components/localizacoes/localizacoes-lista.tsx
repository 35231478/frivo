"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { cn, formatarTelefone } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { BotaoFiltros, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { BuscaSimplesUrl, ConteudoUrl, LimparBuscaUrl, ListaUrl, PaginacaoUrl, TabelaProUrl, useListaUrl } from "@/components/listagem/lista-url";
import { TAMANHO_OPERACIONAL } from "@/lib/listagem";
import type { LinhaLocalizacao } from "@/lib/localizacoes/lista-server";

/** O local abre na ficha do cliente, onde ele é editado (a Geral, com os locais) */
const hrefLocal = (l: LinhaLocalizacao) => `/clientes/${l.clienteId}?aba=enderecos`;

function Topo({ total }: { total: number }) {
  const { navegar, limpar, pendente } = useListaUrl();
  const sp = useSearchParams();
  const filtros: FiltroDef[] = [{
    id: "inativos", label: "Inativos", params: ["inativos"], etiqueta: () => "Inativos",
    render: () => (
      <label className="flex items-center gap-2 text-sm text-ink cursor-pointer">
        <input type="checkbox" className="accent-primary-600" checked={sp.get("inativos") === "1"} onChange={(e) => navegar({ inativos: e.target.checked ? "1" : null })} />
        Mostrar só os inativos
      </label>
    ),
  }];
  return (
    <>
      <CabecalhoLista titulo="Localizações" total={total} carregando={pendente}
        busca={<BuscaSimplesUrl placeholder="Pesquisar localizações" rotulo="Pesquisar por local, cliente, endereço ou telefone" />}
        filtros={<BotaoFiltros tela="localizacoes" filtros={filtros} navegar={navegar} />} />
      <FiltrosAplicados filtros={filtros} navegar={navegar} onLimpar={limpar} />
    </>
  );
}

const Traco = () => <span className="text-ink-subtle">—</span>;

/** Clientes › Localizações: um local por linha, de todos os clientes, com o endereço, o contato e os equipamentos */
export function LocalizacoesLista({ linhas, total, pagina, porPagina, q, verEquipamentos }: {
  linhas: LinhaLocalizacao[]; total: number; pagina: number; porPagina: number; q: string;
  /** O número de equipamentos abre a lista deles: só para quem vê Equipamentos */
  verEquipamentos: boolean;
}) {
  return (
    <ListaUrl chave="localizacoes" qAtual={q}>
      <div className="space-y-3" data-pagina-localizacoes>
        <Topo total={total} />
        <div className="card overflow-hidden">
          <ConteudoUrl>
            {linhas.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-12 text-center" data-lista-vazia>
                <p className="text-sm font-medium text-ink">Nenhuma localização encontrada</p>
                <LimparBuscaUrl />
              </div>
            ) : (
              <>
                <ul className="md:hidden divide-y divide-surface-border" data-cartoes>
                  {linhas.map((l) => (
                    <li key={l.id} data-cartao={l.id} className={cn("px-4 py-3", !l.ativo && "opacity-60")}>
                      <Link prefetch={false} href={hrefLocal(l)} className="block min-w-0">
                        <span className="block font-semibold text-ink truncate">{l.nome}</span>
                        <span className="block text-sm text-ink-muted truncate">{l.cliente}</span>
                        <span className="block text-xs text-ink-muted">{[l.endereco, l.cidade].filter(Boolean).join(", ") || "Sem endereço"}</span>
                      </Link>
                      {l.telefone && <a href={`tel:${l.telefone.replace(/\D/g, "")}`} className="inline-flex items-center min-h-11 text-sm text-acento tabular-nums">{formatarTelefone(l.telefone)}</a>}
                    </li>
                  ))}
                </ul>
                <TabelaProUrl tela="localizacoes" padrao="nome" atributos={{ "data-tabela-localizacoes": true }}
                  colunas={[
                    { id: "nome", titulo: "Localização", ordenar: "nome", obrigatoria: true, minimo: 200 },
                    { id: "cliente", titulo: "Cliente", ordenar: "cliente", minimo: 200 },
                    { id: "endereco", titulo: "Endereço", minimo: 220, classe: "truncate" },
                    { id: "cidade", titulo: "Cidade", largura: 170, ordenar: "cidade", classe: "truncate" },
                    { id: "contato", titulo: "Contato", largura: 160, classe: "truncate" },
                    { id: "telefone", titulo: "Telefone", largura: 150 },
                    { id: "equipamentos", titulo: "Equipamentos", largura: 130, alinhar: "centro", ordenar: "equipamentos" },
                  ]}
                  linhas={linhas.map((l) => ({
                    id: l.id, href: hrefLocal(l), classe: l.ativo ? undefined : "opacity-60", atributos: { "data-localizacao": l.id },
                    titulos: { nome: l.nome, cliente: l.cliente, endereco: l.endereco ?? undefined },
                    celulas: {
                      nome: (
                        <span className="flex items-center gap-2 min-w-0">
                          <Link prefetch={false} href={hrefLocal(l)} className={cn(PLANILHA.nome, "truncate hover:text-primary-600")}>{l.nome}</Link>
                          {!l.ativo && <span className="text-[10px] font-bold bg-surface-linha text-ink-muted px-2 py-0.5 rounded-full whitespace-nowrap">Inativo</span>}
                        </span>
                      ),
                      cliente: <Link prefetch={false} href={`/clientes/${l.clienteId}`} className={cn(PLANILHA.apagado, "block truncate hover:text-primary-600")}>{l.cliente}</Link>,
                      endereco: l.endereco ? <span className={PLANILHA.apagado}>{l.endereco}</span> : <Traco />,
                      cidade: l.cidade ? <span className={PLANILHA.apagado}>{l.cidade}</span> : <Traco />,
                      contato: l.contato ? <span className={PLANILHA.apagado}>{l.contato}</span> : <Traco />,
                      telefone: l.telefone ? <span className={cn(PLANILHA.apagado, "tabular-nums")}>{formatarTelefone(l.telefone)}</span> : <Traco />,
                      equipamentos: verEquipamentos && l.equipamentos > 0
                        ? <Link prefetch={false} href={`/equipamentos?cliente=${l.clienteId}&unidade=${l.id}`} className={cn(PLANILHA.apagado, "tabular-nums hover:text-primary-600 hover:underline")} data-equipamentos-local>{l.equipamentos}</Link>
                        : <span className={cn(PLANILHA.apagado, "tabular-nums")}>{l.equipamentos}</span>,
                    },
                  }))} />
              </>
            )}
          </ConteudoUrl>
          <div className="px-4 py-3 border-t border-surface-border">
            <PaginacaoUrl total={total} pagina={pagina} porPagina={porPagina} rotulo="localizações" estilo="field" padrao={TAMANHO_OPERACIONAL} />
          </div>
        </div>
      </div>
    </ListaUrl>
  );
}
