# Implantação, levas 3 e 4: tela de Implantação e cadastros simples

Para a Termofrio (e qualquer empresa nova) seguir um passo a passo só, vendo o que já está cadastrado, e
subir por planilha o estoque inicial, os colaboradores e os veículos.

## Levantamento: o que existia × o que mudou

| Peça | Antes | Agora |
|---|---|---|
| Passo a passo de implantação | Não existia | Cartão **Implantação** em Configurações › Conta › Empresa, sempre disponível: 7 etapas com **contagens reais**, atalhos de importação e o modelo de cada planilha |
| Painel (dashboard) | — | Faixa **"Implantação: N de M etapas · Próxima: …"** no topo, até chegar a 100%. Depois sai do painel e fica só em Configurações |
| Estoque inicial | Só pela tela, produto a produto (inventário) | Planilha **estoque**: o saldo de cada produto já cadastrado, com **custo opcional** |
| Colaboradores | Planilha só em Financeiro › Custo de pessoal (com salário, exige "Folha") | Planilha **colaboradores** do cadastro operacional, **pelo CPF**, **sem salário** (Equipes › gerenciar). A da folha continua igual |
| Veículos | Só pela tela | Planilha **veículos**, **pela placa**, com o responsável pelo CPF |
| Onde fica o botão | — | "Importar planilha" nas listas de **Estoque**, **Colaboradores** e **Veículos**, e em cada etapa da Implantação |

Não foram tocadas as telas de cadastro de clientes, OS e orçamentos.

**🔵 Banco: uma coluna nova, aditiva** (para o "Não se aplica / fazer depois"):
`configuracoes.implantacao_dispensadas` (lista de etapas, vazia por padrão), em
`prisma/sql/2027-01-29_implantacao_dispensadas.sql`. **Não aplicado**: precisa entrar antes do código.
As planilhas usam só o que já existe (`produtos`, `movimentacoes_estoque`, `tecnicos`, `cargos`, `veiculos`).

## A tela de Implantação

- **Etapas, na ordem em que as planilhas dependem umas das outras:**
  1. Empresa e configurações: dados da empresa (CNPJ e endereço), logo, tipos de OS; usuários (só a contagem).
  2. Clientes, unidades e contatos.
  3. Equipamentos.
  4. Estoque inicial: produtos que controlam estoque e quantos já têm saldo lançado.
  5. Colaboradores.
  6. Veículos.
  7. Contratos e PMOC (ainda sem planilha: vem na leva 6).
- **Feita** quando o mínimo existe: 1 cliente, 1 equipamento, 1 produto com saldo lançado, 1 colaborador, 1 veículo, 1 contrato **ou** 1 plano PMOC. A empresa pede dados, logo e ao menos 1 tipo de OS.
- **Módulo desligado tira a etapa** (e ela não conta para os 100%): Equipamentos, Estoque, Frota; Contratos e PMOC só some com os dois desligados.
- **"Não se aplica / fazer depois"** em cada etapa ainda não feita: **conta como concluída** para os 100% e pode ser
  **reaberta**. Feita de verdade vence a marcação. Ex.: quem começa sem contratos não fica com o destaque preso no painel.
- **Progresso** arredondado para baixo (6 de 7 = 85%, nunca 100% antes da hora), com "· N para depois" quando há marcadas.
- **Atalhos:** o botão de importar (só para quem pode importar aquela planilha, com o módulo ligado), o link do modelo (.xlsx) de cada planilha e "Abrir a lista". Importar recarrega as contagens.
- Os itens da etapa 1 abrem a configuração certa (Dados da empresa, Tipos de OS, Usuários) na gaveta.
- **Quem vê:** o cartão e o destaque pedem **Configurações › Gerenciar** (a mesma dos Módulos).

## As planilhas novas

### Estoque inicial (`estoque`)

- **Colunas:** `codigo`, `produto` (nome), `quantidade` (obrigatória), `custo_unitario`, `id_sistema`.
- **Produto:** pelo código → id_sistema → nome (sem acento e maiúsculas). O produto **precisa existir** (a planilha de produtos vem antes) e **controlar estoque**; inativo = erro. Nome em 2 produtos = erro ("use o código").
- **Quantidade = o saldo contado** (o saldo final), não o que entra:
  - subiu → uma **ENTRADA de origem Inventário** pela diferença;
  - desceu → **ajuste de inventário**;
  - igual → **nada é lançado** (reimportar a mesma planilha não mexe no estoque).
  - Produto que já tem movimentação: aviso "entra só a diferença".
