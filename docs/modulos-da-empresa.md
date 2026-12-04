# Módulos da empresa (a "Loja de Módulos")

O que a **empresa** usa do Frivo. É uma terceira camada de acesso, **acima** do perfil de acesso
do usuário:

| Pergunta | Quem responde | Onde mora |
| --- | --- | --- |
| A **empresa** tem este módulo? | entitlement | `empresa_modulos` + `lib/modulos/*` |
| O **usuário** pode esta ação? | RBAC (perfil de acesso) | `lib/permissoes.ts` + `usuarios`/`perfis` |

As duas somam, e nenhuma substitui a outra: o gestor com todas as permissões **não** vê a Frota se
a empresa desligou a Frota; e ligar um módulo não dá permissão nenhuma a quem o perfil não dá.

Esta fase é só **organização** — simplificar a tela de quem não usa um pedaço do sistema. Não há
cobrança, plano nem preço aqui (isso vem muito depois, com o checkout). A coluna `empresas.plano`
continua sendo letra morta e não foi tocada.

## As três regras que sustentam tudo

1. **Ausência de linha = módulo ligado.** A tabela nasce vazia e continua vazia para quem nunca
   desligar nada; por isso o recurso entra sem mudar nada para ninguém. Não há backfill nem seed.
2. **O núcleo não desliga.** `clientes`, `ordens`, `calendario`, `equipes`, `relatorio-os`,
   `configuracoes` e `dashboard` respondem "tem" sempre — nem com linha gravada na mão no banco.
3. **Desligar nunca apaga.** Os veículos, os checklists e os pedidos de compra ficam onde estão;
   o módulo desligado impede **criar coisa nova**. Religar restaura tudo como estava.

## O catálogo é a espinha dorsal

`lib/modulos/catalogo.ts` é um registro único, puro (sem banco), onde cada módulo declara:

```ts
{ id, nome, descricao, icone, categoria, nucleo?, rotas?, permissoes?, dependeDe?, gateAtivo? }
```

- `rotas` → o que o **menu** e o **portão de rota** usam (prefixo mais longo ganha, e é por isso que
  `/configuracoes/checklists-veiculo` pertence à Frota sem arrastar o resto das Configurações);
- `permissoes` → a ponte com o RBAC: é assim que `exigirPermissao("veiculos", …)` sabe que aquela
  rota de API pertence à Frota;
- `dependeDe` → Compras depende de Estoque, QR Codes e PMOC dependem de Equipamentos, NFS-e e
  Custo de pessoal dependem do Financeiro, a Documentação ao cliente depende dos Documentos do
  colaborador e o Mapa da equipe depende do App do colaborador;
- `aoDesligar` → uma frase dizendo o que **continua** ao desligar (a confirmação da Loja mostra);
- `gateAtivo` → **a migração é módulo a módulo**. Só o módulo marcado assim tem o gate valendo nas
  três camadas. Os outros estão catalogados e seguem exatamente como sempre foram.

Hoje `gateAtivo` existe nos 21 módulos desligáveis: a migração terminou com o App do colaborador e o Mapa da
equipe (PR 9). O **Atendimento pelo WhatsApp** é o único de **padrão
desligado** (`padraoDesligado`): sem linha na tabela ele está desligado, e só liga com uma linha `ativo = true`.

| Área | Módulos com gate |
| --- | --- |
| Operação | Compras, Equipamentos, QR Codes, PMOC, Estoque, Projetos / obras, Portal do cliente, Relatórios gerenciais |
| Comercial | Orçamentos e leads, Contratos, Atendimento pelo WhatsApp (padrão desligado) |
| Financeiro | Financeiro, NFS-e, Custo de pessoal |
| Equipe | Desempenho (com as Comissões), Admissão digital, Documentos do colaborador, Documentação ao cliente |
| Campo | Frota, App do colaborador, Mapa da equipe |

## Como o gate age, camada por camada

| Camada | Onde | O que acontece com o módulo desligado |
| --- | --- | --- |
| Menu | `components/layout/sidebar.tsx` (`podeVer`) | o item some, inclusive para o administrador master |
| Rota | `lib/modulos/pagina.ts` (`exigirModuloNaPagina`) | redireciona para `/sem-permissao?modulo=…`, que explica que **a empresa desligou** (não é falta de permissão) |
| API | `lib/permissoes-server.ts` (`exigirPermissao`, `exigirAlgumaPermissao`, `exigirModuloNaApi`) | 403 com `{ erro, modulo }` |

A verdade é o **banco**, não o token: as permissões ficam congeladas no JWT do login, mas o módulo
é lido no `layout` do painel (que já é Server Component e já consulta o banco) e passado ao menu por
prop. Desligar vale em segundos, para todo mundo, sem ninguém sair e entrar de novo. O middleware
(Edge, sem banco) não foi tocado.

## O padrão dos campos-ponte (vale em cada leva daqui em diante)

Uma tela do **núcleo** costuma mostrar um campo que pertence a um módulo **opcional**. Com o
módulo desligado, esse campo **some** — em vez de ficar vazio e órfão, oferecendo um cadastro que
aquela empresa não tem. Quem decide é o mesmo provider do menu (`useModulos().tem(...)`).

