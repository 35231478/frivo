# OS aberta: proposta

Fase 1, só documento. O diagnóstico está em `diagnostico.md` e as perguntas, com as sugestões, em `perguntas.md`.
Esta proposta já está escrita com as sugestões. O que o Edione responder diferente muda a parte correspondente
antes de construir.

**Regra desta fase (Edione, 10/12).** A OS aberta segue o Field de perto: a mesma ordem, os mesmos blocos e o
mesmo caminho. O que muda é só a casca: componentes, cores e identidade do Frivo, sem a marca e sem os textos
deles. As melhorias próprias do Frivo ficam para depois. Na prática:

- **não se inventa** nada que o Field não tenha;
- **não se tira** o que o Frivo já tem e o Field não (próxima ação, conferência, adicionais, cobrança, prazos e
  etapas, revisar e enviar, plano de visitas, conversa entre equipes). Fica onde está, sem crescer
  (`diagnostico.md`, seção 19);
- onde o Frivo não tem como fazer igual, a diferença fica escrita, com o motivo;
- prints do Field nunca entram no repositório.

E continuam valendo as regras da direção A:

- um PR pequeno por parte, a partir da master;
- nenhuma função some (tabela da seção 3);
- os links antigos com `?aba=` continuam abrindo o lugar certo (seção 2);
- a permissão é checada no servidor;
- prints 1366 e 390, antes e depois;
- testes para as regras puras;
- sem mexer em `components/ui/*`.

| Parte | O quê | Banco |
|---|---|---|
| 1 | As abas do Field e o topo novo (Compartilhar, Exportar em PDF, Mais opções). O que está nas seções vai, sem mudar, para a aba certa | Não |
| 2 | Geral, coluna da esquerda: Dados do cliente, Localização e Dados da OS, com lápis em cada card | Não |
| 3 | Geral, coluna da direita: os cards curtos de atividade e o Editar atividade em página | Não |
| 4 | Formulários e Anexos | Sim (visibilidade do formulário) |
| 5 | Produtos, Serviços, Orçamentos, Despesas, Movimentações, Vínculos e Cobrança | Não |
| 6 | Comentários e Histórico em abas, com o antes e o depois | Sim (o que mudou, em cada linha do histórico) |
| 7 | Compartilhar, Exportar em PDF e o relatório do cliente na ordem do Field | Não |
| 8 | Dados novos: Resumo da OS, Marcadores e "Visualizado em" | Sim |

Cada parte inclui o celular (390). Não há uma parte só para ele.

## 1. Rascunho

HTML estático com dados fictícios: `rascunho/index.html`. As abas se trocam clicando ou pelo endereço:

- `#geral`, `#editar-atividade`, `#formularios`, `#vinculos`, `#produtos`, `#servicos`;
- `#despesas`, `#movimentacoes`, `#anexos`, `#orcamentos`, `#comentarios`, `#historico`, `#cobranca`;
- `#compartilhar` e `#mais-opcoes` (as janelas do topo);
- `#relatorio-cliente` (o que o cliente recebe).

Prints gerados por `node docs/os-field/rascunho/prints.mjs`.

