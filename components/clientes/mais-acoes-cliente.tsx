"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Calculator, Merge, MoreHorizontal, Printer, Receipt, RotateCcw, Trash2 } from "lucide-react";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { InativarRegistro } from "@/components/ui/inativar-registro";
import { JuntarCadastros } from "@/components/clientes/juntar-cadastros";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { useExcluirCliente } from "@/components/clientes/excluir-cliente";
import { TEXTO_INATIVAR_CLIENTE, TEXTO_REATIVAR_CLIENTE, atalhosDaLinha } from "@/lib/clientes/cabecalho";

const ICONE_ATALHO = { orcar: Calculator, vender: Receipt } as const;

/**
 * "Mais opções" do cadastro aberto (tela única, 22/12, decisão do Edione: na linha da lista fica só Editar).
 * Orçar e Vender (já com o cadastro escolhido), Imprimir, Inativar ou Reativar (a mesma confirmação de antes) e
 * Excluir (só no cadastro sem nenhum histórico: o servidor calcula e confere de novo ao apagar; se não deu para
 * calcular, "conferir", o histórico é lido no clique). Cada item só aparece
 * para quem tem a permissão dele.
 */
export function MaisAcoesCliente({ id, nome, ativo, excluivel, aoMudarAtivo }: {
  id: string; nome: string; ativo: boolean; excluivel: boolean | "conferir"; aoMudarAtivo: (ativo: boolean) => void;
}) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const { tem } = useModulos();
  const [inativando, setInativando] = useState(false);
  const [juntando, setJuntando] = useState(false);
  const { excluir, ocupado } = useExcluirCliente(id, nome, () => router.push("/clientes"), { conferirAntes: excluivel === "conferir" });
  const atalhos = atalhosDaLinha(id, ativo, pode, tem);
  const podeInativar = ativo ? pode("clientes", "excluir") : pode("clientes", "editar");
  const podeExcluir = !!excluivel && pode("clientes", "excluir");

  return (
    <>
      <MenuAcoes ocupado={ocupado} largura="min-w-56" dadosGatilho={{ "data-mais-acoes-cliente": id }}
        classeGatilho="btn-secondary min-h-[44px] print:hidden" gatilho={<><MoreHorizontal className="w-4 h-4" aria-hidden /> <span className="max-sm:sr-only">Mais opções</span></>}>
        {(fechar) => (
          <>
            {atalhos.map((a) => (
              <ItemMenu key={a.id} id={`mais-${a.id}`} icone={ICONE_ATALHO[a.id]} href={a.href} onClick={fechar} dados={{ "data-atalho-cliente": a.id }}>
                {a.rotulo}
              </ItemMenu>
            ))}
            <ItemMenu id="mais-imprimir" icone={Printer} href={`/clientes/${id}/ficha`} onClick={fechar} dados={{ "data-exportar-cliente": "" }}>
              Imprimir
            </ItemMenu>
            {pode("clientes", "editar") && pode("clientes", "excluir") && (
              <ItemMenu id="mais-juntar" icone={Merge} onClick={() => { fechar(); setJuntando(true); }} dados={{ "data-juntar-cliente": "" }}>
                Juntar com outro cadastro
              </ItemMenu>
            )}
            {podeInativar && (
              <ItemMenu id="mais-inativar" icone={ativo ? Ban : RotateCcw} onClick={() => { fechar(); setInativando(true); }} dados={{ "data-inativar-cliente": "" }}>
                {ativo ? "Inativar" : "Reativar"}
              </ItemMenu>
            )}
            {podeExcluir && (
              <ItemMenu id="mais-excluir" icone={Trash2} perigo onClick={() => { fechar(); void excluir(); }} dados={{ "data-excluir-cliente": id }}>
                Excluir
              </ItemMenu>
            )}
          </>
        )}
      </MenuAcoes>
      {juntando && <JuntarCadastros este={{ chave: id, nome }} onFechar={() => setJuntando(false)} aoJuntar={(fica) => { if (fica === id) window.location.reload(); else window.location.assign(`/clientes/${fica}`); }} />}
      {inativando && (
        <InativarRegistro
          url={`/api/clientes/${id}`} modulo="clientes" acaoReativar="editar" variante="oculto" abrirAoMontar
          ativo={ativo} nome={nome} entidade="cliente" comMotivo={false}
          // IN-20: Inativar/Reativar, como os locais e os contatos (sai da lista e volta pelo filtro Inativos; nada é apagado)
          textoInativar={TEXTO_INATIVAR_CLIENTE} textoReativar={TEXTO_REATIVAR_CLIENTE}
          aoConcluir={(novo) => { aoMudarAtivo(novo); router.refresh(); }}
          onFechar={() => setInativando(false)}
        />
      )}
    </>
  );
}
