import type { Metadata } from "next";
import { partesNovas } from "@/lib/publico/local";
import { redirect } from "next/navigation";
import { armazenamentoLigado } from "@/lib/arquivos/armazenamento";
import { prisma } from "@/lib/prisma";
import { requirePortalSession, escopoDasOs, locaisDoPortal } from "@/lib/portal-server";
import { locaisDoContato } from "@/lib/portal/escopo-local";
import { descricaoDoAssunto } from "@/lib/portal/assunto-chamado";
import { ChamadoForm } from "@/components/portal/chamado-form";
import { nomeNoPortal } from "@/lib/equipamento-descricao";
import { PortalTitulo } from "@/components/portal/portal-ui";
import { AceitesPendentes, AceitesPendentesRecolhidos } from "@/components/portal/aceites-pendentes";
import { aceiteObrigatorioNoPortal, pendenciasDoCliente } from "@/lib/os/aceite-server";
import { gateDoChamado } from "@/lib/os/aceite";
import { motivosUrgenciaDaEmpresa, prazosDoChamadoPortal, tiposProblemaDaEmpresa } from "@/lib/portal/chamado-urgencia-server";
import { temModulo } from "@/lib/modulos/servidor";

export const metadata: Metadata = { title: "Portal · Abrir chamado" };
export const dynamic = "force-dynamic";

export default async function NovoChamadoPage({ searchParams }: { searchParams: Promise<{ equipamento?: string; local?: string; assunto?: string }> }) {
  const { user } = await requirePortalSession();
  // "Abrir chamado" do equipamento: chega com ele escolhido (só vale se for um equipamento ativo do cliente)
  // "Abrir chamado" do Início com o filtro de local: chega com o local escolhido (só um local ativo do cliente)
  const { equipamento: equipamentoPedido, local: localPedido, assunto } = await searchParams;
  if (!user.permissoes?.abrirChamados) redirect("/portal/chamados");

  // Acessos por local (#607): o Usuário de local só abre chamado nos locais dele (o servidor confere de novo)
  const meusLocais = locaisDoContato(user);
  const [unidades, equipamentos, tipos, pendencias, obrigatorio, motivos] = await Promise.all([
    locaisDoPortal(user, { soAtivos: true }),
    // Loja de Módulos: Equipamentos desligado = o chamado abre sem escolher equipamento (o servidor também ignora)
    !(await temModulo(user.empresaId, "equipamentos")) ? Promise.resolve([]) : prisma.equipamento.findMany({ where: { empresaId: user.empresaId, ativo: true, unidade: { clienteId: user.clienteId, ativo: true, ...(meusLocais ? { id: { in: meusLocais } } : {}) } }, select: { id: true, nome: true, marca: true, modelo: true, tipo: true, capacidade: true, setor: true, localizacao: true, unidadeId: true, tipoEquipamento: { select: { nome: true } } }, orderBy: [{ nome: "asc" }, { marca: "asc" }] }),
    // Rodada 2 (B+C): os tipos na ordem da empresa (a lista padrão nasce na 1ª leitura de quem não tem nenhum) e os motivos
    tiposProblemaDaEmpresa(user.empresaId),
    // PC-03: só as confirmações que o contato pode ver e fazer (quem só abre chamados, as do que abriu)
    pendenciasDoCliente(user.empresaId, user.clienteId, escopoDasOs(user)),
    aceiteObrigatorioNoPortal(user.empresaId),
    motivosUrgenciaDaEmpresa(user.empresaId),
  ]);
  // O prazo do contrato que vale em cada local (só quando o contrato do local é um só)
  const prazos = await prazosDoChamadoPortal(user.empresaId, user.clienteId, unidades.map((u) => u.id));
  // Padrão: só mostra (não bloqueia). Com a opção da empresa: pede a confirmação — a emergência passa sempre
  const escolhido = equipamentoPedido ? equipamentos.find((e) => e.id === equipamentoPedido && unidades.some((u) => u.id === e.unidadeId)) ?? null : null;
  // Sem local pedido, o local padrão do Usuário de local já vem marcado (decisão 2 do #607)
  const localDaTela = typeof localPedido === "string" ? localPedido : user.localPadrao ?? null;
  const localInicial = !escolhido && localDaTela && unidades.some((u) => u.id === localDaTela) ? localDaTela : null;
  const bloqueado = gateDoChamado({ obrigatorio, pendentes: pendencias.length }) === "BLOQUEADO";

  return (
    <div className="space-y-6 max-w-3xl">
      <PortalTitulo
        voltar={escolhido ? { href: `/portal/equipamentos/${escolhido.id}`, rotulo: nomeNoPortal(escolhido) } : { href: "/portal/chamados", rotulo: "Chamados" }}
        titulo="Abrir chamado"
      />
      {bloqueado ? <AceitesPendentes pendencias={pendencias} obrigatorio /> : <AceitesPendentesRecolhidos pendencias={pendencias} />}
      <ChamadoForm
        confirmacoesPendentes={bloqueado ? pendencias.length : 0}
        unidades={unidades}
        equipamentos={equipamentos.map((e) => { const onde = partesNovas([nomeNoPortal(e)], [e.setor, e.localizacao]).join(" · "); return { id: e.id, unidadeId: e.unidadeId, nome: `${nomeNoPortal(e)}${onde ? ` (${onde})` : ""}` }; })}
        inicial={escolhido ? { unidadeId: escolhido.unidadeId, equipamentoId: escolhido.id } : localInicial ? { unidadeId: localInicial } : undefined}
        descricaoInicial={descricaoDoAssunto(assunto)}
        tiposProblema={tipos}
        motivos={motivos}
        prazos={prazos}
        aceitaVideo={await armazenamentoLigado()}
      />
    </div>
  );
}
