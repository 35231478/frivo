# Percurso da empresa nova na assinatura

Uma empresa fictícia do cadastro ao cancelamento e à volta, em 1440 e 390, com o servidor de produção rodando local, o
relógio do servidor adiantado dia a dia, um Asaas falso e um servidor de e-mail falso. Nada saiu para a rede. O cadastro
usou a página pública do #1431, juntada só na cópia local de teste.

## O que foi percorrido

| Dia | Passo | Resultado |
|---|---|---|
| 0 | Cadastro com o CNPJ, confirmação por e-mail, senha | Entra no Início, em teste grátis de 30 dias |
| 23, 27 e 29 | Rotina diária, rodada 2 vezes por dia | Um e-mail só em cada dia (7, 3 e 1 dia) e a faixa no topo |
| 30 | Teste acabou sem assinar | Somente leitura; gravar é recusado; consultar e exportar seguem |
| 30 | Assinar no Pix e pagar | Volta a gravar; a nota fica "Em emissão" e depois sai com o número e o PDF |
| 62 a 68 | Segunda fatura vencida | 7 dias de aviso, gravando normalmente |
| 69 | Oitavo dia | Somente leitura |
| 69 | Pagou, com a nota recusada pela prefeitura | Destrava na hora; o dono vê o motivo e o Tentar de novo emite |
| 69 | Cancelar | A cobrança para no Asaas; uso normal até o fim do mês pago |
| 101 | Depois do fim do uso | Somente leitura; assinar outro plano no boleto e pagar devolve o uso |

## Corrigido

| Nº | Defeito | Depois |
|---|---|---|
| P1 | Teste acabado: a faixa do topo oferecia "Pagar agora", e não há fatura para pagar | "Escolher plano" |
| P2 | Assinou depois do teste: no mesmo dia a tela dizia "Fatura em atraso desde" a véspera, com a fatura vencendo hoje | "Primeira fatura em aberto", com os dias que faltam. "Em atraso" só depois do vencimento, com a data da fatura |
| P3 | Esse mesmo caso contava em "Atrasados" no painel do dono | Só conta depois do vencimento |
| P4 | Assinar, cancelar ou reativar não mudava a faixa do topo nem os botões: seguia "somente leitura até assinar" com a assinatura já feita | A faixa e os botões mudam na hora |
| P5 | O pagamento abre em outra aba. Na volta, a tela seguia com a fatura em aberto até recarregar | A tela lê a situação de novo ao voltar para a aba |
| P6 | Com os planos abertos, o cartão Plano atual ficava com um rodapé vazio | O rodapé some |

A regra do prazo não mudou: 7 dias, contados do fim do teste para quem assina depois dele.

## Registrado, sem mudar

- A trilha do topo diz "Assinatura" nesta tela, que se chama "Plano e faturamento". O nome está em
  `components/layout/header.tsx`, fora do alcance desta frente.
- Quem assina mais de 7 dias depois do fim do teste só volta a gravar quando paga a primeira fatura. É a regra atual.
- A fatura em atraso avisa na tela. Por e-mail, quem avisa é o Asaas, conforme as notificações da conta dele.
- Em somente leitura, a entrada abre na Agenda, e não no Início com os Primeiros passos. É a tela inicial padrão: os
  Primeiros passos só abrem para quem pode configurar, e em somente leitura ninguém configura.