| | 1366 | 390 |
|---|---|---|
| Geral | ![](prints/rascunho-geral-1366.png) | <img width="240" src="prints/rascunho-geral-390.png"> |
| Editar atividade | ![](prints/rascunho-editar-atividade-1366.png) | <img width="240" src="prints/rascunho-editar-atividade-390.png"> |
| Formulários | ![](prints/rascunho-formularios-1366.png) | <img width="240" src="prints/rascunho-formularios-390.png"> |
| Vínculos | ![](prints/rascunho-vinculos-1366.png) | <img width="240" src="prints/rascunho-vinculos-390.png"> |
| Produtos | ![](prints/rascunho-produtos-1366.png) | <img width="240" src="prints/rascunho-produtos-390.png"> |
| Serviços | ![](prints/rascunho-servicos-1366.png) | <img width="240" src="prints/rascunho-servicos-390.png"> |
| Despesas | ![](prints/rascunho-despesas-1366.png) | <img width="240" src="prints/rascunho-despesas-390.png"> |
| Movimentações | ![](prints/rascunho-movimentacoes-1366.png) | <img width="240" src="prints/rascunho-movimentacoes-390.png"> |
| Anexos | ![](prints/rascunho-anexos-1366.png) | <img width="240" src="prints/rascunho-anexos-390.png"> |
| Orçamentos | ![](prints/rascunho-orcamentos-1366.png) | <img width="240" src="prints/rascunho-orcamentos-390.png"> |
| Comentários | ![](prints/rascunho-comentarios-1366.png) | <img width="240" src="prints/rascunho-comentarios-390.png"> |
| Histórico | ![](prints/rascunho-historico-1366.png) | <img width="240" src="prints/rascunho-historico-390.png"> |
| Cobrança | ![](prints/rascunho-cobranca-1366.png) | <img width="240" src="prints/rascunho-cobranca-390.png"> |
| Compartilhar | ![](prints/rascunho-compartilhar-1366.png) | <img width="240" src="prints/rascunho-compartilhar-390.png"> |
| Mais opções | ![](prints/rascunho-mais-opcoes-1366.png) | <img width="240" src="prints/rascunho-mais-opcoes-390.png"> |
| Relatório do cliente | ![](prints/rascunho-relatorio-cliente-1366.png) | <img width="240" src="prints/rascunho-relatorio-cliente-390.png"> |

O rascunho mostra só a área de conteúdo. Na tela real, a barra lateral e o topo do sistema continuam como hoje.

## 2. As abas e os links antigos

Ordem do Field, com a Cobrança do Frivo no fim (pergunta 3). O número entre parênteses aparece quando há itens,
como no Field. Uma aba sem permissão não aparece. Isso é decidido no servidor, como hoje.

| Aba | Número | Quem vê |
|---|---|---|
| Geral | | Todos que veem a OS |
| Formulários (n) | Formulários da OS (um por equipamento atendido, mais os avulsos) | Todos |
| Vínculos (n) | Ligações que existem | Todos |
| Produtos | | Todos; valores só com `financeiro.visualizar`, como hoje |
| Serviços | | Idem |
| Despesas (n) | Despesas de campo | Quem vê despesas hoje |
| Movimentações | | Quem vê estoque hoje |
| Anexos (n) | Fotos, arquivos e a assinatura | Todos |
| Orçamentos (n) | Orçamentos ligados | Quem vê orçamentos hoje |
| Comentários | Não lidas, como o contador de hoje | Todos |
| Histórico | | Todos |
| Cobrança | | Só com `financeiro.visualizar` |

Os links antigos continuam funcionando. A regra fica em `lib/os/abas.ts` e ganha testes:

| `?aba=` de hoje (e os antigos) | Abre |
|---|---|
| `resumo`, `geral`, nenhum | Geral |
| `atividades` | Geral, com os cards de atividade em destaque |
| `prazos` | Geral, com Dados da OS em destaque (prazo e acordo de atendimento) |
| `formularios` | Formulários |
| `comercial`, `itens` | Serviços |
| `orcamentos`, `orcamento` | Orçamentos |
| `materiais`, `compras` | Movimentações |
| `financeiro`, `cobranca` | Cobrança (quem não tem permissão cai na Geral, como hoje) |
| `relatorios`, `anexos` | Anexos |
| `historico` | Histórico |
| `conversa`, `tecnico`, `equipes` e as âncoras `#conversa-os` e `#comentarios` | Comentários, na conversa certa |
| Novos: `produtos`, `despesas`, `movimentacoes`, `vinculos` | A própria aba |

As pendências da central ("Também falta" e a lista de OS) usam a mesma regra.

## 3. Cada ação de hoje e onde fica

Nenhuma some. As do topo e do Mais:

| Hoje | Onde fica |
|---|---|
| Voltar | Igual |
| Conversa e histórico (botão com contador) | Abas Comentários (com o contador) e Histórico |
| Próxima ação (Reabrir, Agendar visita, Definir quem executa, Decidir adicionais, Informar o consumo, Conferir materiais, Conferir e faturar, Marcar os itens executados, Faturar, Gerar medição, Devolver a sobra, Pedir a confirmação do cliente, Cobrar o cliente, Acompanhar) | Topo, à direita, como hoje. Cada uma leva à aba onde se faz (Movimentações, Serviços, Cobrança…) |
| Também falta (n) | Topo, ao lado da próxima ação |
| Mais › Editar a OS | Lápis nos cards da Geral. A janela fica no Mais até todos os campos terem lápis |
| Mais › Faturar o saldo, Gerar medição, Emitir NFS-e, Ver a fatura | Mais opções, no lugar de "Exportar para o sistema financeiro" do Field; e na aba Cobrança |
| Mais › Pedir a confirmação do cliente, Copiar o link, Colher a assinatura na hora | Compartilhar, parte "Link de assinatura" |
| Mais › Ajustar o status à mão | Mais opções |
| Mais › Cancelar a OS | Mais opções, por último |
| (novo do Field) Exportar em PDF, Imprimir, Abrir relatório | Topo e Mais opções |

As da visita e das seções:

| Hoje | Onde fica |
|---|---|
| Nova atividade | Geral, acima dos cards |
| Abrir e fechar a visita | Sai: o card é curto. O detalhe está em Formulários, Anexos e Editar atividade |
| Seletor de status da visita | Editar atividade › Situação |
| Lápis da visita (Editar atividade) | Ícone de editar do card |
| Lixeira (Excluir) | Ícone de arquivar do card (cancela). Excluir fica em Editar atividade, para a que nunca começou (pergunta 7) |
| Executar | No card, para quem executa |
| Revisar e enviar, Reenviar, Ver relatório | Ícone de compartilhar do card (o relatório daquela visita) e Compartilhar do topo (o da OS) |
| Quem estava › Corrigir | Editar atividade › Atribuição de equipe |
| Recado para a próxima equipe › Escrever | Editar atividade. O card mostra o recado quando há |
| Adicional pedido aqui (A avaliar, Cobrar, Não cobrar) | Aba Serviços, na linha do adicional |
| Checklist do equipamento | Aba Formulários |
| Lista de equipamentos da visita (adicionar, tirar, editar) | Aba Formulários, botão "Equipamentos da visita" |
| Itens: catálogo, linha livre, marcar executado, valor manual, motivo da troca de preço | Abas Serviços e Produtos |
| Previsto × executado | Abas Serviços e Produtos, no rodapé de cada uma |
| Orçamentos: vincular, criar, remover, orçamento a fazer | Aba Orçamentos |
| Materiais: conferir, separar, consumir, devolver, corrigir, estornar | Aba Movimentações |
| Compras: solicitar | Aba Movimentações |
| Despesas de campo | Aba Despesas |
| Medições, faturas, NFS-e, contas a receber, Faturar | Aba Cobrança |
| Relatório: versão interna, versão do cliente, links por atividade | Compartilhar, Exportar em PDF e Mais opções › Abrir relatório |
| Conteúdo do relatório (quem acompanhou, situação de cada equipamento, produto aplicado, conclusão, próximo passo) | Editar atividade, parte "Relatório ao cliente" |
| Fotos e anexos: adicionar, legenda, No relatório, Ver, Baixar, Excluir | Aba Anexos |
| Prazos: prazo de atendimento, prazo de execução, justificar atraso | Geral › Dados da OS |
| Etapas com prazo | Geral › Dados da OS, com "Ver etapas" |
| Conversa com o técnico, entre as equipes | Aba Comentários |
| Histórico: Resumo e Registro completo, filtros | Aba Histórico |
| Plano de visitas, Precisa de você (OS grande) | Geral, acima dos cards |

## Parte 1. As abas e o topo

**O quê.** A tela ganha a barra de abas da seção 2. Nesta parte, cada aba mostra o que hoje está na seção
correspondente, sem mudar o conteúdo: Itens e valores dentro de Serviços e Produtos, Materiais e compras dentro
de Movimentações, e assim por diante. Assim o PR é pequeno e nada some. A Geral mostra, nesta parte, a ficha à
esquerda e o atendimento de hoje à direita (os cards curtos chegam na parte 3).