| Tela (núcleo) | Campo-ponte | Módulo |
| --- | --- | --- |
| Formulário de equipe | "Veículos da equipe" | Frota |
| Ficha do colaborador | "Veículo padrão" | Frota |
| Execução da OS | seletor de veículo | Frota |
| OS › Materiais | separar, reservar, devolver, "Separado X de Y" | Estoque |
| OS / orçamento › Compras | botão "Solicitar compra de material" | Compras |
| Sino (alertas) | filas "a separar"/"a devolver" e avisos de veículo | Estoque / Frota |
| Nova OS | seção "Equipamentos atendidos" e o seletor do chamado | Equipamentos |
| OS › atividade | "Adicionar" e a lista da unidade | Equipamentos |
| Execução da OS e app do técnico | "Escolher da lista" / "Da lista", cadastro em campo | Equipamentos |
| Proposta de contrato | "Equipamentos cobertos" | Equipamentos |
| Dashboard | blocos Equipamentos e Frota | Equipamentos / Frota |
| Execução da OS e app do técnico | "Ler QR Code" | QR Codes |
| Ficha e lista de equipamento | "Gerar QR", "Etiqueta QR", aba QR Code, filtro e atalho "Sem QR" | QR Codes |
| Ações em massa | "Gerar QR" e "Imprimir etiquetas" | QR Codes |
| Dashboard › Equipamentos | KPI "Sem QR Code" | QR Codes |

**A distinção fina, que é o coração da leva do Estoque:** com o Estoque desligado some a **ponte
com o razão** (separação, reserva, devolução, extrato) — mas o **material consumido continua na
OS**, com quantidade, valor e quem informou. O custo do material é da **OS**, não do módulo
Estoque; confundir os dois apagaria da OS uma informação que é dela. O campo "Separado X de Y"
vira "Previsto X", e o consumo já vem preenchido com o previsto do item (não há separação de onde
herdar).

O que **fica** em todos os casos: o dado já gravado. O veículo que a equipe tinha, o pedido de
compra que já existe, o material já consumido. Desligar não apaga; religar devolve a tela.

## Degradação graciosa — a regra mais importante

Onde o **núcleo encosta num módulo opcional**, módulo desligado nunca é erro nem 403:

- `lib/estoque/servidor.ts` › `movimentar`: sem o módulo Estoque, não lança nada e devolve
  `movimentacao: null`. Informar o consumo de material e **concluir a OS** continuam funcionando
  (até com a amarra "exigir prestação de material" ligada); o consumo fica registrado na OS e o
  razão do estoque simplesmente não existe para aquela empresa.
- `app/api/veiculos` (GET): com a Frota desligada devolve **lista vazia**, não 403 — quem chama é o
  formulário da OS, do colaborador e da equipe, que são do núcleo. Tudo o que **escreve** veículo
  passa por `exigirPermissao("veiculos", …)` e é recusado.
- `app/api/pedidos-compra` (leitura): o pedido antigo continua aparecendo na OS depois de Compras
  ser desligado. Só **criar, editar, cancelar e enviar** são recusados.
- `lib/compras/notas.ts › lancarNota`: a NF de compra é um documento de **compra e de dinheiro**.
  Com o Estoque desligado ela **ainda vira conta a pagar** e não mexe no razão — e avisa isso em
  texto. Recusar faria a dívida com o fornecedor sumir por causa de um módulo opcional.
- `app/api/alertas` (o sino, que é do núcleo): não dá 403 — só para de contar o que é de módulo
  desligado, e responde com todo o resto. (Equipamentos e QR Codes não contam nada no sino: não há
  o que calar.)
- `app/api/equipamentos` (GET): com Equipamentos desligado devolve **lista vazia**, não 403 — quem
  chama é a OS e o orçamento, que são do núcleo. Tudo o que escreve equipamento é recusado.
- **Concluir a atividade da OS**: a exigência de "1 equipamento atendido" ganhou a saída `MODULO`
  (`lib/execucao/pendencias.ts`). Com Equipamentos desligado não há o que vincular, e concluir a OS
  é do núcleo: a trava sairia sem saída nenhuma. O vínculo OS↔equipamento é N:N e opcional, então
  nada mais no caminho da conclusão depende do módulo.
- `lib/execucao/cadastro-campo.ts`: com QR Codes desligado o equipamento cadastrado em campo nasce
  **sem etiqueta** — e nasce assim mesmo. Recusar o cadastro inteiro por causa de um módulo opcional
  perderia o equipamento que o técnico tem na frente. Com Equipamentos desligado o app nem oferece
  o cadastro (o retrato vem sem ele).
- `app/api/equipamentos` (POST com `gerarQrCode`): mesma regra — o equipamento é salvo, sem QR.

O 403 é para o **pedido direto** a um módulo desligado; o `if (tem(modulo))` é para o núcleo que
passa por ali. São as duas faces da mesma regra.

## Rotinas automáticas

`empresasComModulo(ids, modulo)` é o filtro dos crons: a rotina pula a empresa que desligou o
módulo e volta a rodar do ponto em que está quando religar — **sem gerar retroativo** do que não
aconteceu. Aplicado na rotina de faturamento de contratos (Financeiro). Um módulo com a base desligada conta como
desligado (`cadeiaDoModulo`): a rotina do PMOC pula a empresa que desligou Equipamentos.

## Onde se liga e desliga

**Configurações › Conta › Módulos**, atrás de "Configurações › Gerenciar" (a mesma permissão de
quem mexe em perfis de acesso — ligar módulo é configurar a empresa, não é permissão nova).

A tela oferece **só os módulos com `gateAtivo`**, de propósito: oferecer um interruptor antes de o
gate valer nas três camadas seria apagar a luz de um cômodo e deixar a do outro acesa. Os cartões
vêm por área (a `categoria` do catálogo) — ver "PR 11", abaixo.

