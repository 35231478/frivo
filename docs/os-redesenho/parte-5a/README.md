# Ficha da OS, parte 5a: a etapa A conferir antes de faturar

Direção A aprovada (proposta, seção 3.9; diagnóstico, seção 6). A parte 5 vai em três PRs:

- **5a (este):** a etapa A conferir. Inclui a configuração com os padrões de fábrica, a regra pura e a fila ampliada para todas as concluídas com algo a cobrar. Faturar espera a conferência, e isso é conferido no servidor. A próxima ação depende da permissão ("Conferir materiais" ou "Com … para conferir"), e a trilha ganha o passo Conferida.
- **5b:** o perfil pronto Administrativo e a fila A faturar em Pendências e no sino.
- **5c:** o painel único Conferir (material e valores na mesma tela, com "Conferir e faturar").

## O que muda na OS concluída

| Momento | Quem confere (Conferir materiais) | Quem só fatura (Financeiro) | Quem opera (encarregado) |
|---|---|---|---|
| Concluída com algo a cobrar, ainda não conferida | Botão **Conferir materiais**. Abre a seção Materiais e compras, onde está o "Aprovar conferência" de sempre | Sem botão. O topo diz **Com Marina Duarte para conferir**, ou "Com o administrativo para conferir" quando mais de uma pessoa confere | Segue a ação dele (por exemplo, pedir a confirmação do cliente). A conferência fica em "Também falta" |
| Conferida | **Faturar** (ou Gerar medição, na OS de contrato) | **Faturar** | Como antes |
| Concluída sem nada a cobrar | Como antes (não passa pela conferência) | Como antes | Como antes |

- A frase da situação diz "falta conferir". Depois de conferida, diz "conferida · falta faturar".
- A trilha ganha o passo **Conferida** entre Concluída e Faturada ("4 de 6 · Concluída", "5 de 6 · Conferida"). Ele só aparece quando a empresa confere. Na OS que terminou sem passar pela conferência, a trilha continua com 5 passos.
- "O que falta" ganha **Conferir o material e os valores antes de faturar**, que leva à seção Materiais. Enquanto a OS espera a conferência, o "Faturar a OS" não aparece.
- Na seção Materiais, a OS sem material que entra na conferência diz "Confira os valores da OS antes de faturar".

## No servidor

Faturar e Gerar medição recusam a OS a conferir com 422 e a mensagem "Falta conferir a OS: quem tem a permissão Conferir materiais confere o material e os valores antes de faturar." Conferido na demonstração local: a usuária Financeiro recebeu 422 ao faturar e 403 ao tentar aprovar a conferência.

| Rota | Portão |
|---|---|
| `POST /api/ordens/[id]/faturar` | Espera a conferência |
| `POST /api/ordens/[id]/gerar-medicao` | Espera a conferência |
| `POST /api/ordens/[id]/gerar-medicao-completa` | Espera a conferência |
| `POST /api/ordens/[id]/materiais-campo/faturar` | Espera a conferência |
| `POST /api/medicoes` (medição do contrato montada na tela de Medições) | Não espera, como o portão da prestação de contas |

A espera só vale para a OS concluída a partir de `conferencia_desde`. A OS concluída antes, que já estava na fila do A17 sem conferir, continua na fila para conferir, mas fatura como antes. Assim o deploy não trava o que já existia.

A OS fora do escopo de quem fatura ("ver só os próprios") também não entra na fila para essa pessoa. A fila e o portão usam a mesma regra (`conferenciaDaOs`).

## Configuração (Configurações › Preferências, com "Conferir materiais das OS concluídas" ligado)

| Campo | Padrão de fábrica | O que faz |
|---|---|---|
| Conferir materiais das OS concluídas | Ligado (já existia) | Liga a etapa |
| Quais OS passam pela conferência | Todas as concluídas com algo a cobrar | "Todas" inclui itens, material do campo ou adicional a cobrar, mais as com destaque. "Só com destaque" é como era antes do A17 |
| Faturar espera a conferência | Ligado | Desligado, dá para faturar e conferir depois |

No modo "Todas", só entram as OS concluídas a partir de quando a opção foi escolhida (`conferencia_desde`), para a fila não nascer cheia com as OS antigas. A tela grava a hora de novo quando a empresa liga a conferência ou passa para "Todas". Empresa sem o módulo Financeiro fica com "só com destaque" e sem espera.

## Permissões