**Topo.**
- Linha 1: seta de voltar, número da OS, prioridade, "Atualizado em". À direita: Compartilhar, Exportar em PDF e
  Mais opções.
- Linha 2: cliente · local.
- Linha 3: a frase da situação, a trilha pequena e, à direita, a próxima ação e o "Também falta (n)".

No celular, as linhas 1 e 3 viram duas: o número com os ícones de compartilhar, PDF e mais; e a situação com o
botão da próxima ação embaixo, na largura toda.

**Sai.** O botão "Conversa e histórico" e a gaveta (viram abas). As cinco seções fechadas.

**Testes.** A regra dos links antigos (seção 2), as abas por permissão e o número de cada aba.

## Parte 2. Geral, coluna da esquerda

Quatro cards, na ordem do Field. O Resumo da OS entra na parte 8.

**Dados do cliente.**
- O nome do cliente, com botões de copiar e de editar (troca o cliente, como o lápis de hoje).
- Um quadro embaixo com o CPF ou CNPJ e "Ver mais detalhes", que abre o cadastro do cliente.

**Localização.**
- O nome do Local, com o lápis de hoje.
- "Endereço da OS" com o endereço por extenso e o botão Abrir no mapa.

**Dados da OS.** Nesta ordem, com o lápis no card:
- Identificador: o Nº do chamado, quando há.
- Prazo, com o selo e "Justificar atraso".
- Tipo de OS: os tipos das atividades, com a duração somada.
- Descrição, com contador.
- Acordo de atendimento: comparecer até e resolver até.

Depois, o que é do Frivo, no mesmo card, separado por uma linha:
- Prioridade, Responsável, Origem, Aberta, Data prevista, Início e Conclusão;
- Contrato, PMOC e Obra, com link (também em Vínculos);
- as etapas com prazo, com "Ver etapas".

**Valores.** O card de hoje, embaixo, só para quem tem `financeiro.visualizar`.

**Diferença escrita.** No Field, o tipo é da OS. No Frivo é de cada atividade, porque uma OS pode ter uma visita
de diagnóstico e outra de reparo. A Geral mostra o tipo das atividades e a soma das durações.

**Testes.** A soma das durações e o tipo exibido (um tipo, vários tipos, nenhum).

## Parte 3. Geral, coluna da direita: atividades e Editar atividade

**Cards.**
- Título "Atividades (1/20)", Nova atividade e o filtro por situação (Todas, Agendadas, Em execução,
  Concluídas, Canceladas).
- Cada card mostra:
  - o título e a situação;
  - os ícones de compartilhar, editar e arquivar;
  - responsável e equipe;
  - agendamento;
  - duração estimada e real;
  - observação;
  - o recado para a próxima equipe, quando há;
  - "Visualizado em" (parte 8);
  - "3 de 3 equipamentos feitos", com link para Formulários.
- Executar fica no card, para quem executa.
- O plano de visitas e o "Precisa de você" ficam acima dos cards.

**Editar atividade em página.** O ícone de editar troca a coluna inteira pela página "Geral › Editar
atividade".
- À esquerda:
  - Situação, Título, Tipo de OS, Duração estimada, Data e hora do agendamento, Prazo, Observação;
  - Data e hora de início e de conclusão, com "Ajuste se necessário" (a troca fica no histórico);
  - Descrição da conclusão e Próximo passo;
  - Recado para a próxima equipe;
  - parte "Relatório ao cliente": quem acompanhou, produto aplicado, situação de cada equipamento.
- À direita, "Atribuição de equipe": Responsável, Outros colaboradores (n/10), Quem estava e Veículo.
- Botões Salvar e "Salvar e continuar". Excluir só para a atividade que nunca começou.

No celular, a atribuição de equipe vem embaixo dos campos.

**Testes.** A duração real (com pausas), o contador de colaboradores e quem pode arquivar e excluir.

## Parte 4. Formulários e Anexos

**Formulários.**
- À esquerda, a lista: um item por equipamento atendido (e um por formulário avulso), com situação, nome, "Sai
  no relatório", quem respondeu e quando, quem editou e quando. Na OS grande, a busca e o filtro da parte 6
  ficam em cima da lista.