Com o Estoque na tela, a **cascata Compras→Estoque ficou alcançável pelo clique**: desligar o
Estoque pergunta antes e diz que Compras cai junto; ligar Compras sem Estoque é recusado dizendo
o que falta. A **cascata QR Codes→Equipamentos** funciona igual: o QR é do equipamento, então
desligar Equipamentos arrasta QR Codes na mesma transação (com o aviso antes), e ligar QR Codes com
Equipamentos desligado é recusado dizendo o que falta.

**A dependência PMOC → Equipamentos** está no catálogo, mas o PMOC ainda não tem gate — ele entra
numa leva futura. Por isso a cascata só **arrasta e anuncia** módulos com `gateAtivo`: dizer "o
PMOC vai junto" e o PMOC continuar inteiro no menu seria mentir para quem está desligando. A regra
já vale do outro lado: quando o PMOC for ligável, `dependenciasFaltando` recusa ligá-lo com
Equipamentos desligado.

**O link público do QR não é gateado.** `/qr/<token>` e `/api/qr/<token>/chamado` continuam
abrindo: a etiqueta já está colada no equipamento do cliente, e desligar não apaga o que existe. O
que o módulo desligado impede é a empresa **gerar, imprimir e ler** etiqueta nova. As duas rotas
ficam catalogadas em `rotas` (documentam a superfície do módulo), com o comentário dizendo por quê.

Desligar pergunta antes e diz o que mais cai junto (dependência). Ligar não pergunta nada, mas é
recusado quando falta uma dependência, dizendo qual. Quem ligou/desligou e quando ficam na própria
linha da tabela e aparecem na tela.

## Banco

`empresa_modulos` (`empresa_id`, `modulo` TEXT, `ativo`, `alterado_por_id`, `alterado_em`), única
em `(empresa_id, modulo)`. `modulo` é texto, não enum: a validação mora no catálogo em código, e
módulo novo não exige mexer no banco. SQL aditivo e idempotente em
`prisma/sql/2027-01-18_empresa_modulos.sql`.

## Migração dos módulos restantes — PR 2 (preparação)

Antes de qualquer módulo novo ganhar gate, quatro coisas foram acertadas. **Nada muda para ninguém**: nenhum
`gateAtivo` novo, nenhuma tela nova, nenhum SQL.

1. **Nenhum opcional reivindica permissão do núcleo.** O levantamento achou duas bombas-relógio:
   - o App do colaborador reivindicava "Configurações › Gerenciar" — com o gate ligado, desligar o App daria
     403 em 37 APIs do núcleo, inclusive na tela de Módulos, a que religa o App (a empresa ficaria trancada);
   - o Mapa reivindicava "Equipes › Gerenciar" — desligar o Mapa travaria o cadastro de colaborador e equipe.

   Os dois ficaram **sem par de RBAC** (`permissoes: []`): o gate deles é pela rota. O relatório da OS
   (núcleo) também largou o "relatorios", que é dos Relatórios gerenciais — ele é conferido pelas permissões
   da OS. A trava (`tests/unit/modulos-preparacao.test.ts`): opcional nenhum usa RBAC do núcleo, e dois
   opcionais nunca disputam o mesmo par (módulo, ação).
2. **`/api/termo-templates` saiu de Documentos do colaborador**: são os termos de referência da proposta.
3. **`exigirModuloNaApi(empresaId, id)` recebe o ID DO CATÁLOGO.** Antes ela passava o id pelo mapa de
   permissões, o que só funcionava porque, nos seis módulos migrados, os dois nomes coincidem. Agora decide
   pelo catálogo: núcleo, id desconhecido e módulo sem gate nunca barram — nem com linha gravada na tabela.
   É a porta dos módulos sem par de RBAC (App, Mapa, Portal) e das rotas que aceitam várias portas.
4. **A matriz de Perfis conhece os módulos da empresa.** A permissão de um módulo desligado some da matriz
   (a linha inteira, ou só a ação dele numa linha mista: "Financeiro › Fiscal" com a NFS-e desligada) — mas
   fica **guardada** no perfil. Marcar linha ou coluna mexe só no que está na tela, e salvar copia o resto;
   religando, a caixa volta marcada. A tela diz quantas ficaram guardadas. Quem decide é
   `permissaoDeModuloDesligado` (catálogo), a mesma ponte RBAC → módulo do gate da API.

O ajudante dos testes com PostgreSQL real das próximas levas mora em `tests/util/modulos-pg.ts`
(schema descartável, sessão, rota de verdade, desligar/religar, contar para o "desligar não apaga").

## PR 3 — Relatórios gerenciais e Desempenho (com as Comissões)

**Relatórios gerenciais** é o relatório de **cumprimento de prazos** (`/ordens/cumprimento`) e o PDF dele para o
cliente. O módulo reivindica só "Relatórios › Ver": "Relatórios › Exportar" é também o **exportar das listas**
(ações em massa, do núcleo) e não pode cair junto. Por isso o PDF do cumprimento é barrado pela **rota**
(`exigirModuloNaApi(…, "relatorios")`), e o exportar das listas continua funcionando com o módulo desligado.

**Desempenho** leva as **Comissões** junto (decisão de produto): a mesma permissão ("Desempenho › Gerenciar") e o
mesmo fechamento do mês. Com o módulo desligado:

