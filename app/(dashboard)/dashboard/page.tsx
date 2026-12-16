import type { Metadata } from "next";
import { ConviteNotificacoes } from "@/components/push/convite-notificacoes";
import { cookies } from "next/headers";
import { auth } from "@/lib/auth";
import { pode, type Permissoes } from "@/lib/permissoes";
import { aplicarPreferencia, blocosPermitidos, COOKIE_DASHBOARD, lerPreferencia, type BlocoId } from "@/lib/dashboard/blocos";
import { carregarBlocos, type DadosBloco } from "@/lib/dashboard/dados";
import { empresaTemModulo } from "@/lib/modulos/catalogo";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { cn } from "@/lib/utils";
import { PersonalizarDashboard } from "@/components/dashboard/personalizar-dashboard";
import { BlocoComErro } from "@/components/dashboard/ui";
import { FrivoIA } from "@/components/ia/frivo-ia";
import { DestaqueImplantacao } from "@/components/dashboard/destaque-implantacao";
import { carregarImplantacao } from "@/lib/implantacao/servidor";
import { destaqueNoPainel } from "@/lib/implantacao/etapas";
import {
  BlocoAgenda, BlocoComercial, BlocoEquipamentos, BlocoFinanceiro, BlocoFrota, BlocoOperacional, BlocoOsDoDia,
  BlocoObras, BlocoPmoc, BlocoPrazos, BlocoSolicitacoes,
} from "@/components/dashboard/blocos";
import { prisma } from "@/lib/prisma";
import {
  Building2, CalendarDays, ClipboardList, FileBadge, FileSignature, HardHat, Headset, LayoutDashboard, Thermometer, Timer, Truck, Wallet,
  type LucideIcon,
} from "lucide-react";

export const metadata: Metadata = { title: "Painel" };

const ICONES: Record<BlocoId, LucideIcon> = {
  operacional: ClipboardList, "os-do-dia": HardHat, solicitacoes: Headset, agenda: CalendarDays,
  comercial: FileSignature, financeiro: Wallet, equipamentos: Thermometer, pmoc: FileBadge, frota: Truck, prazos: Timer, obras: Building2,
};

function renderizar<K extends BlocoId>(id: K, d: DadosBloco[K], temQr: boolean) {
  switch (id) {
    case "operacional": return <BlocoOperacional d={d as DadosBloco["operacional"]} />;
    case "os-do-dia": return <BlocoOsDoDia d={d as DadosBloco["os-do-dia"]} />;
    case "solicitacoes": return <BlocoSolicitacoes d={d as DadosBloco["solicitacoes"]} />;
    case "agenda": return <BlocoAgenda d={d as DadosBloco["agenda"]} />;
    case "comercial": return <BlocoComercial d={d as DadosBloco["comercial"]} />;
    case "financeiro": return <BlocoFinanceiro d={d as DadosBloco["financeiro"]} />;
    case "equipamentos": return <BlocoEquipamentos d={d as DadosBloco["equipamentos"]} temQr={temQr} />;
    case "pmoc": return <BlocoPmoc d={d as DadosBloco["pmoc"]} />;
    case "frota": return <BlocoFrota d={d as DadosBloco["frota"]} />;
    case "prazos": return <BlocoPrazos d={d as DadosBloco["prazos"]} />;
    case "obras": return <BlocoObras d={d as DadosBloco["obras"]} />;
  }
}

export default async function DashboardPage() {
  const session = await auth();
  const user = session!.user!;
  const permissoes = user.permissoes as Permissoes;
  const podeVer = (modulo: string, acao: string = "visualizar") => pode(permissoes, modulo, acao as any, user.role);

  // Blocos que o perfil pode ver, na ordem/visibilidade escolhidas pelo usuário (cookie deste navegador)
  const pref = lerPreferencia((await cookies()).get(COOKIE_DASHBOARD)?.value);
  // Os módulos que a empresa desligou somem do dashboard (que é núcleo) junto com o menu
  // Implantação em destaque até 100% — só para quem configura a empresa (a mesma permissão do cartão em
  // Configurações). Se a contagem falhar, o painel segue sem o destaque. V-03: começa já, junto com o resto.
  const podeConfigurar = podeVer("configuracoes", "gerenciar");
  const implantacaoP = podeConfigurar ? carregarImplantacao(user.empresaId).catch(() => null) : Promise.resolve(null);
  const desligados = await modulosDesligados(user.empresaId);
  // O-6 (PR C): o bloco Obras em andamento só existe para a empresa que tem obra
  const permitidos = blocosPermitidos(permissoes, user.role, desligados);
  const temObra = permitidos.some((b) => b.id === "obras") && (await prisma.projeto.count({ where: { empresaId: user.empresaId, ativo: true } })) > 0;
  const { todos, visiveis } = aplicarPreferencia(permitidos.filter((b) => b.id !== "obras" || temObra), pref);
  const temQr = empresaTemModulo(desligados, "qrcodes");

  // Só consulta o que vai aparecer; um bloco com erro não derruba a página
  const [dados, implantacao] = await Promise.all([
    carregarBlocos(visiveis.map((b) => b.id), { empresaId: user.empresaId, podeVer, quem: user }),
    implantacaoP,
  ]);

  return (
    <div className="space-y-5">
      {/* Hotfix push: o convite para ativar os avisos neste computador (some depois de ativar) */}
      <ConviteNotificacoes />
      {/* Anotação do Edione (07/12): sem saudação e sem texto; o painel abre direto nos indicadores */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title" data-painel-titulo>Painel</h1>
        {todos.length > 0 && (
          <PersonalizarDashboard
            blocos={todos.map((b) => ({ id: b.id, titulo: b.titulo, descricao: b.descricao }))}
            ocultosIniciais={pref.ocultos.filter((id) => todos.some((b) => b.id === id))}
          />
        )}
      </div>

      {destaqueNoPainel(podeConfigurar, implantacao?.progresso) && <DestaqueImplantacao progresso={implantacao!.progresso} />}

      {visiveis.length === 0 ? (
        <div className="bg-white rounded-card border border-dashed border-surface-border p-10 text-center">
          <LayoutDashboard className="w-8 h-8 text-ink-subtle mx-auto mb-2" />
          <p className="text-sm text-ink-muted">
            {todos.length === 0
              ? "Seu perfil de acesso ainda não libera nenhum módulo. Fale com o administrador."
              : "Todos os blocos estão ocultos. Use “Personalizar” para escolher o que ver."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5" data-dashboard-blocos>
          {visiveis.map((b) => {
            const d = dados[b.id];
            return (
              <div key={b.id} className={cn("min-w-0", b.largo && "lg:col-span-2")}>
                {!d || "erro" in d ? <BlocoComErro titulo={b.titulo} icone={ICONES[b.id]} /> : renderizar(b.id, d as never, temQr)}
              </div>
            );
          })}
        </div>
      )}

      {/* IN-08: sem a chave da IA, o botão não aparece (vai só o booleano; a chave fica no servidor) */}
      <FrivoIA configurada={!!process.env.ANTHROPIC_API_KEY} />
    </div>
  );
}