- **O custo só entra no produto que ainda não tem custo médio** (aprovado em 31/12). Quem já tem não muda, com o saldo igual, menor ou maior.
  - O lançamento que traz o custo aparece no histórico do produto com a origem **Saldo inicial**, quem importou e quando. A prévia diz o mesmo antes de gravar, e o filtro Origem separa.
  - No banco, é o `ref_id` do lançamento: `saldo-inicial:<id do lote>`. Não há coluna nova.
  - Custo zero não entra: gravado, impediria o verdadeiro de entrar depois.
  - Desfazer a importação tira o custo e a marca. A quantidade fica. Uma compra lançada depois continua valendo, e o custo médio passa a ser o dela.
- **Custo:** a coluna **só existe** para quem vê custo (Estoque › visualizar ou Orçamentos › ver custo; nunca o papel Técnico). Para os outros, ela some do modelo, da planilha baixada, do ligar colunas e da leitura.
- Cada lançamento leva a observação "Saldo inicial (planilha de implantação)" e quem importou.
- **Permissão:** importar = Estoque › gerenciar; baixar = Estoque › visualizar. Módulo Estoque desligado = 403.

### Colaboradores (`colaboradores`)

- **Colunas:** `nome`, `cpf` (obrigatórias), `telefone`, `email`, `funcao`, `equipe`, `cargo`, `crea`, endereço, `observacoes`, `id_sistema`.
- **Chave:** id_sistema → **CPF comparado só pelos dígitos** ("900.000.000-01" = "90000000001"). Grava formatado.
- **CPF novo precisa ser válido** (dígitos verificadores). O que já está no cadastro casa como está, mesmo antigo.
- **CPF não muda pela planilha** (é a identidade da pessoa): corrige-se na ficha.
- CPF que já está em 2 cadastros: sem o id_sistema, erro; com ele, é o id que decide.
- **Sem telefone:** o colaborador **entra com aviso** (na prévia e no resultado): o app e o WhatsApp precisam dele,
  mas não trava a implantação. Grava vazio, como a planilha da folha.
- **Função** vazia = Técnico de campo; **equipe** vazia = pela função (técnico e motorista = campo; o resto = administrativo), a mesma regra da planilha da folha.
- **Cargo:** casa com os cargos **ativos da empresa** (sem acento e maiúsculas). O que **não existe é criado**, uma vez só
  (mesmo com várias linhas e grafias), e o resultado lista **"Cargos criados (revise em Configurações › Cargos)"**.
  Cargo **inativo** = erro: não é recriado nem reativado.
- **Nunca entram:** salário, benefícios, perfil de acesso, login, dados bancários e documentos pessoais.
- **Permissão:** importar e **baixar** = Equipes › gerenciar (baixar leva CPF, telefone e endereço para fora do sistema).

### Veículos (`veiculos`)

- **Colunas:** `placa`, `modelo` (obrigatórias), `marca`, `ano`, `ano_modelo`, `tipo`, `combustivel`, `cor`, `chassi`, `renavam`, `quilometragem`, `responsavel_cpf`, `observacoes`, `id_sistema`.
- **Chave:** id_sistema → **placa** comparada sem hífen, espaço e ponto ("frv-9a11" = "FRV9A11"). Placa antiga ou Mercosul; outra coisa = erro. Grava sem hífen.
- **A placa não muda pela planilha**; placa gravada de 2 jeitos no cadastro: sem o id_sistema, erro.
- **Responsável:** pelo CPF de um colaborador **desta empresa**.
- **Tipo** vazio = Carro (ao cadastrar); aceita "furgão" (Van), "caminhonete" (Caminhão)…
- **Permissão:** importar = Frota › gerenciar; baixar = Frota › visualizar. Módulo Frota desligado = 403.

As três usam o mesmo motor das outras: prévia, erros linha a linha, **ligar colunas** (planilha de outro sistema), baixar → editar → subir pelo `id_sistema`. Nada é apagado.

## Decisões

1. **Implantação = Configurações › Gerenciar**, a mesma permissão dos Módulos: é quem configura a empresa.
2. **Contratos e PMOC contam para os 100%**, e toda etapa pode ser marcada **"Não se aplica / fazer depois"** (definido
   pelo Zé). A etapa de contratos fica sem planilha até a leva 6.
