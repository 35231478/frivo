import type { Metadata } from "next";
import Link from "next/link";
import { PaginaInstitucional } from "@/components/publico/pagina-institucional";
import { FaqLista, type FaqItem } from "@/components/publico/faq-lista";
import { contatoDeVendas } from "@/components/marketing/conteudo";

export const metadata: Metadata = {
  title: "Perguntas frequentes",
  description:
    "Perguntas frequentes sobre o Frivo: o que é, uso no dia a dia, teste grátis, planos, suporte, segurança e dados.",
  robots: { index: true, follow: true },
};

const grupos: { titulo: string; itens: FaqItem[] }[] = [
  {
    titulo: "Sobre o Frivo",
    itens: [
      {
        pergunta: "O que é o Frivo?",
        resposta: (
          <p>
            O Frivo é um sistema de gestão para empresas de climatização e refrigeração. Ele organiza,
            num só lugar, as ordens de serviço, a equipe de campo, os equipamentos dos clientes, o estoque
            e o controle financeiro, do orçamento à cobrança.
          </p>
        ),
      },
      {
        pergunta: "Para quem é o Frivo?",
        resposta: (
          <p>
            Para empresas que prestam serviços de climatização e refrigeração: instalação, manutenção
            preventiva e corretiva, PMOC e atendimento em campo. Serve tanto para quem tem poucos técnicos
            quanto para equipes maiores.
          </p>
        ),
      },
      {
        pergunta: "O que o Frivo faz, na prática?",
        resposta: (
          <p>
            Abertura e acompanhamento de ordens de serviço; agenda e roteiro da equipe; ficha e histórico
            de cada equipamento; orçamentos e aprovação; estoque de materiais e peças; financeiro (contas a
            receber e a pagar, boleto, notas fiscais de serviço); portal para o cliente acompanhar; e um
            aplicativo próprio para o técnico em campo.
          </p>
        ),
      },
    ],
  },
  {
    titulo: "Uso no dia a dia",
    itens: [
      {
        pergunta: "Preciso instalar algo?",
        resposta: (
          <p>
            Não. O Frivo abre no navegador, no computador ou no celular. O técnico usa um aplicativo que se
            instala na tela inicial do celular, sem passar por loja.
          </p>
        ),
      },
      {
        pergunta: "Tem aplicativo para o técnico?",
        resposta: (
          <p>
            Sim. No app, o técnico vê só a agenda dele, executa a ordem de serviço, preenche o checklist,
            tira fotos e registra as medições.
          </p>
        ),
      },
      {
        pergunta: "Funciona sem internet, no campo?",
        resposta: (
          <p>
            Sim. O técnico trabalha a ordem de serviço, tira fotos e preenche tudo sem sinal. Quando o sinal
            volta, o aplicativo sincroniza sozinho.
          </p>
        ),
      },
      {
        pergunta: "O Frivo emite nota fiscal e boleto?",
        resposta: (
          <p>
            Sim. O Frivo emite nota fiscal de serviço (NFS-e) e cobrança por boleto ou Pix, ligadas ao
            financeiro.
          </p>
        ),
      },
      {
        pergunta: "Dá para usar com vários técnicos e usuários?",
        resposta: (
          <p>
            Sim. Cada pessoa da equipe tem o próprio acesso, com permissões diferentes: o escritório vê a
            gestão, e o técnico de campo vê só o que é dele.
          </p>
        ),
      },
    ],
  },
  {
    titulo: "Teste, planos e suporte",
    itens: [
      {
        pergunta: "Tem teste grátis?",
        resposta: (
          <p>
            Sim, sem cartão de crédito. No fim do teste, nada é cobrado sem a escolha do plano e da forma de
            pagamento.
          </p>
        ),
      },
      {
        pergunta: "Quais são os planos?",
        resposta: (
          <p>
            Planos mensais pelo tamanho da equipe: técnicos e usuários do escritório. Alguns recursos, como a
            Frivo IA, ficam só nos planos maiores.
          </p>
        ),
      },
      {
        pergunta: "Como funciona o suporte?",
        resposta: (
          <p>Por WhatsApp e e-mail, em horário comercial, da configuração inicial ao dia a dia.</p>
        ),
      },
      {
        pergunta: "Dá para trazer os dados de outro sistema (clientes, produtos)?",
        resposta: (
          <p>
            Sim. A Implantação importa clientes, equipamentos, produtos, colaboradores e contratos por
            planilha, com o modelo de cada uma.
          </p>
        ),
      },
      {
        pergunta: "Como cancelar?",
        resposta: (
          <p>
            A qualquer momento, sem multa, pelo contato do Frivo. O uso segue até o fim do mês pago. Depois,
            o sistema fica somente leitura, com a exportação dos dados liberada.
          </p>
        ),
      },
    ],
  },
  {
    titulo: "Segurança e dados",
    itens: [
      {
        pergunta: "Os dados estão seguros?",
        resposta: (
          <p>
            Sim. Acesso por senha e perfis de permissão, tráfego criptografado e cópias de segurança. Os dados
            são tratados conforme a LGPD, como diz a{" "}
            <Link href="/privacidade">Política de Privacidade</Link>.
          </p>
        ),
      },
      {
        pergunta: "De quem são os dados dos clientes?",
        resposta: (
          <p>
            Da empresa que usa o Frivo. Clientes, equipamentos e financeiro cadastrados são dela; o Frivo só
            os processa para o sistema funcionar, seguindo as instruções da empresa.
          </p>
        ),
      },
    ],
  },
];

export default function FaqPage() {
  const contato = contatoDeVendas();
  return (
    <PaginaInstitucional titulo="Perguntas frequentes" atualizacao="22/12/2026">
      <div className="space-y-10">
        {grupos.map((grupo) => (
          <section key={grupo.titulo}>
            <h2 className="mb-4 font-display text-lg font-bold text-ink sm:text-xl">{grupo.titulo}</h2>
            <FaqLista itens={grupo.itens} />
          </section>
        ))}
      </div>

      <div className="mt-10 rounded-card border border-surface-border bg-white px-5 py-6">
        <h2 className="font-display text-base font-semibold text-ink">Ainda com dúvida?</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-ink/90 sm:text-base">
          {contato.whatsapp && contato.linkWhatsapp ? (
            <>WhatsApp <a href={contato.linkWhatsapp} className="font-medium text-acento hover:underline">{contato.whatsapp}</a> ou e-mail </>
          ) : "E-mail "}
          <a href={contato.linkEmail} className="font-medium text-acento hover:underline">{contato.email}</a>, em horário comercial.
        </p>
      </div>
    </PaginaInstitucional>
  );
}