| Onde | O que acontece |
| --- | --- |
| `/desempenho/*` (painel, configuração, fechamento, revisão, premiações, ficha) | redireciona para `/sem-permissao?modulo=desempenho` |
| `/api/desempenho/*`, `/api/comissoes/*` | 403 com `{ erro, modulo }` (pelo par de RBAC, automático) |
| Configurações › Comissões | o cartão some (a permissão própria do item é de módulo desligado — regra nova, geral, da página de Configurações) |
| Modo TV público (`/relatorio/desempenho/<token>`) | **pausa**: continua no ar, sem ranking nem prêmio, com a explicação; religando, volta sozinho na próxima atualização (`lib/desempenho/tv-modulo-server.ts`) |
| App do técnico | a aba Desempenho some (`/api/tecnico/desempenho` responde "não participa"); a comissão some do retrato da atividade |
| Meu perfil / app › Comissões | `/api/perfil/comissoes` responde "não usa" — nunca 403, o Perfil é do núcleo |

**O que continua, de propósito:**

- **Justificar o atraso da OS** (núcleo): pede "Desempenho › Revisar" pelo RBAC, mas não passa pelo gate do
  módulo — a justificativa também pausa o SLA no relatório do cliente, então é fato da OS. Enquanto o módulo
  estiver desligado, a caixa "Desempenho › Revisar" some da matriz de Perfis; quem já tem continua justificando.
- **O cálculo das comissões** (`sincronizarComissoes`, `sincronizarExecutor`, `sincronizarContratos`): continua
  rodando, invisível. A comissão é conta derivada de um fato (a venda aprovada, a OS executada), como o material
  consumido na OS. Parar a conta faria, ao religar, ou faltar comissão devida ou despejar um retroativo de uma vez
  — os dois piores resultados. O que some são as telas, o extrato e o fechamento.
- **O vendedor** do orçamento e do contrato (`VendedorTravado`): é dado da venda, fica.

## PR 4 — Admissão digital, Documentos do colaborador e Documentação ao cliente

Os três são da área **Equipe** e ligam-se por permissão própria, sem par do núcleo: "Admissão digital › Gerenciar",
"Documentos › Criar / Gerenciar / Disciplinar" e "Documentos › Enviar" (este é da **Documentação ao cliente**).
As APIs já passavam por `exigirPermissao` com esses pares (`guardaDoRh`, `guardaDeDocumentos`, `guardaDeEnvio`),
então o 403 com o módulo vem sozinho, inclusive nas rotas da ficha (`/api/tecnicos/<id>/documentos-gerados`).

**Dependência:** a Documentação depende de Documentos. Desligar Documentos desliga a Documentação em cascata
(quem e quando registrados nas duas linhas); religar Documentos **não** religa a Documentação sozinha; ligar a
Documentação com Documentos desligado é recusado.

| Onde | O que acontece com o módulo desligado |
| --- | --- |
| `/admissoes`, `/documentacao-equipe`, `/documentacao-equipe/novo` | redireciona para `/sem-permissao?modulo=…` |
| `/api/admissoes/*`, `/api/documentos-gerados/*`, `/api/documentacao/*` | 403 com `{ erro, modulo }` |
| Configurações › Admissão e › Modelos de documento | o cartão some (regra da página de Configurações, PR 3) |
| Cadastro de modelos de documento | **gravar** = 403 com o módulo; **listar** continua (regra nova e geral em `exigirCadastro`, abaixo) |
| Ficha do colaborador (núcleo) | a aba **Admissão** some; o **Gerar documento** some, e com ele as ações sobre o que foi gerado (assinar, cancelar: a API é do módulo) |
| Sino | "admissão assinada esperando o contador" some; volta ao religar |
| Ficha do cliente › **Novo ▾** | "Envio de documentação da equipe" some (o filtro vale para todo item: a permissão diz de qual módulo é) |

**Regra nova, geral, no cadastro genérico** (`lib/cadastros/rotas.ts`): gravar (criar, editar, inativar,
reativar) um cadastro cujo requisito é **todo** de módulo desligado é criar coisa nova nele → 403 com o módulo.
Basta **um** requisito fora de módulo desligado para passar: o fornecedor, por exemplo, também aceita
"Configurações › Gerenciar" (núcleo) e nunca é barrado. Listar nunca é barrado (o histórico aparece).

**O que continua, de propósito:**

- **Links públicos que já saíram** (decisão de produto 2): o convite de admissão (`/admissao/<token>`) continua
  abrindo até vencer, e o colaborador termina o que começou; o pacote de documentação ao cliente
  (`/documentacao/<token>`) continua abrindo até vencer ou ser revogado. As rotas estão no catálogo, mas não
  passam pelo gate: a empresa sai do próprio registro.
- **O contrato assinado** continua na seção Documentos da ficha, com ou sem o módulo: é histórico da pessoa.
- **O que já foi assinado** pelo Documentos continua na lista de anexos da ficha (virou anexo). O que aguardava
  assinatura sai da tela enquanto o módulo estiver desligado e volta ao religar (assinar e cancelar são do módulo).
- Nenhuma rotina automática destes módulos: não há cron a pular.

## PR 5 — PMOC

O PMOC depende de **Equipamentos**: desligar Equipamentos agora arrasta o PMOC junto com o QR (a prévia avisa os
dois antes), e o PMOC não liga sem Equipamentos. O PMOC reivindica o RBAC "PMOC" inteiro; as rotas do plano
(`/api/pmocs/*`) já passavam por `exigirPermissao("pmoc", …)`, então o 403 com o módulo vem sozinho.