- À direita, as respostas do item escolhido: checklist, relato, fotos com legenda e os adicionais daquele
  equipamento. Editáveis por quem tem permissão, com Salvar.
- Botão "Equipamentos da visita" (adicionar, tirar, editar).

**Anexos.**
- Grade de cards com miniatura, título (ou "Sem título"), data e "No relatório".
- A assinatura do cliente aparece como um card.
- Busca por título e o botão Adicionar (foto, com referência e legenda, ou arquivo). Ver, Baixar e Excluir no
  card.

**Banco.** Uma coluna para a visibilidade de cada formulário no relatório (pergunta 9), ligada por padrão:

```sql
ALTER TABLE atividade_equipamentos ADD COLUMN IF NOT EXISTS no_relatorio boolean NOT NULL DEFAULT true;
```

A tabela exata fica para a fase 2, conforme o lugar onde o formulário de cada equipamento é guardado. Sem
UPDATE: o padrão já deixa tudo como hoje.

## Parte 5. Produtos, Serviços, Orçamentos, Despesas, Movimentações, Vínculos e Cobrança

São as abas que só reorganizam o que já existe.

- **Serviços.** Os itens de serviço do catálogo e as linhas livres, com "Adicionar". Os adicionais pedidos em
  campo vêm numa faixa no alto, com A avaliar, Cobrar e Não cobrar. Rodapé com previsto × executado.
- **Produtos.** Os itens de produto do catálogo e os materiais (previstos e usados em campo), com "Adicionar".
  Rodapé com previsto × executado.
- **Orçamentos.** Os orçamentos ligados, Vincular, Criar e Remover, e o "orçamento a fazer".
- **Despesas.** As despesas de campo, com custo aprovado e o link.
- **Movimentações.** Uma linha do tempo dos movimentos de estoque da OS (separado, levado, consumido, devolvido),
  com Conferir, Separar, Devolver a sobra e Solicitar compra no alto.
- **Vínculos.** Uma lista com tudo o que a OS liga: contrato, PMOC, obra, orçamento de origem, pedido do cliente,
  conversa do WhatsApp, pedidos de compra, retorno combinado e OS de origem. Cada um com link. "Adicionar
  vínculo" oferece só o que se liga hoje (contrato, obra, orçamento).
- **Cobrança.** Medições, faturas, NFS-e e contas a receber, com Faturar, Gerar medição e Emitir NFS-e.

**Diferença escrita.** O Field separa serviço de produto. O Frivo também tem as linhas livres, que não são nem uma
coisa nem outra: ficam em Serviços.

**Testes.** A separação de cada item na aba certa e o número de cada aba.

Os prints do Field com estas abas preenchidas (pedidos em `perguntas.md`) podem mudar detalhes desta parte.

## Parte 6. Comentários e Histórico

**Comentários.** A conversa com o técnico e a conversa entre as equipes, uma ao lado da outra (no celular, uma
chave escolhe), com o "para" de cada mensagem e o Responder de hoje.

**Histórico.**
- Agrupado por dia: quem, o quê e quando.
- Nas edições, um quadro "Antes" e um "Depois" com os campos que mudaram.
- Os envios do relatório entram na lista, com os destinatários.
- Os filtros de hoje ficam (Tudo, Atendimento, Valores, Sistema).

**Banco.** O que mudou, em cada linha do histórico:

```sql
ALTER TABLE os_historico ADD COLUMN IF NOT EXISTS alteracoes jsonb;
```

Uma lista com o campo, o valor de antes e o de depois. As linhas antigas ficam com a coluna vazia e aparecem como
hoje. Passam a ser gravadas as edições que hoje não entram no histórico: descrição, prioridade, observações,
responsável, prazo, e o início e a conclusão ajustados à mão.

**Testes.** A comparação de antes e depois (quais campos entram, como cada um é escrito) e o agrupamento por dia.

## Parte 7. Compartilhar, Exportar em PDF e o relatório do cliente

**Compartilhar.** Uma janela com duas partes:
- **A OS:** o relatório do cliente (`/relatorio/os/[token]`), por E-mail, WhatsApp ou Copiar link. Quando a
  empresa usa a revisão, o botão leva antes ao "Revisar e enviar" de hoje.