Nenhuma permissão nova. "Conferir" usa `ordens.conferirMateriais` (Conferir materiais), e faturar continua com `financeiro.medicoes`. O perfil pronto Financeiro não confere. Até a 5b criar o perfil Administrativo, a empresa que usa só o Financeiro para faturar precisa marcar "Conferir materiais" nele, ou desligar "Faturar espera a conferência". O selo "Com … para conferir" mostra a pessoa que confere, e o administrador master só aparece quando ninguém mais tem a permissão.

## SQL (rodar ANTES do merge, em produção)

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-10_os_conferencia_etapa.sql
```

São só três colunas novas em `configuracoes`, com padrão. É aditivo e idempotente, e nenhum UPDATE vai junto. Teste: `tests/unit/sql-os-conferencia-etapa.test.ts`.

## Vocabulário

"Conferir" entrou em `docs/vocabulario.md`: revisar o material e os valores da OS concluída antes de faturar, e a OS fica "Conferida". Não se confunde com a confirmação do cliente (aceite). O "Conferir e enviar" do relatório ao cliente continua como está e muda na 5c, junto com o painel.

## Prints (demonstração local, Polar Climatização)

"Antes" é a tela da parte 3 (`docs/os-redesenho/parte-3/`). Para mostrar a etapa, a OS-1225 ganhou, só no banco local de QA, um item de serviço executado (R$ 380). A usuária Paula Nogueira (perfil Financeiro) também foi criada só no banco local.

| Momento | Antes | Depois |
|---|---|---|
| Concluída a conferir, como quem confere (OS-1225) | `../parte-3/depois-aguardando-1366.png`, `../parte-3/depois-aguardando-390.png` | `depois-a-conferir-1366.png`, `depois-a-conferir-390.png` |
| Concluída a conferir, como quem só fatura | | `depois-a-conferir-financeiro-1366.png`, `depois-a-conferir-financeiro-390.png` |
| O clique em "Conferir materiais": a seção Materiais aberta, com "Aprovar conferência" | | `depois-a-conferir-materiais-1366.png`, `depois-a-conferir-materiais-390.png` |
| Conferida: 5 de 6 e Faturar | | `depois-conferida-1366.png`, `depois-conferida-390.png` |
| Concluída sem nada a cobrar (OS-1259, contrato): trilha de 5, como antes | `../parte-3/depois-concluida-1366.png`, `../parte-3/depois-concluida-390.png` | `depois-concluida-1366.png`, `depois-concluida-390.png` |
| Configurações › Preferências | | `depois-configuracao-1366.png`, `depois-configuracao-390.png` |

`depois-aguardando-*.png` foi tirado antes de a OS-1225 ganhar o item. Sem nada a cobrar, ela não passa pela conferência: a trilha fica com 5 passos e a ação é pedir a confirmação do cliente, como na parte 3. Depois do item, a mesma OS é a dos prints "a conferir".

## Sobra da parte 3: o "Anotar" sobre o "Ver relatório"

Com a parte 3 na master, o "Ver relatório" do rodapé do atendimento não passa mais debaixo do botão "Anotar" em 1366. O link fica entre x=882 e 972 e o botão entre x=1260 e 1350, sobre a coluna da Ficha. O print do coordenador era da tela da parte 2, quando o atendimento ia até a borda direita. Medido em `sobra-anotar-ver-relatorio-1366.png`, com a Marina como dona só no banco local. O "Anotar" é arrastável e só aparece para o dono.

## Testes

- `tests/unit/os-conferencia-etapa.test.ts`: a configuração, quem entra na fila, o portão, "com quem está", a trilha, o "o que falta", a próxima ação por permissão e a frase.
- `tests/unit/os-central-ui.test.ts` (parte 5a): o botão, o selo, a trilha "4 de 6" e "5 de 6" e a empresa sem a etapa.
- `tests/unit/sql-os-conferencia-etapa.test.ts`: o SQL no PostgreSQL real.
- `tests/unit/faturar-avulso-pg.test.ts` (parte 5a): o portão no PostgreSQL real. A rota recusa com 422 antes de conferir e fatura depois. A OS concluída antes de a etapa valer fatura, e com "Faturar espera" desligado também.
- Testes de faturamento que já existiam (`faturar-avulso-pg`, `faturamento-parcial-pg`, `leva5-contrato`, `projetos-medicoes-contas-pg` e `estoque-e5-coerencia-pg`): as empresas deles agora dizem "fatura sem esperar a conferência". Eles verificam o faturamento, não a conferência, e o que conferem não mudou.