| Onde | O que acontece com o PMOC desligado |
| --- | --- |
| `/pmoc`, `/pmoc/<id>`, `/pmoc/novo` | redireciona para `/sem-permissao?modulo=pmoc` |
| `/api/pmocs/*` | 403 com `{ erro, modulo }` |
| `/api/listas/sugestoes` (o typeahead das listas) | passou a usar `exigirPermissao`: lista de módulo desligado = 403 com o módulo (vale para todos os módulos, não só o PMOC) |
| **OS → ocorrência automática** (`sincronizarOcorrenciasDaOs`, `sincronizarOcorrenciaDaResposta`) | **`if`, nunca erro**: abrir, iniciar, responder "Atenção" e concluir a OS seguem normalmente; nenhuma ocorrência nasce nem muda |
| Sino e painel de pendências | vencimento do plano, laudo, ocorrência nova e OS do PMOC atrasada somem; voltam ao religar |
| Registro do aviso de vencimento no histórico do plano (depois do sino) | não registra; religando, registra o que estiver valendo |
| Painel inicial | o bloco PMOC some (regra que já existia nos blocos) |
| Resumo da OS | o nome do plano fica (é da OS); o link para o plano some |
| Ficha do contrato, sugestão de PMOC da obra, laudos no endereço do cliente | já conferiam `temModulo("pmoc")`: passam a valer agora |

**Sem retroativo:** religando, cada OS volta a sincronizar na próxima mudança dela; as OS do intervalo só entram
pelo "Trazer do período" do plano, com a confirmação do escritório (que já existia).

**O que continua, de propósito:**

- **O documento público do plano** (`/relatorio/pmoc/<token>`) e o **relatório mensal** continuam abrindo
  (decisão de produto 2): é o papel que já foi ao cliente.
- **A página pública do QR** continua mostrando o plano do equipamento (é link público, e o plano não deixou de
  existir).
- **As OS que o cronograma já gerou** são OS (núcleo): continuam na agenda, no app e no relatório (com o RT do
  plano no cabeçalho, que é histórico).
- **Inativar um equipamento** continua tirando-o das OS futuras do plano: é coerência da OS, não cria nada no PMOC.
- **O Portal do cliente** ainda mostra os planos: esconder as seções de módulo desligado no portal é o PR 10.

## PR 6 — Orçamentos e leads, e Contratos

**O que cada um reivindica:** Contratos, o RBAC inteiro. Orçamentos, **só as ações da proposta** (ver, criar,
editar, aprovar, excluir, ver só os próprios). "Ver custo", "Alterar preço de tabela" e "Trocar vendedor" moram no
RBAC de Orçamentos, mas a OS, a medição, o estoque e o contrato também usam: ficam fora do módulo e continuam na
matriz de Perfis com ele desligado. Trocar o vendedor do **contrato** depende de Contratos, não de Orçamentos.

| Onde | O que acontece com o módulo desligado |
| --- | --- |
| `/orcamentos/*`, `/leads-site`, `/contratos/*` (inclusive reajustes e relatório) | redireciona para `/sem-permissao?modulo=…` |
| `/api/orcamentos/*`, `/api/contratos/*` | 403 com `{ erro, modulo }` |
| Gerar OS, gerar contrato, faturar e comprar faltantes **a partir da proposta** | 403 com o módulo (essas rotas usam a permissão do outro lado, então o gate é explícito) |
| Ligar/desligar proposta na OS | 403 com o módulo; a lista do que já está ligado continua (histórico) |
| Gerar orçamento da ocorrência do PMOC | 403 com o módulo, e o botão nem aparece |
| **Ações em massa** (cancelar orçamentos, suspender contratos…) | 403 com o módulo — **regra nova e geral**: vale para todo módulo cujo requisito da ação é todo de módulo desligado |
| Configurações › Orçamentos e propostas, › Termos de referência | o cartão some |
| Sino | lead novo e resposta do cliente (Orçamentos), reajuste pendente (Contratos) somem |
| Painel inicial | o bloco Comercial some só com **os dois** desligados (`algumModulo`) |
| Assistente (IA) | ferramenta de módulo desligado nem é oferecida — **regra nova e geral** (`podeUsar` olha o módulo) |
| Nova OS, editor do PMOC | o seletor de contrato some |
| Ficha da OS | a origem "Do orçamento X" fica sem o link; ligar e criar proposta somem |
| Ficha do cliente | o sinal de contratos some; o "Novo ▾" já filtrava (PR 4) |

**OS (núcleo) — `if`, nunca erro** (`lib/os/contrato-da-os-server.ts`): com Contratos desligado, o contrato que
chega no formulário de criar/editar a OS ou de aceitar o chamado é **ignorado**; a OS nasce e muda normalmente, e
o vínculo que ela já tinha fica. **Achado de multiempresa, corrigido de passagem:** criar e editar a OS gravavam
o `contratoId` sem conferir a empresa; agora contrato de outra empresa é 400 (o aceite do chamado já conferia).

**Rotinas (sem retroativo):**
- lembretes por e-mail das propostas (`/api/email/processar-lembretes`): empresa com Orçamentos desligado fica de
  fora; religando, seguem as regras de sempre (no máximo 1 por dia, até o limite);
- previsão do contrato no financeiro (`rolarHorizonteDePrevisoes`) e faturamento automático do contrato: empresa
  com Contratos **ou** Financeiro desligado fica de fora; religando, a rodada gera só o horizonte que falta;
- lembrete do pedido de compra do cliente: com Orçamentos desligado, a proposta aprovada sai do e-mail (a OS fica).