3. **Estoque: o produto precisa existir.** A planilha de estoque não cria produto; a de produtos já existe e vem antes (as duas estão na mesma etapa).
4. **Estoque que sobe entra como ENTRADA de origem Inventário** (e não como ajuste), para o custo virar o último custo de compra. As telas de compra (pedido, sugestão) continuam olhando só as compras de verdade.
5. **Custo só numa entrada:** no "igual" e na baixa, o custo não entra, com aviso na prévia. Desde 31/12/2026, a exceção é o produto que ainda não tem custo (abaixo).
6. **Colaborador sem telefone entra com aviso; cargo inexistente é criado** e listado para revisar (definido pelo Zé).
7. **CPF e placa não mudam pela planilha.** São a identidade do registro: mudar pela planilha seria fácil de errar.

## Perguntas respondidas pelo Zé

1. **Contratos/PMOC nos 100%:** toda etapa ganha "Não se aplica / fazer depois" → feito nesta leva (🔵, a coluna nova).
2. **Colaborador sem telefone:** aceitar com aviso na prévia e no resultado → feito.
3. **Cargo que não existe:** criar e listar "cargos criados" no resultado → feito.

## Testes

- **Puros + tela** (`implantacao-3.test.ts`, 32):
  - estoque, colaboradores e veículos linha a linha; placa;
  - a coluna de custo por permissão e papel;
  - telefone vazio = aviso; cargo novo, ativo e inativo;
  - etapas, módulos, progresso, "não se aplica" (conta, reabre, nunca é a próxima) e o destaque;
  - a tela de Implantação: contagens, atalhos por permissão e módulo, modelo, 100%, marcar e reabrir;
  - o destaque do painel; o assistente com o custo só para quem pode.
- **PostgreSQL real** (`implantacao-3-pg.test.ts`, 17): as rotas e o Prisma de verdade.
  - **Estoque:** entrada com custo e ajuste sem custo, reimportar sem lançar, produto com movimentação, custo por permissão e papel.
  - **Ida e volta** das três planilhas; CPF e placa repetidos.
  - **Colaborador sem telefone** gravado com aviso; **cargo novo** criado uma vez (grafias diferentes e o recém-criado por outra importação).
  - **"Não se aplica":** rota, permissão e multiempresa; lixo na coluna é ignorado.
  - **O SQL pendente:** 3×, aditivo, igual ao Prisma.
  - **Permissões e módulos desligados;** contagens da Implantação por empresa.
- **Achados pelas provas (corrigidos nesta leva):**
  - **ida e volta:** CPF ou placa gravados de dois jeitos davam erro mesmo com o `id_sistema`;
  - **suíte inteira:** com a coluna nova, a **tela geral de Configurações deixaria de salvar** (ela manda a configuração inteira e a rota recusa campo desconhecido). Agora ela ignora a marcação, que tem rota própria, como já faz com o checklist diário e o horário comercial.
- **Testes antigos ajustados (mudança intencional):**
  - `navegacao-configuracoes.test.ts`: o grupo Empresa ganhou o cartão Implantação;
  - `codigos-exportacao.test.ts`: a tabela de "baixar planilha" ganhou estoque, colaboradores e veículos.
- **Mutação:** **78 de 78 mortos.**
  - 1ª rodada: 56/56.
  - Decisões do Zé: 2 mutantes do telefone saíram (a regra mudou) e entraram 23, mais 1 da correção da tela geral.
  - Desses, 4 sobreviveram na 1ª vez e ganharam prova: cargo por grafia, cargo recém-criado, próxima etapa e lixo na coluna.
- **Navegador real (Playwright):** **21/21**, no desktop e no celular, com o SQL aplicado **só no banco local de prints** (fictício).
  - colaboradores pela Implantação: ligar colunas; sem telefone e cargo novo com aviso; "Cargo criado" no resultado;
  - veículos e estoque pelas listas;
  - "não se aplica" leva a 100% e tira o destaque do painel; reabrir devolve;
  - celular sem rolagem horizontal.
- **Suíte inteira:** **523 arquivos, 7864 testes, 0 falhas** · **typecheck:** 0 erros · **build:** ok (o aviso `MissingSecret` do Auth.js é o de sempre: o build roda sem segredo)

## Decisão de 31/12/2026

Aprovada pelo Edione (#2463):

- **Saldo com custo:** no produto contado que ainda não tem custo, o custo da planilha entra como custo médio, mesmo com a
  quantidade igual ou menor. Quem já tem custo não muda por essa planilha.
- **Saldo inicial (#2501):** esse custo aparece com a origem Saldo inicial, quem importou e quando, na prévia e no
  histórico do produto. Desfazer a importação tira o custo e a marca.
- **Planilha de produtos:** a categoria liga na existente pelo nome. A que não existe é criada, com um aviso na prévia e a
  lista no resultado. A inativa fica de fora, com aviso.
- **Desfazer a importação** apaga também a categoria criada, se nada mais a usa.
