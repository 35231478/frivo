# Ficha da OS, parte 5c: o painel Conferir

Direção A aprovada (proposta, seção 3.9; diagnóstico, seção 6). A parte 5 foi em três PRs:

- **5a (#644, publicada):** a etapa A conferir.
- **5b (#646, publicada):** o perfil pronto Administrativo e a fila OS a faturar.
- **5c (este):** o painel Conferir, com material e valores na mesma tela e "Conferir e faturar"; o A conferir no sino; o "Conferir e enviar" do relatório renomeado.

Sem SQL. Nenhuma permissão e nenhum dado mudam.

## O painel Conferir

O botão do topo da OS concluída a conferir abre um painel no alto da coluna do atendimento. Antes, o botão levava à seção Materiais. O mesmo painel abre pelo link `/ordens/<id>?conferir=1`.

Numa lista só, com Lançado, Qtd, Unit. (R$), Total (R$) e a ação de cada linha:

| Linha | Como chega | O que oferece |
|---|---|---|
| Serviço ou peça da OS executado | Aprovado (como orçado) | Nada: já vem certo |
| Serviço ou peça não executado | Fora da cobrança | Nada: é o "executado" do atendimento que decide |
| Material de campo cobrado à parte (PJ4.2), a conferir | Para olhar | **Aprovar** (confirma quantidade e preço como estão) ou **Corrigir** (quantidade e preço na própria linha; abaixo do preço de tabela, pede o motivo) |
| Material de campo já conferido | Aprovado | Nada |
| Adicional decidido "Cobrar", com preço | Aprovado | Nada |
| Adicional "A avaliar", ou "Cobrar" sem preço | Para olhar | **Decidir**: leva ao adicional no atendimento, onde a decisão já é tomada hoje |
| Adicional "Não cobrar" | Fora da cobrança | Nada |
| Material lançado em campo, incluso no serviço (A17) | Aprovado; para olhar quando tem destaque do produto (estoque negativo, fora do previsto) | **Corrigir** a quantidade na própria linha |

- O material lançado que virou item cobrado aparece uma vez só, na linha do item, com o destaque dele.
- O destaque que não é de um produto ("Não usei material") fica no alto do painel.
- No alto: "Tudo como lançado", "1 para olhar" ou "N para olhar".
- Embaixo: "A cobrar", a soma do que vai para a fatura (só para quem vê valores), e os botões.

A regra pura fica em `lib/os/painel-conferir.ts` e a tela em `components/os/conferir/painel-conferir.tsx`.

### Os botões do painel

| Botão | Quem vê | O que faz |
|---|---|---|
| **Aprovar a conferência** | Quem tem Conferir materiais | Aprova pela rota de sempre da fila (`POST /api/materiais/conferencia`) |
| **Aprovar e abrir a próxima (N)** | O mesmo, quando há outra OS a conferir | Aprova e abre a próxima OS da fila, já com o painel aberto. N conta as OS que faltam |
| **Aprovar e faturar R$ X** | A mesma pessoa confere, fatura e conclui OS, numa OS avulsa com algo a cobrar | Confirma, aprova e fatura pela rota de sempre (`POST /api/ordens/<id>/faturar`), e leva a emitir a fatura |

- Os botões ficam desligados enquanto há material de campo a conferir ou adicional a decidir: "Falta N linhas antes de aprovar". O Faturar já recusa a OS com material de campo a conferir, e o painel não deixa a pessoa descobrir isso depois.
- O lançado com destaque não segura: aprovar a conferência é o "visto" dele, como já era na seção Materiais.
- Sem a permissão Conferir materiais, o painel mostra as linhas e diz: "Aprovar a conferência pede a permissão Conferir materiais."
- Nada é faturado sem clique. "Conferir e faturar" só abre o painel, e o faturar fica no botão "Aprovar e faturar".

### O botão do topo

| Quem | Rótulo |
|---|---|
| Confere, fatura e conclui OS (a empresa pequena, o administrador), OS avulsa com algo a cobrar | **Conferir e faturar** |
| Os outros que conferem (o perfil Administrativo, que não conclui OS), a OS de contrato (fatura pela medição) e a OS sem nada a cobrar | **Conferir materiais** |

A regra é `conferirEFaturar` (`lib/os/painel-conferir.ts`), usada pelo topo (`lib/os/ficha/proxima-acao.ts`) e pelo painel.

### Quem pode o quê (no servidor, como já era)

| Ação | Rota | Permissão |
|---|---|---|
| Aprovar a linha de material de campo | `POST /api/ordens/<id>/orcamento/<item>/conferir-campo` | Ordens › Editar |
| Corrigir a quantidade lançada | `PATCH /api/ordens/<id>/materiais-campo/<linha>` | Ordens › Editar |
| Aprovar a conferência | `POST /api/materiais/conferencia` | Ordens › Conferir materiais |
| Faturar | `POST /api/ordens/<id>/faturar` | Financeiro › Medições |

O painel não abre nenhuma rota nova. A rota `GET /api/ordens/<id>/conferencia-materiais` passou a dizer qual é a próxima OS a conferir, e só para quem pode aprovar.

## O A conferir no sino

- O item da Operação foi renomeado de "Materiais a conferir" para **OS a conferir**. Desde a 5a, a fila traz também a OS com algo a cobrar e sem material.
- Ele agora aparece **também no sino**, logo antes de OS a faturar, para quem confere.
- Fica **fora do número vermelho**, como a OS a faturar: conferir é trabalho do dia, não alerta.
- Com uma OS só, o link do sino e de Pendências abre a OS com o painel aberto. Com mais, abre a lista filtrada, como já era.

## O relatório: "Revisar e enviar"

O botão do relatório da atividade concluída era "Conferir e enviar". "Conferir" agora é a etapa antes de faturar, então ele passou a **Revisar e enviar**. Também mudam o título do modal e o texto do modo "o escritório revisa antes de enviar". Nada mais muda no envio.

## Mapa de funções (nada sai)

| Função | Antes | Depois |
|---|---|---|
| Ver o que o técnico lançou e os destaques | Seção Materiais, aviso "Materiais a conferir" | No painel, linha a linha. O aviso continua na seção Materiais, com o título "A conferir" |
| Aprovar a conferência | Seção Materiais | No painel e na seção Materiais (a mesma rota) |
| Corrigir a quantidade lançada | Seção Materiais, linha lançada | No painel e na seção Materiais (a mesma rota) |
| Confirmar ou corrigir o material de campo cobrado | Seção Valores, "Conferir" do item | No painel e na seção Valores (a mesma rota) |
| Decidir o adicional | Atendimento | Igual. O painel leva até ele |
| Faturar | Botão do topo, na aba Financeiro | Igual, e também "Aprovar e faturar" no painel |
| Fila da conferência (Pendências e o filtro da lista de OS) | "Materiais a conferir" | "OS a conferir", mesma fila e mesmos links |
| Enviar o relatório | "Conferir e enviar" | "Revisar e enviar", o mesmo modal |
| Links antigos (`?aba=`, `?conferencia=`) | Funcionam | Funcionam. Entra o `?conferir=1` |

## Vocabulário

Em `docs/vocabulario.md`:

- **OS a conferir** substitui "Materiais a conferir".
- **Revisar e enviar** entra nas ações.
- "Conferir" não se usa para o relatório ao cliente.

## Prints (demonstração local, Polar Climatização)

Feitos como Marina Duarte (administradora: confere, fatura e conclui) e como Paula Nogueira (Financeiro, sem Conferir materiais). O "antes" é a master; o "depois", este PR. Todos em 1366 e 390.

Só no banco local de QA, para o painel ter o que mostrar:

- **OS-1220:** ganhou dois materiais lançados em campo por Rafael Moura (gás R-410A 0,8 kg, incluso no serviço, e mangueira de dreno 1,5 m), a mangueira como material de campo cobrado a conferir (R$ 46,67 o metro), e um adicional decidido "Cobrar" (R$ 180).
- **OS-1222:** voltou a "a conferir", para aparecer "Aprovar e abrir a próxima (1)".
- O banco local também recebeu o SQL aditivo da master que faltava nele (juros e desconto do recebimento).

| Tela | Antes | Depois |
|---|---|---|
| Topo da OS a conferir (Marina) | `antes-os-topo-*.png`: "Conferir materiais" | `depois-os-topo-*.png`: "Conferir e faturar" |
| O que o botão abre | `antes-conferir-*.png`: a seção Materiais, com o aviso "Materiais a conferir". O material cobrado e o adicional ficam em outras seções | `depois-conferir-*.png`: o painel, com as 4 linhas e "1 para olhar" |
| O rodapé do painel | — | `depois-conferir-rodape-*.png`: "A cobrar R$ 670,01" e os três botões, desligados por "Falta 1 linha antes de aprovar" |
| Corrigir na linha | — | `depois-conferir-corrigir-*.png`: quantidade e preço editáveis na própria linha |
| Pendências | `antes-pendencias-*.png`: "Materiais a conferir" | `depois-pendencias-*.png`: "OS a conferir" |
| Sino aberto | `antes-sino-*.png`: sem a conferência | `depois-sino-*.png`: "OS a conferir 2", antes de OS a faturar. O número vermelho é 45 antes e depois |
| Relatório da atividade | `antes-relatorio-*.png`, `antes-relatorio-modal-*.png`: "Conferir e enviar" | `depois-relatorio-*.png`, `depois-relatorio-modal-*.png`: "Revisar e enviar" |
| Topo da OS (Paula, Financeiro) | `antes-os-topo-financeiro-*.png` | `depois-os-topo-financeiro-*.png`: igual, "Com Marina Duarte para conferir", sem botão |
| Sino e Pendências (Paula) | `antes-sino-financeiro-*.png`, `antes-pendencias-financeiro-*.png` | `depois-sino-financeiro-*.png`, `depois-pendencias-financeiro-*.png`: sem OS a conferir, porque ela não confere |

O item "Material de campo a conferir" do Financeiro, que já existia (o material cobrado à parte esperando o preço), continua como está, no sino e em Pendências.

## Testes

- `tests/unit/os-painel-conferir.test.ts` (regras puras):
  - as linhas e o estado de cada origem;
  - o lançado que virou item aparece uma vez só;
  - o "A cobrar";
  - o que segura a aprovação;
  - os rótulos e a frase de quem lançou;
  - quem vê "Conferir e faturar";
  - o link de Pendências com uma OS e com várias.
- `tests/unit/os-central-ui.test.ts`, "parte 5c":
  - o painel com as linhas e os estados;
  - Aprovar e Corrigir na linha, pelas rotas de sempre;
  - "Aprovar e abrir a próxima";
  - o perfil Administrativo sem "Aprovar e faturar";
  - o `?conferir=1` e o X.
- Testes que já existiam, atualizados:
  - `os-conferencia-etapa` (o destino do botão e "Conferir e faturar");
  - `os-central-ui` (parte 5a);
  - `a17-materiais-regras`, `a17-materiais-pg` (o produto no destaque);
  - `varredura-ordens-pg` (o sino com OS a conferir fora do número, a próxima na rota);
  - `varredura-ordens-ui`.