**O que continua, de propósito:**
- **A proposta que já foi ao cliente** abre, é aprovada ou recusada pelo link (decisão 2). O e-mail e o push de
  "o cliente respondeu" continuam indo ao responsável; o sino não avisa enquanto o módulo estiver desligado.
- **O lead do site e da calculadora é recebido e guardado** (decisão 3): o cliente e a proposta rascunho nascem
  como sempre; só o aviso no sino fica para quando religar.
- **`GET /api/contratos`** segue respondendo para quem cria OS, PMOC ou medição (é leitura, e as telas que
  escolhem contrato escondem o seletor). A lista de OS continua filtrando por contrato (histórico).
- **O pedido de compra do cliente** (núcleo) continua ligando o PO às propostas que ele cobre.
- **A comissão da aprovação** segue a regra do PR 3 (o cálculo continua, invisível).
- **O Portal** ainda mostra o contrato e o alerta de vencimento: esconder as seções é o PR 10.

## PR 7 — Financeiro

O módulo mais entrelaçado: OS, relatório, nota de compra, Desempenho, contrato e obra escrevem no financeiro.
**Desligado, nenhum deles falha** — a parte do dinheiro simplesmente não acontece (`if` no servidor, nunca 403).

**O que o módulo reivindica:** ver, medições, contas a receber, fluxo de caixa, perdas e **antecipar reembolso**
(gera conta a pagar). "Emitir NFS-e" e "Custo de pessoal" são os módulos NFS-e e Custo de pessoal (PR 8): até
lá, as telas deles (que moram em `/financeiro`) somem do menu junto, pela rota, e as APIs seguem.

**Fornecedores fica fora do gate** (`foraDoGate` no catálogo): mora em `/financeiro/fornecedores`, mas é de quem
compra também (Compras, Estoque, OS). Com o Financeiro desligado, gravar fornecedor pede Configurações › Gerenciar.

**As escritas entrelaçadas (Financeiro desligado):**

| Onde | O que acontece |
|---|---|
| Concluir a OS (escritório e app) | nada muda: concluir nunca escreveu no financeiro (teste prova) |
| Aprovar o relatório pelo link | aprova (assinatura gravada); a medição do relatório de medição completa **não** nasce. Religado, sai pelo "Gerar medição" da OS. Uma falha do financeiro nunca derruba a aprovação (já gravada) |
| Lançar a NF de compra | a mercadoria entra no estoque, **sem conta a pagar**; quem só gerencia o estoque lança (a permissão do financeiro não é pedida). O rascunho financeiro da tela é ignorado, não recusado |
| Fechar o mês do Desempenho | fecha (folha, comissões pagas); a conta a pagar de cada pessoa não nasce. Religar não cria as dos meses fechados |
| Contrato: criar, editar, reajuste | o contrato muda; previsão **nova** não nasce. Ajustar e cancelar a previsão que já existe continua (manter o dado antigo fiel ao contrato) |
| Medição da obra: aprovar (escritório e link) | aprova; não fatura. Religado, o "Faturar" da medição gera as contas |
| Medição da obra: faturar, liberar retenção, plano de recebimento | 403 com o módulo (só existem para gerar conta a receber) |

**Rotinas (sem retroativo):** contas a pagar recorrentes e o faturamento automático do contrato pulam a empresa —
inclusive a execução que **já estava aberta** (aprovar, nota, boleto, e-mail), que pausa onde está e segue do
mesmo ponto ao religar. As recorrentes geram de hoje em diante. A nota autorizada (aviso do PlugNotas ou
reconciliação) também não empurra a execução para o boleto: com Financeiro ou Contratos desligado ela fica onde
está, e o "Tentar de novo" responde 403 com o módulo.

**Telas:** todas as de `/financeiro` (e o recibo) redirecionam, menos Fornecedores. Na OS somem Faturar, Gerar
medição (cabeçalho, aba Financeiro e aba Relatórios), Faturar materiais, Emitir NFS-e, as despesas de campo e os
passos "Faturar a OS" e "Cobrança vencida"; as medições e as contas da OS continuam na aba (histórico). No
orçamento, some o Faturar (as faturas antigas continuam). Somem
também o bloco Financeiro do Painel, os avisos do sino (boletos pagos, faturamento, despesas a decidir), os
"Dados de pagamento" da ficha do colaborador e o financeiro da nota de compra. Na obra, o plano de recebimento
fica só para leitura e somem Faturar e Liberar retenção. Na ficha do cliente, o sinal de atraso continua (retrato
das contas que existem), sem valores nem atalho.

**Regra geral corrigida:** o cadastro e as ações em massa só deixavam passar quando ALGUMA porta aceita estava fora
de módulo desligado — mesmo que a pessoa não tivesse essa porta. Agora contam só as portas **que a pessoa tem**.
E as ações em massa de fornecedor aceitam as mesmas portas do cadastro (antes, só fluxo de caixa).

**O que continua, de propósito:**
- **A medição que já foi ao cliente** continua sendo aprovada pelo link (decisão 2), e a cobrança dela nasce: é o
  fim de um documento do próprio Financeiro que já estava no ar; religado, está tudo coerente.
- **O webhook do banco (boleto pago)** continua registrando o recebimento: o dinheiro entrou de verdade.
- **O pedido de compra do cliente** continua anotando o PO nas faturas que ele cobre (núcleo).
- **Cancelar a OS que está numa medição viva** continua barrado (como hoje): religue o Financeiro para cancelar a
  medição antes.
- **O Portal** ainda mostra a aba financeira: esconder as seções é o PR 10.