- **Link de assinatura:** o aceite (`/relatorio/aceite/[token]`), por E-mail, WhatsApp ou Copiar link, e
  "Colher a assinatura na hora".

**Exportar em PDF.** Gera o PDF do relatório da OS inteira.

**Mais opções.**
- Imprimir.
- Faturar, Faturar o saldo, Gerar medição, Emitir NFS-e e Ver a fatura (os que valem para a situação da OS).
- Abrir relatório.
- Editar a OS (enquanto existir).
- Ajustar o status à mão.
- Cancelar a OS.

**Relatório do cliente.** A ordem do Field:
1. cabeçalho com a marca da empresa, número e tipo;
2. Resumo (quando há, parte 8);
3. Dados do cliente e Localização;
4. Informações complementares (identificador, prazo);
5. Descrição do serviço;
6. Atendimento de cada atividade, com data, início, fim, duração, responsável e descrição da conclusão;
7. Formulários, que abrem e fecham;
8. Anexos com legenda;
9. Assinatura.

Sem seletor de idioma (pergunta 12) e sem valores (pergunta 13).

## Parte 8. Dados novos

Entra só o que o Edione aprovar nas perguntas 4, 5 e 8.

**Resumo da OS (pergunta 4).**
- Um card no alto da Geral. "Gerar resumo" usa a IA do Frivo com o que a OS tem (descrição, atividades,
  conclusões, adicionais) e grava o texto.
- "Refazer" gera de novo. O lápis edita.
- Sai no relatório do cliente.
- Na Descrição, "Reescrever com IA" usa o mesmo serviço da descrição do orçamento.

```sql
ALTER TABLE ordens_servico ADD COLUMN IF NOT EXISTS resumo text;
ALTER TABLE ordens_servico ADD COLUMN IF NOT EXISTS resumo_em timestamp(3);
ALTER TABLE ordens_servico ADD COLUMN IF NOT EXISTS resumo_por_id text;
```

**Marcadores (pergunta 5).**
- Cada empresa cadastra os seus (nome e cor).
- Em Dados da OS, os marcadores da OS, com "+" para marcar.

```sql
CREATE TABLE IF NOT EXISTS os_marcadores (
  id text PRIMARY KEY, empresa_id text NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  nome text NOT NULL, cor text NOT NULL, ativo boolean NOT NULL DEFAULT true,
  criado_em timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS os_marcadores_empresa_nome ON os_marcadores (empresa_id, nome);
CREATE TABLE IF NOT EXISTS os_marcador_vinculos (
  ordem_servico_id text NOT NULL REFERENCES ordens_servico(id) ON DELETE CASCADE,
  marcador_id text NOT NULL REFERENCES os_marcadores(id) ON DELETE CASCADE,
  PRIMARY KEY (ordem_servico_id, marcador_id)
);
```

**"Visualizado em" (pergunta 8).**
- A primeira vez que o colaborador abre a atividade no app.
- Esta tela só mostra. A gravação no app é pedida à sessão do app.

```sql
ALTER TABLE atividades_os ADD COLUMN IF NOT EXISTS visualizada_em timestamp(3);
```

Todo SQL é aditivo, vai em `prisma/sql/` e não tem UPDATE. Se algum dado antigo precisar ser preenchido, o UPDATE
vai num arquivo separado e não é rodado sem o OK do Edione.

## 4. Ordem dos PRs da fase 2

Um PR por parte, nesta ordem, cada um só depois do anterior verde e publicado. A parte 8 depende das respostas e
pode ir antes da 7 se o Edione preferir.

1. Parte 1, as abas e o topo (o maior ganho de clareza, sem banco).
2. Parte 2.
3. Parte 3.
4. Parte 4.
5. Parte 5 (pode virar dois PRs: Serviços, Produtos e Orçamentos; depois Despesas, Movimentações, Vínculos e
   Cobrança).
6. Parte 6.
7. Parte 7.
8. Parte 8.

A limpeza do componente antigo `components/os/central/cabecalho-os.tsx` (sem uso desde a direção A) fica para
depois da parte 1, que troca o topo de novo.