**Dependência efetiva (vale para todo módulo):** a empresa que desligou a base ANTES de o dependente ganhar gate
(Equipamentos antes do PMOC; o Financeiro antes da NFS-e e do Custo de pessoal) não tem a linha do dependente — a
cascata só grava quem tinha gate na hora. Agora `modulosDesligados` devolve o conjunto **efetivo**
(`comDependencias`): o dependente com gate cai junto, em cascata, e `empresasComModulo` olha a cadeia inteira
(`cadeiaDoModulo`). A Loja mostra o estado real. Religar a base traz de volta quem nunca teve linha; desligar a base
de novo grava a linha de quem estava fora só por tabela (a cascata conta as linhas, não o efetivo). Sem SQL, sem
backfill: nenhuma linha existente muda.

## PR 8 — NFS-e e Custo de pessoal

Os dois ganham `gateAtivo` e dependem do Financeiro: desligar o Financeiro agora leva os dois (com quem e quando), e
nenhum liga sem ele. As APIs (`/api/fiscal/*`, `/api/folha/*`) já passavam por `exigirPermissao("financeiro",
"fiscal" | "folha")`, então o 403 com o módulo vem sozinho; o cadastro dos modelos de encargos também (escrita).

| Onde | Com a NFS-e desligada |
| --- | --- |
| Central de notas e Dados fiscais (`/financeiro/notas-fiscais`, `/financeiro/fiscal`) | redirecionam; o item some da gaveta de Configurações |
| Emitir NFS-e (medição, fatura, OS) | o botão some; a lista das notas (histórico) continua; o `?nfse=emitir` do Faturar não abre nada |
| **Rotina do contrato, etapa NFS-e** | **não emite** (`if` no servidor): vira pendência dizendo para registrar a NF à mão. Com a NF registrada, a rodada segue para o boleto. Religada, a rodada seguinte emite sozinha |
| Contrato | a chave "Emitir a NFS-e sozinha" trava, com o porquê; o valor salvo não muda |
| Sino | os avisos das notas somem |
| Conta a receber | a nota continua listada, sem o atalho para a central |
| Ações em massa | "Aplicar dados fiscais" some (e a rota responde 403 com o módulo) |

| Onde | Com o Custo de pessoal desligado |
| --- | --- |
| Custo de pessoal, encargos, importar, folha do colaborador | redirecionam |
| Ficha do colaborador | a aba Folha some (novo e editar) |
| Dados de pagamento | cada porta só vale com o módulo dela: quem só tem a folha deixa de ver (como a API) |
| Modelos de encargos | listar não cria os padrões; nascem ao religar |
| Obra | "Recalcular a mão de obra" some (403 com o módulo); a média por função continua (o último custo gravado), sem a origem |

**O que continua, de propósito:**
- **O aviso do PlugNotas e a reconciliação** continuam trazendo a resposta da nota que já estava na prefeitura: é
  fato externo (como o boleto pago no PR 7). A autorizada libera a cobrança; a recusada fica registrada.
- **Os dados fiscais do serviço** (código, ISS, retenções) continuam no cadastro: são do serviço, e as retenções
  valem para o líquido do Financeiro mesmo com a nota emitida fora do Frivo.
- **O PDF da nota antiga** continua para quem vê medições ou contas a receber.
- **Concluir a atividade da obra** continua congelando o custo da mão de obra com o último custo gravado: nunca bloqueia.
- **Fechar o mês do Desempenho** não escreve na folha (só gera conta a pagar, que é do Financeiro).

## PR 9 — App do colaborador e Mapa da equipe

Os dois ganham `gateAtivo`. Nenhum tem par de RBAC: o app usa as permissões da OS e o mapa, "Equipes › Gerenciar",
que são do núcleo (o PR 2 tirou os dois pares errados). O gate é pela rota, e o Mapa depende do App: desligar o App
leva o Mapa junto.

| Onde | Com o App do colaborador desligado |
| --- | --- |
| `/tecnico` (o app; é onde o técnico cai ao entrar) | **o aviso claro** no lugar do app: "O app está desligado", que a empresa desligou e para falar com o escritório; e o botão Sair. Nunca o "sem permissão", que mandava de volta para o próprio app |
| A fila do aparelho | **o aviso ainda sobe o que ficou no celular** (a execução feita sem sinal e o checklist do veículo) e diz quantas gravações faltam. Nada é apagado do aparelho |
| Rotas de `/api/tecnico` (Meu dia, agenda, atividade, catálogo, despesas, pagamento, desempenho, QR, conversas) | 403 com o módulo |
| `/api/tecnico/sync`, `/api/tecnico/checklist-diario` | **nunca barradas** (`foraDoGate`): concluir a OS sem sinal não pode se perder porque a empresa desligou o app depois |
| `/api/tecnico/posicao` | nunca 403: responde "rastreio desligado" e não grava (abaixo) |
| Push | quem está no **modo técnico** não recebe (o toque abriria o aviso). Não fica registrado: religando, nada chega atrasado. O escritório recebe igual |
| Equipes › App do colaborador | a tela **fica** (guarda as Conversas e os setores, do núcleo e do WhatsApp); as opções do app dão lugar ao aviso e ficam guardadas |

| Onde | Com o Mapa da equipe desligado (ou o App) |
| --- | --- |
| Operações › Mapa | sai do menu; a página manda para `/sem-permissao` com o módulo; `/api/mapa/posicoes` dá 403 |
| A posição que o app envia | `{ rastreio: false }`, sem gravar (como quando a empresa desliga o rastreio): o app para de capturar. A última posição guardada fica |
| O app (App ligado) | chega com o rastreio desligado: nem pede o GPS. A opção "Rastrear localização" da empresa não muda |
| Equipes › App do colaborador | a chave do rastreio trava, dizendo que o Mapa está desligado |

**O que continua, de propósito:**
- **Os acessos dos técnicos** não são desativados: religando, cada um entra como antes.
- **As OS** continuam no escritório (atribuir, reagendar, concluir pela tela da OS): o app é um jeito de executar,
  não o dono da OS.
- **O lado do escritório das Conversas** continua; o que for escrito ao técnico ele lê quando o app voltar.

## PR 10 — Portal do cliente

O portal ganha `gateAtivo`. Ele não tem par de RBAC (o contato do cliente tem as permissões dele) e tem sessão
própria (`lib/auth-portal`), então `exigirModuloNaPagina` e `useModulos` não servem lá: a empresa vem da sessão do
contato, que a leu do cadastro do cliente. Tudo passa por `lib/portal/modulos-server.ts` (uma leitura só, o cache de
`modulosDesligados`):

- `modulosDoPortal(empresaId)`: o mapa dos módulos que o portal mostra (portal, Financeiro, Contratos, PMOC,
  Equipamentos, QR Codes, Orçamentos);
- `exigirPortalNaApi(empresaId, ...outros)`: a guarda de toda rota de `/api/portal` (403 com o módulo);
- `permissoesComModulos(permissoes, modulos)`: as permissões **efetivas** do contato. A que depende de um módulo
  desligado vale false enquanto ele estiver desligado; o cadastro do contato não muda.

| Onde | Com o Portal desligado |
| --- | --- |
| Toda tela do portal (layout protegido) | a mensagem clara no lugar da tela, sem menu: "O portal do cliente não está disponível no momento" e que nada foi apagado |
| Rotas de `/api/portal` (chamado, pedido de compra, senha, fotos, PMOC, obras) | 403 com o módulo; nada é gravado |
| Ficha do cliente, aba Portal | a mensagem no lugar da chave e dos acessos; liberar, gerar senha e revogar respondem 403. Os acessos ficam guardados |
| "Esqueci a senha" | o link não sai (a resposta pública é a mesma de sempre) |
| Lembrete do pedido de compra (rotina) | vai na versão "sem portal" (o relatório de cada OS pelo link público, responder com o pedido) |
| E-mail da recusa do pedido | vai igual, com o motivo, sem o botão do portal |

| Onde | Com o módulo da seção desligado (portal ligado) |
| --- | --- |
| Financeiro | Faturas sai do menu e a página mostra "Esta seção não está disponível"; o início não mostra faturas, boletos nem medições a aprovar |
| Equipamentos | sai do menu, a página mostra a seção indisponível, a foto dá 403; **o chamado com equipamento abre sem ele** (`if`, nunca recusa) |
| PMOC | os documentos do plano dão 403; a seção de PMOC some de Documentos e do início; as ocorrências e as visitas previstas somem dos equipamentos |
| Contratos | a seção de contratos some de Documentos e o aviso de vigência do início |
| QR Codes | a etiqueta some do equipamento |
| Orçamentos | o pedido de compra só lista as OS |

**O que continua, de propósito:**
- **Os links públicos por token** (relatório da OS, medição, orçamento, QR) não são o portal: continuam abrindo.
- **O "definir senha" de um link já enviado** continua: o contato cria a senha e, ao entrar, vê a mensagem.
- **Configurações › Portal** continua: a marca do portal também é a da página pública do QR.
- **O sino dos chamados do portal** continua: os chamados antigos são histórico (e o QR usa o mesmo aviso).
- **O QR "só para logados"** continua mandando ao login do portal; com o portal desligado, a empresa deve desmarcar
  essa opção para o chamado pelo QR abrir sem login.

## PR 11 — o acabamento da Loja

A tela de **Configurações › Conta › Módulos** (`components/config/modulos-client.tsx`) virou a Loja:

- **cartões por área** (Operação, Comercial, Financeiro, Equipe, Campo — a `categoria` do catálogo; só agrupa; o
  App do colaborador e o Mapa da equipe entraram na área Campo com o PR 9);
- cada cartão diz **do que depende** ("Depende de Estoque") e **o que leva junto** ao desligar ("Desligar leva
  junto: NFS-e e Custo de pessoal");
- desligado com a dependência desligada, o **"Ligar" trava** e diz o que ligar antes (o servidor já recusava com
  409; agora a tela nem oferece);
- a **confirmação de desligar** diz o que acontece (some do menu, as telas param), **o que continua** (o
  `aoDesligar` do catálogo — ex.: no Financeiro, "concluir a OS, aprovar o relatório e lançar a NF de compra
  continuam") e o que cai junto, com "Nada é apagado" uma vez só;
- **religar não religa quem caiu junto** (como sempre foi no servidor), e o aviso agora diz quais continuam
  desligados.

A **matriz de Perfis** já escondia as permissões de módulo desligado desde o PR 2 (`secoesVisiveis`), com a conta
das que ficam guardadas no perfil.

## O que ficou de fora (de propósito)

- os **links públicos por token** (QR, relatório, medição, proposta, convite de admissão): ficam abertos;
- **cobrança**: não há preço, plano nem checkout nesta fase; `empresas.plano` continua letra morta (não é módulo);
- `licitacoes`: limpo do código no PR 1 (ver `docs/golive-acabamentos.md` › e.);
- busca na Loja: com 21 cartões em 5 áreas, não fez falta;
- middleware: continua sem ler banco.
