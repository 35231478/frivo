# QA de ponta a ponta — rodadas 1 a 4

Sessão de QA (5ª da varredura). O sistema foi usado como alguém de outra empresa que nunca o viu: cada tela clicada e os fluxos feitos até o fim, conferindo no banco o que chegou.

Os achados das quatro sessões de área (app.md e app-g1 a g4, operacional.md, financeiro-portais-relatorios.md, configuracoes.md) foram lidos antes. O que já estava lá não entra na tabela. Quando o teste mostrou que um desses ainda existe, ele aparece só em "Reconfirmados".

## Ambiente

- **Código:** rodadas 1 e 2 na master f0b2caff; rodada 3 na master 256ab349, com o reteste do QA-01 e do QA-16 refeito na f56161da. Rodada 4 na master 3e4a38fe; QA-49, QA-50 e QA-58 conferidos de novo na a879c43d (a master no fim da rodada). Sempre em build de produção (`next build` + `next start`).
- **Depois do teste das rodadas 1 e 2:** entraram na master os PRs #477, #485, #486 e #487. O diff deles não toca nenhuma tela ou mensagem desta lista.
- **Banco:** PostgreSQL local `frivo_qa`, com schema por `prisma db push` e dados do `scripts/vendas/seed-demo.ts`.
  - Empresa A: Polar Climatização, demonstração.
  - Empresa B: Gelo Sul, criada do zero pela tela /admin/empresas.
  - Nenhum banco de produção e nenhum dado real.
- **Telas:** 1366x768 (desktop) e 390x844 (iPhone 13, com área segura emulada top 47 / bottom 34).
  - O WebKit não está instalado no ambiente, então o mobile rodou em Chromium com a emulação do aparelho.
- **App do técnico:** perfil persistente por usuário, que guarda o progresso do primeiro acesso como um celular real.
  - Câmera falsa do Chromium e geolocalização fixa.
  - "Sem sinal" vem de `context.setOffline(true)`.
- **Varredura automática:**
  - Carga: todas as 150 rotas do escritório e da impressão, nas duas telas. Registra console, erros de página, HTTP ≥ 400, rolagem horizontal, parágrafos longos e emoji.
  - Cliques: até 30 controles por página no desktop. Todo POST/PUT/PATCH/DELETE para /api foi interceptado, então clicar não gravava nada. Mutação sem diálogo antes é marcada como "sem confirmação".
- **Ressalvas:**
  - O ambiente não tem internet. A busca de CEP e o código IBGE (`/api/fiscal/municipio` → 404) falham por isso e não entram como defeito.
  - O gatilho de histórico da assinatura (`prisma/sql/2027-04-12_tecnico_assinatura.sql`) não é criado pelo `db push`. Foi aplicado à mão no banco local; ver QA-02.

**Severidade:**
- **Crítico:** perde dado, vaza dado, trava fluxo ou cobra errado.
- **Alto:** o usuário fica sem saída ou o dado sai errado.
- **Médio:** confunde ou exige contorno.
- **Baixo:** acabamento.

## Resumo

**Rodada 4 (master 3e4a38fe; QA-49, QA-50 e QA-58 conferidos de novo na a879c43d):**
- **Reteste:** QA-32 (os dois casos), QA-36, QA-39, QA-41, QA-43, QA-23, QA-25 e DOC-32 resolvidos. QA-42 continua, com outro sintoma. QA-04 continua em parte.
- **Crítico:** 1, QA-49. Uma medição adicional ligada a um contrato, num mês que já tem conta, é aprovada sem conta a receber. "Informar recebimento" marca a medição como paga, mas o dinheiro não entra no caixa. Não é falha de segurança nem perda de dado do servidor no sentido da regra desta sessão: é cobrança errada, e fica com a dona (Financeiro). Há um teste e2e `todo` que reproduz.
- **Alto:** 2. QA-50: Nova medição mensal num mês já cobrado. A a879c43d já avisa, mas ainda cria, e a medição aprovada fica sem conta. QA-58: a folha de etiquetas de QR impressa sai em 1 página com 9 de 30 etiquetas.
- **Médio:** 7 (QA-51, QA-53, QA-55, QA-56, QA-57, QA-59, QA-62). **Baixo:** 5 (QA-52, QA-54, QA-60, QA-61, QA-63).
- **Exercitado pela primeira vez:**
  - Financeiro: contas a pagar e a receber, baixa parcial, estorno, fluxo de caixa, comissões e NFS-e até a homologação.
  - WhatsApp e atendimento sem conta real, por webhook assinado.
  - Veículos e checklist diário.
  - Desempenho e Modo TV.
  - Importação e exportação.
  - PDFs de 12 documentos.
  - As 35 Configurações nos 5 grupos, no desktop e no celular.
  - O escritório inteiro em 390 px.

**Rodada 3 (master 256ab349):**
- **Crítico:** 1, QA-32. Gerar medições do mês cobra de novo a mensalidade de um contrato cuja conta da competência já existe sem medição (recebida direto da previsão, ou lançada à mão). Reproduzido do zero com o CT-45. Não é falha de segurança nem perda de dado no servidor, então fica com a sessão dona (Financeiro), sem PR de correção desta sessão.
- **Alto:** 1 novo (QA-33). Reteste: QA-01, g2-01/g2-02 e DOC-32/DOC-41 resolvidos (QA-01 na f56161da).
- **Médio:** 7 (QA-34 a QA-40). **Baixo:** 8 (QA-41 a QA-48).
- **Fluxos fechados nesta rodada:** (a), (c) até a medição aprovada, o fim do (b), o fim do (e) e o fim do (h).
- **Telas que mudaram hoje:** todas passam (Configurações, lista de OS com Tipo e foto, conferência de materiais na OS, Confirmar recebimento no link do relatório, fotos do veículo pelo app).
- **Isolamento:** a página pública do QR da Gelo Sul, aberta logada na Polar, mostra só o cartão público.

**Rodadas 1 e 2:**
- **Crítico:** nenhum.
  - Isolamento entre empresas e permissões por perfil foram testados por URL direta e pela API (seção "Isolamento e permissões"). Nenhuma rota devolveu nem alterou dado de outra empresa.
- **Alto:** 1 novo (QA-01). Mais 2 Altos de área reconfirmados (g2-01/g2-02 e DOC-32).
- **Médio:** 14 (10 na rodada 1, 4 na rodada 2). **Baixo:** 16 (12 + 4).
- **Fluxos testados até o fim:**
  - (b) orçamento, aprovação por link, OS, agenda, execução no app, conclusão e aceite do cliente;
  - (f) usuários, perfis e isolamento;
  - (g) execução sem internet;
  - (h) até a primeira tela de uma empresa nova;
  - (d) chamado pelo QR e pelo portal até a OS (rodada 2);
  - (e) até a entrada no estoque: nota de compra, produtos, estoque e conta a pagar (rodada 2).
- **O que ainda não foi feito:** a fatura e o recebimento da medição de contrato do fluxo (c). A MED-2 parou em PC_RECEBIDO para não somar teste em cima do QA-32.

## Defeitos

| Código | Sev. | Tela / rota | Passos | O que acontece | O que deveria | Print | Dono |
|---|---|---|---|---|---|---|---|
| QA-01 | Alto | App › OS › equipamento (/tecnico?ver=os&a=…) | 1) Tipo de OS com fotos antes/depois (Limpeza química, OS-1226 da demo). 2) Abrir um equipamento e tocar "Iniciar limpeza" sem tirar foto de antes. | O botão aceita com 0 fotos de antes. Depois disso a câmera do rodapé só tira "Depois" e não há botão para Antes. O equipamento mostra 20/20 com a barra cheia. O "Concluir atividade" verde leva a "Faltam fotos… Sem permissão para concluir sem as fotos" e "Voltar". A única saída é escondida: tocar numa foto de depois e escolher "Mover para Antes". | "Iniciar limpeza" pede a foto de antes primeiro (ou avisa e deixa pular, se a empresa permitir). Enquanto faltar antes, a câmera oferece Antes, e o equipamento não aparece completo. | qa-01-iniciar-limpeza.jpg, qa-01-limpeza-sem-antes.jpg, qa-01-concluir-sem-antes-depois.jpg, qa-01-concluir-trava.jpg | App |
| QA-02 | Médio | Ambiente / processo (prisma/sql, seed, testes) | Subir um banco por `prisma db push` (CI, ambiente novo, demo) e salvar a assinatura do técnico. | Aparece "Assinatura salva." e `tecnicos.assinaturaUrl` grava, mas `tecnico_assinaturas` fica vazia, porque o histórico vem de um gatilho que só existe no SQL avulso. `temAssinatura` (lib/tecnico/primeiro-acesso-server.ts) lê o histórico, então o primeiro acesso pede a assinatura de novo. Onde o SQL foi aplicado à mão funciona; em banco novo, não. | O histórico é gravado pelo código, como o resto, ou o passo de preparo do banco (seed, CI, criação de ambiente) aplica os SQL de prisma/sql que o código pressupõe. | — | App |
| QA-03 | Médio | Configurações › Usuários › Novo usuário (empresa sem e-mail configurado) | Empresa nova, sem e-mail. Criar um usuário. | O diálogo mostra a etiqueta "Convite enviado" e, logo abaixo, "O e-mail não saiu (E-mail não configurado ou inativo)". | A etiqueta diz o que aconteceu ("Convite criado", "E-mail não enviado"), e o caminho que funciona (copiar link / WhatsApp) vem em primeiro. | qa-03-convite-enviado-sem-email.jpg | Configurações |
| QA-04 | Médio | OS de contrato com valor 0 (/ordens/[id]) | OS-1226 (contrato CT-41, R$ 0,00), concluída e confirmada pelo cliente. Abrir o Resumo e tocar "Gerar medição". | "O QUE FALTA" diz "Gerar a medição para faturar a OS". O botão responde 400 "Nada a faturar: a OS não tem itens executados nem serviços adicionais marcados 'Cobrar' com preço." A pendência não tem como ser resolvida, e a OS fica fora de "Faturada" para sempre. Ainda oferece "Emitir NFS-e" para uma OS de R$ 0. | Sem nada a cobrar, a OS não lista medição como pendência, ou oferece "Encerrar sem faturar". | qa-04-medicao-nada-a-faturar.jpg | Operacional (pendência) / Financeiro (medição) |
| QA-05 | Médio | Primeiro login do administrador de empresa nova | Criar a empresa em /admin/empresas, entrar com o administrador. | Depois de definir a senha, cai no Calendário vazio. A Implantação, que é o passo a passo, só aparece num destaque do Dashboard e em Configurações › Conta, fora do menu principal. | Empresa com implantação aberta entra na Implantação, ou o menu tem a entrada enquanto ela não termina. | qa-fluxo-h-primeiro-acesso.jpg, qa-05-empresa-nova-calendario.jpg | Configurações |
| QA-06 | Médio | /leads-site (perfil Vendas, qualquer empresa) | Entrar como Vendas da Gelo Sul e abrir o menu Comercial. | "Leads do site — leads da calculadora de BTU do site" aparece para todas as empresas, mas os leads da calculadora só vão para a empresa TERMOFRIO_EMPRESA_ID (já anotado em configuracoes.md:964 como origem). Para as outras é uma tela sempre vazia. | A tela só existe para a empresa que tem a calculadora (por configuração), ou cada empresa recebe os seus leads. | qa-06-leads-site.jpg | Configurações |
| QA-07 | Médio | App › OS › Cheguei | Empresa sem e-mail configurado. Técnico toca "Cheguei". | O técnico vê o aviso "Horário registrado. O e-mail de aviso não pôde ser enviado." Offline vem "Sem sinal, o aviso só sai se ele voltar logo." A configuração de e-mail é do escritório, não do técnico. | O técnico vê só "Horário registrado". A falha do aviso ao cliente vai para o escritório (OS / pendências). | — | App |
| QA-08 | Médio | /atendimento (módulo WhatsApp desligado) | Empresa sem WhatsApp. Abrir Atendimento e clicar nos filtros. | A tela inteira aparece (filtros Não lidas, Minhas, Sem dono, Encerradas), cada clique gera 403 em /api/atendimento/conversas, e surge um texto vermelho. | Com o módulo desligado, um estado vazio que leva à configuração (ou a rota fora do menu). | — | Operacional |
| QA-09 | Médio | /orcamentos e /prazos (desktop) | Abrir a página na primeira carga, depois do login. | Uma vez em cada, erro de hidratação React #418, seguido de vários "Cannot read properties of null (reading 'parentNode')". Não repetiu em 12 recargas: intermitente. Parecido com DOC-01 (links públicos), mas em telas do escritório. | Sem erro de hidratação (datas/horas formatadas iguais no servidor e no navegador). | — | Operacional |
| QA-10 | Médio | Desempenho › Configuração › Modo TV | Com o link da TV gerado, tocar "Trocar link". | Gera o link novo na hora, sem perguntar. O anterior para de funcionar e não há desfazer (a TV da empresa sai do ar). | Confirmar antes ("A TV que usa o link atual vai parar"). | — | Configurações |
| QA-11 | Médio | Orçamento aprovado → Gerar OS | ORC-2418 aprovado pelo link → "Gerar OS". | A OS nasce com o tipo genérico "Atendimento". O diálogo não deixa escolher o tipo, e o tipo decide checklist, fotos e materiais no app. | O diálogo pergunta o tipo (sugerindo pelo serviço do orçamento). | qa-fluxo-b-orcamento-aprovado.jpg | Operacional |
| QA-12 | Baixo | Configurações › Implantação | Empresa nova, abrir a Implantação. | O cabeçalho diz "0 de 7 etapas", mas a lista vai até 8 (a etapa opcional 4 também é numerada). "Opcional" aparece 3 vezes. | Número e lista iguais; o opcional sem número ou marcado uma vez. | qa-12-implantacao-etapas.jpg | Configurações |
| QA-13 | Baixo | /admin/empresas › Nova empresa | Salvar com campos inválidos. | Só o primeiro erro aparece, e só depois da ida ao servidor (400). | Validação no campo, todos os erros de uma vez. | — | Configurações |
| QA-14 | Baixo | App › primeiro acesso | Técnico novo entra pela primeira vez, em aparelhos diferentes. | O contador muda entre as telas ("1 de 7", depois "1 de 6", "1 de 5") conforme as permissões e o que já foi feito. | O total é calculado uma vez e não muda no meio. | — | App |
| QA-15 | Baixo | App › OS concluída | OS-1226 depois de concluída. | A aba diz "Fotos 0", e o resumo da conclusão "12 fotos". As fotos dos equipamentos não contam na aba. | O mesmo número nos dois lugares, ou a aba diz que conta só as gerais. | — | App |
| QA-16 | Baixo | App › Materiais / lista da OS | Lançar material na OS-1226. | A opção de equipamento repete o local ("Biblioteca · Biblioteca"). Na lista da OS o local aparece 3 vezes (grupo, local, nome). | O local uma vez. | — | App |
| QA-17 | Baixo | Relatório da OS (escritório e link) | Abrir o relatório da OS-1226. | "OS OS-1226" (prefixo dobrado). "0 resposta(s)" ao lado de "Formulário respondido". | "OS-1226"; a contagem certa ou nenhuma. | — | Financeiro |
| QA-18 | Baixo | Orçamento › detalhe | ORC-2418 depois de "Copiar link". | Mostra "Reenviar por e-mail" sem nunca ter enviado por e-mail. "A faturar \| A faturar" repetido. "Colégio Novo Horizonte — Colégio Novo Horizonte" quando o fantasia é igual à razão social. | "Enviar por e-mail"; o rótulo uma vez; o nome uma vez. | — | Operacional |
| QA-19 | Baixo | POST /api/publico/orcamento/[token]/aprovar | Aprovar com campo faltando. | A resposta traz o detalhe interno do zod (`detalhes.formErrors` / `fieldErrors`). A tela não usa isso. A aprovação dupla é bloqueada, como deve. | Só a mensagem em português. | — | Financeiro |
| QA-20 | Baixo | Seletor de cliente (orçamento, OS) e /clientes/novo | Navegar por teclado / leitor de tela. Abrir /clientes/novo com perfil sem "criar". | O seletor não tem papel combobox/option, e a busca não tem rótulo. /clientes/novo volta calado para a lista. | Papéis ARIA e rótulo. "Sem permissão" como nas outras telas. | — | Configurações (componente busca-select) |
| QA-21 | Baixo | App › Câmera rápida offline → Conferir fotos → Geral da OS | Sem sinal, tirar foto pela câmera rápida e classificar como "Geral da OS". | A foto chega ao escritório com a legenda "Câmera rápida — antes", embora não seja de antes de equipamento nenhum. | Legenda vazia ou "Geral da OS". | qa-fluxo-g-concluida-offline.jpg | App |
| QA-22 | Baixo | App › Concluir atividade | Concluir a OS-1271 sem resumo e sem tocar em "Confirmar o previsto / Não usei material". | Conclui sem perguntar nada dos materiais previstos (1 item). O tipo de OS diz que o material é opcional, mas o previsto fica sem resposta. | Com material previsto, pedir confirmação de uma das duas opções. | qa-fluxo-g-concluida-offline.jpg | App |
| QA-23 | Baixo | Relatório › envio ao cliente | OS-1226 concluída, cliente sem contato marcado para relatório. | O envio é bloqueado com a orientação "Marcar na aba Comunicação", sem levar lá. | Botão que abre o contato do cliente nessa aba. | — | Financeiro |

## Defeitos — rodada 2

| Código | Sev. | Tela / rota | Passos | O que acontece | O que deveria | Print | Dono |
|---|---|---|---|---|---|---|---|
| QA-24 | Médio | OS aberta por chamado (/ordens/[id]) | Abrir chamado pelo QR (/qr/[token]) e outro pelo portal do cliente. Abrir as OS no escritório. | As duas OS mostram "Aberta por Marina Duarte", e o histórico diz "Marina Duarte — Chamado aberto via QR Code". `criado_por_id` é o primeiro gestor da empresa (app/api/qr/[token]/chamado/route.ts:103-145), mesmo quando o chamado do portal traz o `contato_origem_id`. O registro de quem abriu fica errado. | "Aberta por Ana (QR Code)" / "Aberta por Júlia (portal)". O gestor só como dono técnico do registro, sem aparecer como autor. | qa-24-chamado-aberta-por.jpg | Operacional |
| QA-25 | Médio | Página pública do QR › Abrir chamado | Preencher só nome e descrição e enviar. | Aceita sem e-mail e sem telefone. A confirmação diz "A equipe recebe a solicitação e entra em contato pelos dados informados", mas nenhum dado de contato foi informado. | Pedir ao menos um contato (e-mail ou telefone), ou trocar a frase quando não houver. | qa-25-qr-protocolo.jpg | Financeiro (portais e páginas públicas) |
| QA-26 | Médio | /clientes/[id] (consulta) › abas Portal e Comunicação | Cliente sem contato (Clínica Vitta). Abrir a aba Portal ou Comunicação. | O estado vazio "Nenhum contato cadastrado… Cadastrar contatos" tem o botão desativado, porque está dentro do `fieldset disabled` da consulta (components/forms/cliente-form.tsx:737 e :758). Nada diz que é preciso ir em Editar. O mesmo beco aparece no envio do relatório (QA-23, "Marcar na aba Comunicação"). | O botão leva à edição do cliente já na parte de contatos. | — | Operacional |
| QA-27 | Médio | /clientes/[id]/editar › Contatos | Adicionar o contato "Júlia", com e-mail julia.vitta@…, e salvar. Repetir com os mesmos dados. | Grava dois contatos iguais (mesmo nome e mesmo e-mail) no mesmo cliente, sem aviso. A aba Portal passa a oferecer "Dar acesso ao portal" para os dois, com o mesmo e-mail de login. | Avisar ou recusar o contato repetido (mesmo e-mail no mesmo cliente). | — | Operacional |
| QA-28 | Baixo | /clientes/[id]/editar › Portal | Liberar o acesso de um contato. | O contato fica "Aguardando 1º acesso" e o login no portal funciona, mas o cabeçalho continua "Desligado, nenhum contato deste cliente acessa o portal" até recarregar a página. | O cabeçalho atualiza junto. | qa-28-portal-desligado-apos-liberar.jpg | Operacional |
| QA-29 | Baixo | Cadastro de contato | Salvar o nome "Júlia Compras QA". | Grava "Júlia Compras Qa": a capitalização automática desfaz siglas. | Manter maiúsculas que o usuário digitou (ou só capitalizar o que veio todo em minúsculas). | — | Operacional |
| QA-30 | Baixo | Página pública do QR (/qr/[token]) e portal › Abrir chamado | Abrir o QR de um equipamento; abrir o seletor de equipamento do portal. | O QR mostra "Matriz · Recepção · Recepção" e duas linhas com a mesma data ("Próxima prevista 10/12/2026" e "Próxima manutenção 10/12/2026"). O portal lista "Split laboratório (Laboratório · Laboratório)". Mesmo padrão de QA-16. | O local uma vez; a próxima manutenção uma vez. | qa-fluxo-d-portal-chamado.jpg | Financeiro (portais e páginas públicas) |
| QA-31 | Baixo | Cabeçalho da OS | Chamado aberto pelo QR. | A etiqueta diz "Chamado do portal" (o QR grava origem PORTAL_CLIENTE; não existe origem QR). O histórico diz "via QR Code". | A etiqueta segue o histórico ("Chamado pelo QR"). | qa-24-chamado-aberta-por.jpg | Operacional |

## Defeitos — rodada 3

Testados na master 256ab349 (build de produção), com o mesmo banco de demonstração das rodadas 1 e 2.

| Código | Sev. | Tela / rota | Passos | O que acontece | O que deveria | Print | Dono |
|---|---|---|---|---|---|---|---|
| QA-32 | **Crítico** | Financeiro › Medições › Gerar medições do mês | 1) Contrato CT-45 (R$ 1.500/mês) gera as previsões CT-45/202612, CT-45/202701… 2) Em Contas a receber, "Informar recebimento" na previsão CT-45/202701 (o cliente pagou adiantado). 3) Gerar medições de janeiro/2027. | A MED-8 cobra de novo a mensalidade de janeiro do CT-45 (R$ 1.500), já recebida. Ao ser aprovada, a conta vira R$ 3.600 com o mês pago dentro. O mesmo vale para conta lançada sem medição: o CT-41 de dezembro (CR-942, A_RECEBER, ref. 12/2026) entrou de novo na MED-2. `cobrancaDoContrato` (lib/faturamento/medicao-contrato-server.ts:25) só enxerga medição ou previsão **com** `medicaoId`. | O contrato com conta da competência já lançada, recebida ou em aberto, não entra de novo. A tela diz "já cobrado" e aponta a conta. | qa-32-med2-cobra-mes-ja-cobrado.jpg, qa-32-jan-recebida-e-cobrada-de-novo.jpg | Financeiro |
| QA-33 | Alto | Medição mensal de cliente com 2 contratos | Cliente com CT-41 e CT-45. Gerar medições de dezembro e aprovar a MED-2 pelo link. | A conta a receber da MED-2 (R$ 3.600 = CT-45 1.500 + CT-41 2.100) fica com o número **CT-45/202612** e `contrato_id` do CT-45. O CT-41 some da conta do contrato dele, e o CT-45 aparece com R$ 3.600 no mês. | Uma conta por contrato, ou uma conta do cliente sem número de um contrato só, com as duas competências ligadas. | — | Financeiro |
| QA-34 | Médio | Medição gerada (/financeiro/medicoes/[id]) | Gerar medições de dezembro em 08/12/2026. | MED-2 com emissão 08/12/2026 e **vencimento 01/12/2026**: nasce vencida. A previsão CT-45/202612, que vencia 05/12 (dia do contrato), passa para 01/12 (dia do cliente), porque a medição tem 2 contratos. | Vencimento nunca antes da emissão. Com contratos diferentes, a regra fica visível antes de gerar. | — | Financeiro |
| QA-35 | Médio | PMOC › Cronograma › Novo item; depois Identificação › Salvar | Equipe Preventiva sem ninguém com a competência "Manutenção preventiva". Criar o item com Tipo = Manutenção preventiva e "Quem executa" = o do plano. | O diálogo esconde os técnicos sem a competência, mas oferece as equipes e "O do plano" mesmo sem nenhum competente, e salva. O erro só aparece depois, em outra aba: Salvar a identificação (RT, ART) dá 400 "A equipe não tem colaboradores ativos com competência neste tipo de OS…". | O diálogo do item recusa (ou avisa) na hora, com o mesmo filtro dos técnicos. | qa-35-pmoc-equipe-sem-competencia.jpg | Operacional |
| QA-36 | Médio | Nova OS (/ordens/nova) | Escolher Equipe Preventiva e Tipo = Limpeza química. Abrir a OS. | 400 "Sem competência neste tipo de OS: Rafael Moura, Diego Santana". O atalho "Habilitar a competência num colaborador…" lista só os outros 5, nunca os dois que bloqueiam. A mesma mensagem aparece 3 vezes. | O atalho começa pelos nomes do erro. Uma mensagem só. | — | Operacional |
| QA-37 | Médio | Banco de demonstração (scripts/vendas/seed-demo.ts) | Abrir a OS-1226 (Limpeza química, executada por Rafael) ou publicar um PMOC de Manutenção preventiva com qualquer equipe. | Nenhum colaborador da Polar tem competência alguma, mas a demo já tem OS desses tipos executadas por eles. Nova OS e PMOC da demo travam até alguém marcar competências à mão. | A demo nasce com as competências que as OS dela já usam. | — | Configurações (demo) |
| QA-38 | Médio | OS › Comercial › Produto do catálogo → Estoque › Separação | Pôr "VALVULA DE SERVICO 1/4 FLANGE" ×4 como produto do catálogo na OS-1275. Abrir a separação. | "Esta OS não tem material nos itens. Nada a separar." O estoque não reserva nem baixa: só o material **dentro de um serviço** entra na separação (lib/estoque/separacao-server.ts lê `osMaterial`). Com o mesmo produto como material de um serviço, separação, consumo e devolução funcionam. | O produto do catálogo na OS entra na separação, ou a tela diz por que não e oferece pôr como material. | qa-38-produto-fora-da-separacao.jpg | Operacional |
| QA-39 | Médio | Novo colaborador › Dados profissionais | Desligar "Usa o app de campo" (vem ligado) sem ter escolhido perfil. | O "Perfil de acesso" passa sozinho para **Financeiro** (o primeiro Supervisor/Financeiro da empresa), e o colaborador é salvo com acesso ao financeiro. | Sem perfil até o administrador escolher. Ou sugerir o de menor acesso, com destaque. | qa-39-perfil-financeiro-sozinho.jpg | Configurações |
| QA-40 | Médio | Financeiro › Faturamento de contratos; Nova medição | Contrato sem faturamento automático. Procurar onde faturar o mês. | "Faturamento de contratos" diz "Nenhum contrato com faturamento automático" e não aponta "Gerar medições do mês". Em "Nova medição", Mensal fixo + contrato vinculado não traz a mensalidade (0 itens, "Adicione ao menos um serviço ou produto"). | A tela de faturamento mostra também os contratos manuais do mês com o botão de gerar. O contrato vinculado preenche a mensalidade. | — | Financeiro |
| QA-41 | Baixo | App › Meu dia › Próxima parada | Concluir a OS-1271 sem sinal no mesmo aparelho. Voltar para Meu dia. | "Próxima parada" continua apontando a OS-1271 (concluída) até tocar em Atualizar. | Some assim que a conclusão entra na fila. | — | App |
| QA-42 | Baixo | Resumo da OS-1271 × relatório | Comparar os horários. | O resumo da OS diz Início 21:44; o relatório diz Chegada/Início 21:41. | O mesmo horário nos dois. | — | App |
| QA-43 | Baixo | App › equipamento da OS | Abrir um equipamento. | O cabeçalho é " · OS-1274": o título antes do ponto vem vazio (OS sem descrição curta). | Sem o ponto quando não há título. | — | App |
| QA-44 | Baixo | Nova OS | Abrir a tela; escolher um cliente com um só local; escolher quem executa. | "Obrigatório: escolha uma equipe ou um ou mais colaboradores." aparece antes de qualquer toque e continua depois de escolher. Local fica "Selecione" mesmo com um só local. | Erro só depois de tentar salvar. O local único vem escolhido. | — | Operacional |
| QA-45 | Baixo | PMOC, cronograma e OS | Abrir o seletor "Quem executa". | "Equipe Equipe Preventiva" (o nome da equipe já começa por "Equipe"), como no OS do dia de operacional.md. O cabeçalho da OS-1275 diz "Sem responsável" com "Rafael Moura (resp.)" na atividade. | Nome uma vez; o responsável da atividade aparece no cabeçalho. | qa-35-pmoc-equipe-sem-competencia.jpg | Operacional |
| QA-46 | Baixo | Separação e devolução (/estoque/separacao/[os], /estoque/devolucao/[os]) | Abrir as telas. | Título "Separar material ·" e "Devolver material ·" com ponto sobrando; coluna "DISPONÍVEL" duas vezes; "Material prestado contas". | Sem ponto; cabeçalho uma vez; "Contas prestadas". | r3-devolucao.jpg | Operacional |
| QA-47 | Baixo | Financeiro (vários) | Gerar medições; ver contas a receber e a lista de medições. | Painel "Gerar medições mensais" com mês e ano sem rótulo; "6 criada(s), 0 ignorada(s)"; categoria "Contrato (sem cadastro)" nas previsões de contrato; a lista de medições mostra "Fatura 1" na coluna NÚMERO da MED-1. | Rótulos, plural certo, categoria do contrato e o número da medição. | — | Financeiro |
| QA-48 | Baixo | App › primeiro acesso; colaborador | Primeiro acesso do Tiago; salvar um colaborador. | O contador começa "1 de 8" e vira "1 de 6" no passo seguinte. "Salvar alterações" do colaborador volta para a lista sem nenhuma mensagem. Na OS, "1 materiais". | Um total só; "Colaborador salvo."; "1 material". | — | App / Configurações / Operacional |

## Defeitos — rodada 4

Testados na master 3e4a38fe (build de produção), com o mesmo banco de demonstração. QA-49, QA-50 e QA-58 foram conferidos de novo na a879c43d, a master no fim da rodada.

| Código | Sev. | Tela / rota | Passos | O que acontece | O que deveria | Print | Dono |
|---|---|---|---|---|---|---|---|
| QA-49 | **Crítico** | Financeiro › Medições › Nova medição (Adicional) | 1) Nova medição, tipo **Adicional**, Colégio Novo Horizonte, contrato vinculado CT-45, referência 03/2027, 1 item "Troca de capacitor" R$ 380 (MED-26). 2) Enviar e aprovar. 3) Informar recebimento. | A aprovação não cria conta a receber (0 contas com `medicao_id` da MED-26). `contaDaMedicao` (lib/financeiro-server.ts, `refMes/refAno` gravados sempre que há contrato) bate no índice único `contas_receber_contrato_id_ref_ano_ref_mes_key`, porque 03/2027 já tem a conta CT-45/202703. `gerarContaReceberDaMedicao` engole o P2002 e devolve `null`. A medição mostra "Líquido a receber R$ 380,00". O recebimento a marca **Pago**, e os R$ 380 não aparecem em contas a receber nem no fluxo de caixa (Realizado de dezembro: 6.802,40, sem os 380). Continua na a879c43d. | Medição adicional gera a sua conta, sem ocupar a competência da mensalidade. Sem conta, a aprovação falha alto em vez de seguir. | qa-49-adicional-sem-conta.jpg, qa-49-adicional-paga-sem-conta.jpg | Financeiro |
| QA-50 | Alto | Financeiro › Medições › Nova medição (Mensal fixo) | Nova medição Mensal fixo, CT-45, fevereiro/2027. O mês já está recebido na conta CT-45/202702. Criar, enviar e aprovar. | Na 3e4a38fe nasce sem aviso (MED-25). Na a879c43d aparece "Este mês do contrato já foi cobrado na conta CT-45/202702.", mas "Criar medição" continua liberado. A MED-31 foi criada e aprovada: PC_RECEBIDO, "Líquido a receber R$ 1.500,00", 0 contas (mesmo P2002 do QA-49), e NFS-e liberada. Informar recebimento a marcaria paga sem conta. As duas foram canceladas. | Com a competência já cobrada, a medição mensal do contrato não é criada, ou é criada sem a mensalidade. O servidor recusa. | qa-50-aviso-mas-cria.jpg, qa-50-aprovada-sem-conta.jpg | Financeiro |
| QA-58 | Alto | Equipamentos › QR Codes › Imprimir (/qrcodes/imprimir) | Escolher 30 QR Codes, Imprimir (A4). | Sai 1 página com 9 etiquetas: as outras 21 são cortadas. O menu inferior do celular (Início, OS, Agenda, Clientes, Mais) sai impresso por cima, porque a largura do A4 é menor que `lg`. O `@media print` da tela solta `html, body, main`, mas não o `div.flex.h-screen.overflow-hidden` do painel nem o filho `overflow-hidden`. | Todas as etiquetas, em quantas folhas precisar, sem o menu. | qa-58-qr-impressao-9-de-30.jpg | Operacional |
| QA-51 | Médio | Financeiro › Contas a pagar › Nova conta | Digitar vencimento 15/12/2026; ligar "Repetir esta conta". | O vencimento vira 08/12/2026 (hoje) e "Cobrar sempre no 8º dia", e o campo Vencimento some. Quem não reparar grava 12 contas no dia errado. | O 1º vencimento é o digitado (15/12) e o dia do mês sai dele (dia 15). | qa-51-vencimento-trocado.jpg | Financeiro |
| QA-53 | Médio | Configurações › Clientes e comunicação › WhatsApp | Com o módulo Atendimento desligado, o administrador abre o cartão. | "Seu perfil de acesso não libera esta configuração (WhatsApp)." O perfil é Administrador; o que falta é o módulo. Ligado o módulo em Módulos, o cartão abre na hora. | "O módulo Atendimento está desligado", com o atalho para Módulos. | — | Configurações |
| QA-55 | Médio | Atendimento › conversa › Abrir OS | Mensagem do cliente chega pelo webhook; "Abrir OS" na conversa. | A descrição vem **vazia**, embora o rótulo diga "Veio do que o cliente escreveu neste atendimento". O botão "Abrir OS" fica desabilitado sem dizer por quê: exige pelo menos 5 letras (components/atendimento/painel-os.tsx). | A descrição vem preenchida com a mensagem. Botão bloqueado diz o que falta. | qa-55-abrir-os-whatsapp.jpg | Operacional |
| QA-56 | Médio | Veículos › Checklist › Diário | Ligar o checklist diário obrigatório hoje (08/12). Abrir a aba Diário. | Rafael aparece com "Sem registro" de 02 a 07/12: cobra dias anteriores à regra existir. | A cobrança começa no dia em que a regra foi ligada. | qa-56-diario-sem-registro.jpg | Operacional |
| QA-57 | Médio | Veículos (lista) × Checklist diário | Ver a lista de veículos e depois o checklist diário. | A lista mostra um responsável em cada veículo, mas o checklist diz "Todos com veículo padrão (0)". O checklist usa o veículo padrão do colaborador (`tecnicos.veiculo_id`), outro vínculo. Nenhuma das telas explica a diferença. | Um vínculo só, ou o checklist explica e oferece "usar o responsável como veículo padrão". | — | Operacional |
| QA-59 | Médio | Configurações › Comissões; Desempenho › Fechamento | Regra "10% sobre serviços, técnico que executou, dividir igual". OS-1271 executada por Rafael (com login) e Diego (sem login), R$ 850. | Rafael recebe R$ 42,50 (fechamento de dezembro e app "R$ 42,50 a receber"). A metade de Diego some: o fechamento mostra Diego com comissão R$ 0,00 e nenhuma tela diz que colaborador sem login não recebe comissão. | Diego recebe a parte dele, ou a regra e o fechamento avisam "Diego Santana não tem acesso: a parte dele (R$ 42,50) não é paga". | qa-59-comissao-fechamento.jpg | Financeiro |
| QA-62 | Médio | Escritório no celular (390 px), listas e formulários | Usar as telas com o dedo. | 124 das 150 rotas têm controles abaixo de 32 px. Os piores:<br>- a caixa "Selecionar" de cada linha das listas tem 16x16 (abaixo do mínimo de 24 px da WCAG 2.2);<br>- três ícones de 28x28 lado a lado (Visualizar, Editar, **Inativar**), com 2 a 4 px entre eles;<br>- "Abrir calendário", "Mais ações" de contas a receber e "Mês anterior/seguinte", 28x28.<br>Nenhuma rota tem rolagem horizontal. | Alvos de pelo menos 44 px no celular (ou área de toque estendida), e espaço entre Editar e Inativar. | qa-62-alvos-de-toque-390.jpg | Configurações (componente de lista) |
| QA-52 | Baixo | Financeiro › Contas a pagar | Baixa parcial de R$ 500 numa conta de R$ 1.200. | O banco grava PAGO_PARCIAL, mas a linha continua "A vencer 1.200,00" até recarregar. Contas a receber atualiza na hora. | A linha muda junto. | — | Financeiro |
| QA-54 | Baixo | Atendimento › conversa › painel Ordens de serviço | Abrir a conversa do Colégio Novo Horizonte. | OS-1283 a OS-1286 (PMOC de 08 a 11/2027) aparecem com 08/12/2026, a data de criação. A OS-1286 é para 15/11/2027. | A data prevista. | qa-54-painel-os-data.jpg | Operacional |
| QA-60 | Baixo | App › OS sem tipo | OS criada sem tipo ("Atendimento"). | O botão diz "Iniciar limpeza" / "Limpeza iniciada". | "Iniciar atendimento" quando a OS não é de limpeza. | — | App |
| QA-61 | Baixo | Configurações › Exportar dados | Baixar tudo (.zip). | O pacote (19 CSVs; contagens conferidas, nada da Gelo Sul) não traz medições nem NFS-e. "Últimas exportações: Nenhuma exportação ainda." continua depois do download. | Medições e notas no pacote; a lista atualiza. | — | Configurações |
| QA-63 | Baixo | Contas a receber no celular › ⋮ › Informar recebimento | Abrir o diálogo em 390 px. | "Confirmar recebimento" fica abaixo da dobra (o diálogo ocupa a tela toda). É preciso rolar dentro do diálogo sem nenhuma pista; Cancelar fica mais abaixo ainda. | Rodapé do diálogo fixo com o botão principal à vista. | qa-63-informar-recebimento-390.jpg | Financeiro |

**Reconfirmado na rodada 4:** QA-33. O detalhe da conta CT-45/202703 (R$ 1.500) lista os itens da MED-20 inteira (CT-45 1.500 + CT-41 2.100). A correção (#522) entrou na master depois deste teste; o reteste fica para a rodada 5.

## Reconfirmados (já estavam nos documentos de área e continuam na master testada)

| Item | Onde estava | O que foi visto agora |
|---|---|---|
| g2-01 / g2-02 (Alta) | app-g2.md | OS-1226 com os 3 equipamentos feitos (20/20 cada): a aba mostra "Equipamentos 0 de 3" e os chips "Em andamento". |
| DOC-32 / DOC-41 (Alta/Média) | financeiro-portais-relatorios.md | Relatório da OS-1226: período "04/12/2026 → 04/12/2026" e atividade "04/12/2026 às 09:00". A execução foi em 07/12 das 21:14 às 21:30. |
| OS-35 (três "Gerar medição") | operacional.md | Continua. Na OS de R$ 0 piora com QA-04. |
| g1-42 / POR-10 ("by Termofrio") | app-g1.md, financeiro-portais-relatorios.md | Também no rodapé do menu do escritório da Gelo Sul ("frivo by Termofrio"). |

## Reteste na master atual (rodada 3)

Os Altos que as sessões donas corrigiram depois do PR da rodada 2. Primeiro na master 256ab349; depois que o PR da correção do QA-01 entrou, refeito na master f56161da, também em build de produção:

| Item | Situação | O que foi visto |
|---|---|---|
| QA-01 (Alto) | **Resolvido na f56161da** | Na 256ab349 continuava: OS-1274 nova (Limpeza química), "Iniciar limpeza" ativo com 0 fotos de antes e, depois do toque, só a câmera de "Depois". Na f56161da (commit bfbc04b6), o Split sala 8 da mesma OS, sem foto, mostra "Tirar foto de antes" no lugar de "Iniciar limpeza", e a câmera fica em "Antes". |
| g2-01 / g2-02 (Alta) | Resolvido | OS-1226 mostra "3 de 3" e cada equipamento "Feito". |
| DOC-32 / DOC-41 | Resolvido | Relatório da OS-1226: data 07/12/2026, chegada/início 21:14, fim 21:30 (a execução real). |
| QA-16 ("Bloco novo › Bloco novo") | Resolvido no app, continua no escritório | Na f56161da o app mostra "Bloco novo · Split Hi-Wall…". A lista de equipamentos do PMOC (/pmoc/[id], aba Equipamentos AVAC) ainda diz "Bloco novo › Bloco novo". |
| QA-17 ("OS OS-1271") | Continua | Na descrição da fatura e da conta a receber CR-950. |

## Reteste na master atual (rodada 4)

O que as sessões donas publicaram dos defeitos desta sessão. Testado na master 3e4a38fe, em build de produção.

| Item | Situação | O que foi visto |
|---|---|---|
| QA-32 caso 1: previsão recebida direto | **Resolvido** | CT-45/202702 recebida sem medição. "Gerar medições" de fevereiro/2027 mostra "Já cobrado CT-45: conta CT-45/202702", e a MED-15 cobra só o CT-41 (R$ 2.100). Print qa-r4-qa32-fev-ja-cobrado.jpg. Teste e2e sem `todo`, passando. |
| QA-32 caso 2: conta lançada sem medição | **Resolvido** | Conta A_RECEBER de 04/2029 sem medição: gerar o mês não cobra de novo (e2e). Baixa parcial de R$ 500 na previsão CT-45/202703: ela continua PREVISTO com os 500 e vira a conta da MED-20, e o recebido conta. O mesmo caso pela **Nova medição** manual é o QA-50. |
| QA-36 | **Resolvido** | Equipe Corretiva + Limpeza química: um aviso só ("Sem competência…: Thiago Barros, Igor Nogueira"). O atalho começa por "Thiago Barros (nesta atividade)" e "Igor Nogueira (nesta atividade)". Print qa-r4-qa36-atalho.jpg. |
| QA-39 | **Resolvido** | Desligar "Usa o app de campo" deixa "Sem perfil". Religar volta a Técnico. |
| QA-41 | **Resolvido** | OS-3 da Gelo Sul concluída sem sinal. Meu dia mostra "3 OS, 2 concluídas", e Cheguei/A caminho passa para a OS-2. A conclusão oferece "Próxima parada OS-2". Print qa-r4-qa41-meudia-sem-sinal.jpg. |
| QA-42 | **Continua, outro sintoma** | Resumo e relatório agora batem na chegada, mas a seção "Horários e duração" do relatório interno da OS-3 mostra "Atendimento · Início 08/12/2026 às 22:00 · Duração —". É a data agendada (lib/relatorio-os/dados.ts:505 `inicio: a.dataAgendada ?? a.criadoEm`), e é **depois** da conclusão (03:11 a 03:18). Mesmo efeito na OS-1271 ("07/12 às 22:30"). A versão do cliente não tem a seção. Print qa-r4-qa42-horario-agendado.jpg. |
| QA-43 | **Resolvido** | "Limpeza… · OS-1274" sem ponto solto. Print qa-r4-qa43-barra.jpg. |
| QA-04 | **Continua em parte** | O cabeçalho diz "Sem cobrança" e a aba Financeiro "Nada a cobrar nesta OS… coberto pelo contrato". Mas O QUE FALTA ainda traz "Gerar a medição para faturar a OS", e a mesma aba diz "Gere a medição desta OS e aprove-a para emitir a nota". Print qa-r4-qa04-pendencia.jpg. |
| QA-23 | **Resolvido** | "Marcar contato do cliente" leva a /clientes/[id]/editar?aba=comunicacao, com "Já marquei, atualizar". Print qa-r4-qa23-marcar-contato.jpg. |
| QA-25 | **Resolvido** | O QR público exige e-mail ou telefone. Print qa-r4-qa25-contato-obrigatorio.jpg. |
| DOC-32 | **Resolvido** | Relatório público da OS-1226: 07/12 das 21:14 às 21:30. |

## Rodada 4: o que foi exercitado

| Área | Resultado | Conferido |
|---|---|---|
| Contas a pagar | Passa, salvo QA-51 e QA-52. Repetida 12x (CP-638 a CP-649, dia 15); baixa parcial de R$ 500; estorno com motivo (histórico riscado). | `contas_pagar` PAGO_PARCIAL 500/700; estorno volta o saldo. |
| Contas a receber | Passa. Baixa parcial na previsão (continua PREVISTO com R$ 500) e estorno com motivo. QA-33 reconfirmado. | — |
| Fluxo de caixa | Passa. "Realizado" de dezembro: entradas 6.802,40 = 2.850 + 952,40 + 1.500 + 1.500, sem os estornados. Os R$ 380 da MED-26 faltam (QA-49). | Soma das contas RECEBIDO do mês. |
| Conciliação | Só existe a sincronização do Banco Inter, que pede conta real. Não testável aqui. | — |
| Comissões | Passa, salvo QA-59. A regra gera o lançamento (850 × 10% ÷ 2 = 42,50), que aparece no fechamento de dezembro e no app do Rafael. | `comissao_lancamentos` LIBERACAO 42,50. |
| NFS-e | Até onde o ambiente deixa. "Emitir NFS-e" na MED-2 abre a homologação e trava antes de enviar, com a lista do que falta: empresa não ativa no PlugNotas, CPF/CNPJ do cliente inválido, CEP, serviço do catálogo em cada item. | Print qa-r4-nfse-homologacao.jpg. |
| Portal do parceiro | **Não existe no código**: há só o portal do cliente (testado nas rodadas 1 e 2). | — |
| WhatsApp e atendimento, sem conta real | Passa, salvo QA-53, QA-54 e QA-55. IDs fictícios salvos; "Testar conexão" dá "Não foi possível falar com a Meta" (sem internet). Mensagem entra por webhook assinado com o App Secret local, e o cliente é achado pelo telefone. Responder mostra "Não enviada: Não foi possível falar com a Meta". Abrir OS cria a CHM-3 em Solicitações. Encerrar pede motivo. | Antes de configurar: console com 404 em /api/configuracoes/whatsapp/preferencias e /modelos. |
| Veículos e checklist | Passa, salvo QA-56 e QA-57. Modelo "Checklist diário do veículo (QA r4)", obrigatório seg–sex, veículo padrão do Rafael = PLR0A01. O app abre direto no checklist, que é enviado com foto; o escritório mostra "Feito 03:47". | — |
| Desempenho e Modo TV | Passa. Modo TV em 1920x1080 sem estouro. "Trocar link" revoga o antigo (404). | Print qa-r4-modo-tv-1080.jpg. |
| Importação | Passa. CSV de clientes com 1 linha boa e 4 ruins: a prévia explica cada erro (CNPJ, obrigatórios, e-mail "x@", UF "GX"), grava só a boa e cria a unidade Principal. | Cliente no banco. Obs.: o CNPJ do Colégio Novo Horizonte no seed é inválido, então a planilha não o atualiza. Print qa-r4-importacao-previa.jpg. |
| Exportação | Passa, salvo QA-61. O zip traz LEIA-ME e 19 CSVs. | 80 contas a receber, 40 a pagar e 9 clientes, iguais ao banco; nenhum dado da Gelo Sul. |
| PDFs (A4) | Passa, salvo QA-58. 12 documentos: relatório da OS interno e público (2 e 7 páginas, com fotos), recibo, medição, orçamento, DANFE, documento do PMOC (7 páginas), relatório mensal do PMOC, cumprimento de prazos (4 páginas), etiquetas de QR. Sem cabeçalho cortado e sem página em branco. Os PDFs do servidor repetem cabeçalho e rodapé "Página N de M". A 2ª página do orçamento tem só a aprovação digital, e a última do cumprimento de prazos só o quadro "Percentual": aceitável. | Boleto: 404 "Nenhum boleto emitido" (correto sem Inter). |

### Configurações nos 5 grupos

- **Abrir, salvar e dar retorno:** os 35 cartões, os 3 avançados e Modelos de e-mail, no desktop e no celular (390). Todo "Salvar" mostra o retorno ("Portal do cliente salvo.", "Configurações do QR Code salvas.", …), sem erro de página nem HTTP ≥ 400. A exceção é o WhatsApp com o módulo desligado (QA-53).
- **Efeito de verdade:**
  - Numeração: "próximo conta a pagar" 700 → a conta criada sai CP-700. Um número menor que o maior já usado não salva: o botão fica desabilitado com "O mínimo permitido é 2419", e a API responde 409 com a mesma frase.
  - Orçamento: validade padrão 15 dias → o Novo orçamento vem com "Validade 23/12/2026".
  - Tela inicial: "Ordens de serviço" → a administradora entra em /ordens; o técnico continua no app.
  - Módulos: ligar Atendimento mostra o menu e o cartão WhatsApp na hora.
  - Checklist diário obrigatório: o app abre no checklist.
  - Comissões: a regra gera o lançamento.
  - Os valores originais foram restaurados depois do teste.

### Celular 390: o escritório na rua

- **Cobertura:** todas as 150 rotas do escritório, em iPhone 13 (Chromium) com área segura.
- **Rolagem horizontal:** nenhuma.
- **Erros:** nenhum erro de página; os únicos HTTP ≥ 400 são de rotas sem dado na demo (/compras/pedidos/[id], /projetos/[id]).
- **Fluxo do gestor com o dedo:** dá para fazer. Abrir OS, ver a agenda, ⋮ da conta → Informar recebimento → confirmar.
- **Onde atrapalha:**
  - alvos pequenos (QA-62);
  - o botão principal do diálogo abaixo da dobra (QA-63);
  - o ícone "Cancelar OS" (28x28) no canto do cartão da OS, perto de onde o polegar toca para abrir. Ele pede confirmação, então fica como observação.
- **Menu inferior fixo:** não cobre o conteúdo; a lista rola por baixo dele.

## Telas que mudaram hoje

| Tela | Resultado | Conferido no banco |
|---|---|---|
| Confirmar recebimento no link do relatório | Passa. O botão só aparece com o aceite pendente (OS-1271 sim, OS-1226 não). Nome vazio dá "Informe o nome completo de quem confirma.". Depois de confirmar, o relatório diz "confirmou pelo link em 08/12/2026 às 00:11", e o cartão da OS no escritório também. | `os_aceites`: CONFIRMADO, "Sra. Helena Coordenadora", REMOTO, nota 4. Print r3-confirmar-recebimento.jpg. |
| Pedir fotos do veículo pelo app | Passa. "Pedir fotos ao responsável" no PLR0A01 → "Pedido enviado ao app do responsável." e "Fotos pedidas a Rafael Moura em 08/12" com "Cancelar pedido". No Meu dia do Rafael: faixa "Fotos do veículo PLR0A01 · Frente, traseira e laterais · Fotografar"; 4 fotos → "Fotos do veículo guardadas. Sobem sozinhas." | Pedido com `atendido_em`; `veiculos.fotos` com 4 fotos (FRENTE, TRASEIRA, LATERAL_ESQUERDA, LATERAL_DIREITA); 1 operação `fotosVeiculo` na fila de sync. Print r3-fotos-veiculo-app.jpg. |
| Lista de OS com Tipo e foto | Passa. Colunas Número/Cliente/Status/Tipo de OS/Responsável/Abertura/Prevista/Prioridade/Equipe, sem rolagem horizontal. Filtro rápido "Materiais a conferir 1" → OS-1226; busca sem resultado → "Nada combina com “zzzzqa”" com Limpar filtros; Pendências mostra "Materiais a conferir 1". | Print r3-lista-os-tipo.jpg. |
| Conferência de materiais dentro da OS | Passa. OS-1226 › Materiais & Compras: "Materiais a conferir · Aprovar conferência" → "Materiais conferidos por Marina Duarte em 08/12/2026 às 00:14". Aprova sem diálogo de confirmação (um toque). | `materiais_conferidos_em` gravado; estoque sem mudança (a demo não tem estoque no veículo). |
| Configurações | Passa. 35 rotas: carga no desktop e no celular e cliques no desktop, sem erro. Único controle sem efeito: "Ativos (0)". Portal do cliente salva ("Portal do cliente salvo."). "Termos de referência" saiu do menu de Configurações. | — |

## Fluxos de ponta a ponta

| Fluxo | Resultado | Conferido no banco |
|---|---|---|
| (b) Orçamento → aprovação por link → OS → agenda → execução no app → conclusão → aceite | Passa, com QA-01, QA-11 e QA-15 a QA-18 no caminho. | **ORC-2418** (R$ 952,40, PIX) ficou ENVIADO ao copiar o link e APROVADO pelo link público no celular (nome, CPF, assinatura). A segunda aprovação foi bloqueada. **OS-1271** foi gerada e agendada para a Equipe Preventiva. **OS-1226:** atividade e OS CONCLUIDA; 12 fotos (3 antes, 3 depois, 6 de itens); material "Produto para limpeza química" 2,000; aceite CONFIRMADO por "João Síndico" com assinatura. Prints qa-fluxo-b-*.jpg. |
| (b) fim: relatório → faturamento → recebimento | Passa na rodada 3. O cliente confirmou o recebimento pelo link (ver "Telas que mudaram hoje"), a OS foi faturada e a conta, recebida. | **OS-1271:** "Faturar" → "Gera a fatura de R$ 952,40, já liberada para a nota fiscal" → Fatura 1 e **CR-950** PREVISTO R$ 952,40. "Informar recebimento" pelo menu ⋮ → CR-950 RECEBIDO, R$ 952,40 recebidos em 08/12/2026. A NFS-e não sai porque o ambiente não tem a empresa ativa no PlugNotas (não é defeito). |
| (f) Usuários, perfis, isolamento | Passa (ver abaixo). Teve QA-03 e QA-06. | — |
| (g) Sem internet: chegar, foto, concluir, fechar o app, reabrir sem sinal, sincronizar | Passa: nada perdido, nada duplicado. | **Sem sinal:** a fila ficou com 4 gravações ("1 gravação…" e depois "4"), e o app reaberto sem sinal mostrou "Atividade concluída no aparelho (a enviar)". **Ao voltar o sinal:** 4 POST /api/tecnico/sync com 200; a recarga não reenviou nada. **sync_operacoes:** 4 linhas (avisoCliente, iniciar, fotoOs, concluir). **os_anexos:** 1 foto, 1 client_id. **Atividade e OS-1271:** CONCLUIDA. Prints qa-fluxo-g-*.jpg. |
| (h) Empresa nova do zero | Criada pela tela, administrador entra, usuários criados. A primeira OS concluída fica para a rodada 3. | Teve QA-03, QA-05, QA-12 e QA-13. |
| (h) fim: Gelo Sul até a primeira OS concluída | Passa, com QA-39, QA-43, QA-44 e QA-48. | **Técnico:** Tiago Rocha criado pela tela, perfil Técnico, competência Manutenção Preventiva; convite por "Copiar link do convite" → /definir-senha → app, primeiro acesso em 6 passos. **OS-1** (a numeração começa em 1 na empresa nova) para o Mercado Litoral, equipamento GS-001: Cheguei, foto antes, Iniciar, foto depois, situação Normal, "Não usei material", Concluir → **CONCLUIDA**. Print r3-gelo-sul-os1-concluida.jpg. |
| (a) Cliente novo → local → equipamento → QR (Gelo Sul) | Passa. | **Cliente** Mercado Litoral (CNPJ 11.444.777/0001-61): o endereço principal virou o local "Principal". **Equipamento** Split 12.000 BTU/h, TAG GS-001, ambiente Açougue. **QR:** QR-1 e QR-2 gerados, QR-1 vinculado pela lista. A página pública do QR, aberta por anônimo, por Marina (Polar) e por Bruno (Gelo Sul), só mostra "Histórico completo no sistema (equipe)" ao Bruno. Print r3-qr-outra-empresa.jpg. |
| (c) Contrato → PMOC → OS recorrente → medição → fatura | Passa até a aprovação da medição, com **QA-32 (Crítico)**, QA-33 a QA-35, QA-37, QA-40, QA-45 e QA-47. | **CT-45** (Colégio Novo Horizonte, R$ 1.500/mês) gera as previsões mensais. **PMOC** criado pelo botão do contrato (cliente, contrato e local já vêm escolhidos); publicar exige RT, registro e ART (ART cadastrada ali mesmo). **12 OS** (OS-1275 a OS-1286), uma por mês, 2 equipamentos cada, ligadas ao CT-45; sábado/domingo vão para segunda (15/05/2027 → 17/05, 15/08/2027 → 16/08). **Gerar medições de dezembro:** 6 medições; MED-2 enviada por e-mail e aprovada pelo link no celular (nome, CPF, assinatura) → PC_RECEBIDO; a conta foi para R$ 3.600. Print r3-pmoc-publicado.jpg. |
| (d) Chamado pelo QR → OS | Passa, com QA-24, QA-25, QA-30 e QA-31. | O protocolo **CHM-1** virou a **OS-1272** (AGUARDANDO_ATENDIMENTO), com 1 ocorrência (o equipamento é do PMOC). Aparece em "Solicitações pendentes" no Dashboard e na lista de chamados do portal do cliente. Prints qa-25-qr-protocolo.jpg e qa-fluxo-d-portal-lista.jpg. |
| (d) Portal do cliente → chamado → OS | Passa, com QA-24 e QA-26 a QA-28 no caminho do acesso. | **Contato:** criado pela tela e com o portal liberado; senha provisória e troca obrigatória no 1º acesso. **Chamado:** o vazio é recusado ("Descreva o problema com mais detalhes"); **CHM-2** virou a **OS-1273**, com `contato_origem_id` do contato e a linha do tempo no portal (aberto → aceito → agendado → …). Print qa-fluxo-d-portal-chamado.jpg. |
| (e) Nota de compra → produtos → estoque → conta a pagar | Passa até a entrada no estoque. | **Validação:** a NF emitida para outro CNPJ é recusada com mensagem clara. **NF 4800:** importada, os 2 produtos foram criados pela nota, e o status foi para LANCADA. **Estoque:** 2 ENTRADA (1 UN R404A, 6 PC válvula). **Conta a pagar:** CP-637 de R$ 1.453,00 (igual ao total da NF). Separação, uso e devolução ficam para a rodada 3: /estoque/separacao e /estoque/devolucao estão vazias na demonstração. Print qa-fluxo-e-nota-importada.jpg. |
| (e) fim: separação → uso na OS → devolução | Passa, com QA-38 e QA-46. | A válvula (saldo 6) entra como material de um serviço na OS-1275, ×4. **Separação:** RESERVA −4, saldo 2, material SEPARADO. **Consumo** de 2 na aba Materiais: "1 sobra a devolver". **Devolução:** DEVOLUCAO +2, "Material prestado contas". Saldo final 4 = 6 − 2 usados; movimentos ENTRADA 6, RESERVA −4, RESERVA +2, SAIDA −2, DEVOLUCAO +2. Print r3-devolucao.jpg. |

## Isolamento e permissões (sem achado Crítico)

**Duas empresas no mesmo banco** (Polar = A, Gelo Sul = B). Logado como administrador da B:
- **Leitura:** GET em todas as rotas de API com `[id]` usando IDs da A, num total de 102 rotas.
  - 96 responderam 403/404.
  - As 6 que deram 200 filtram por empresaId na consulta (código conferido); nenhuma devolveu dado da A.
- **Mutação:** POST/PUT/PATCH/DELETE com corpo vazio nas mesmas rotas, num total de 182.
  - Nenhum 2xx: 116 deram 404 e 66 deram 400.
  - Os 400 validam o corpo antes de olhar o dono, por isso foram repetidos com corpo válido nas rotas que gravam: OS, atividade, orçamento, cliente, local, equipamento, contrato, fatura, conta a receber, usuário e perfil. Todos deram 404, e o banco da A não mudou.
- **Revisão de código** das rotas sem `exigirPermissao` / `escopoBarra` / `contextoExecucao` / `rotasItem` / `validarRefEmpresa`: nenhuma rota sem empresaId.

**Perfis** (Administrador, Gestor, Financeiro, Vendas, Técnico). Cada perfil abriu por URL direta as 150 rotas do escritório:
- O técnico é mandado para /tecnico em todas.
- Os outros perfis veem "Sem permissão" ou voltam para a lista. O único caso calado é /clientes/novo (QA-20).
- A ART segue "clientes.criar", o que é coerente.
- **API com o perfil errado:** 403 nas rotas de outro módulo, por exemplo Vendas em contas a pagar/receber, perfis e fiscal; Financeiro criando OS ou cliente; Gestor criando perfil; qualquer um fora do dono em /api/admin/empresas.
  - As listas de apoio respondem 200 a quem cria OS ou orçamento, mas só com id e nome, de propósito (GET /api/usuarios e /api/clientes).

**Público:**
- O link de orçamento não aprova duas vezes.

## Excesso na tela (parte 3)

A regra do produto: o desenho explica, não o parágrafo; sem emoji; sem tom de assistente. Lista para os donos decidirem; nada aqui é defeito de funcionamento.

**App do técnico (dono App):**
- OS agendada: "Toque em 'Cheguei' para começar o atendimento." O botão grande já é a instrução.
- Aceite do cliente: "Assine com o dedo, dentro do quadro." e "Ficam registrados o nome, a assinatura…" vêm em duas frases soltas. A segunda cabe no (i).
- Cheguei sem sinal: "Sem sinal, o aviso só sai se ele voltar logo." O técnico não precisa saber do aviso (ver QA-07).

**Escritório (dono Operacional):**
- Gerar OS: "A [ícone] marca o responsável; todos podem executar e concluir a atividade." e "Puxado automaticamente ao escolher quem executa." Os dois cabem no (i).
- Comentários da OS: "Nenhuma mensagem ainda. A conversa é interna: o cliente não vê." aparece duas vezes na mesma tela.
- Orçamento: "Dentro de cada serviço, os materiais dele, sem valor."
- Detalhe da OS: "Status automático (Concluída) — ajustar à mão" fica logo abaixo dos cards, sempre visível.

**Páginas mais carregadas de texto, pelos parágrafos de mais de 90 caracteres na varredura de carga:**
- /financeiro/custo-pessoal e /financeiro/fiscal (Financeiro);
- /ordens/cumprimento (Operacional);
- /desempenho/configuracao (Configurações; o Modo TV tem hint solto, já em configuracoes.md:833);
- /equipamentos/novo e /veiculos/novo (Operacional).

**Rodada 3:**
- **Contrato novo (Financeiro):** cada rádio de "Serviços avulsos" e "Materiais usados nas OS" vem com uma frase embaixo ("Cada OS gera a própria medição de adicional (padrão).", "O material conferido entra na fatura mensal do contrato, em linhas próprias, somado à mensalidade."…), mais "Sem serviço padrão, a nota da mensalidade fica pendente até alguém escolher o serviço." A escolha cabe num (i) por grupo.
- **PMOC (Operacional):** "Opcional. Vazio: as OS nascem sem técnico, como antes. Cada item do cronograma pode trocar." e "Uma OS por execução e por local. No mesmo mês, vale o item de maior intervalo." O "como antes" fala de uma versão que o usuário novo nunca viu.
- **Novo equipamento (Operacional):** quatro frases antes do primeiro campo ("Cinco campos obrigatórios; os demais podem ser preenchidos depois.", "Fotografe a etiqueta e o equipamento: a IA lê marca, modelo…", "Até 5 imagens… As fotos são otimizadas automaticamente.") e "Faltam 5 campo(s) obrigatório(s)." no rodapé. O contador "Obrigatórios 0/5" já diz o mesmo.
- **Veículo › editar (Operacional):** o parágrafo longo sobre privacidade do CRLV e envio das fotos para leitura automática fica aberto no meio do formulário.
- **Detalhe da OS (Operacional):** "2 equipamentos numa atividade só. Não cabe num dia? Divida em visitas diárias, sem criar outra OS." fica sempre visível; "A conversa é interna: o cliente não vê." aparece duas vezes (Conversa e Conversa entre as equipes), como na rodada 1.
- **Separação (Operacional):** "1 material falta separar. Confirmar reserva o material no estoque." repete o que o botão "Confirmar separação" e a coluna Situação já dizem.

## Varredura automática: o que mais saiu

- **Mobile 390:** nenhuma das 150 rotas tem rolagem horizontal. O único HTTP de erro é o 403 do Atendimento (QA-08).
- **Desktop, cliques:** 111 rotas até aqui; o restante na rodada 2.
  - "Sem confirmação": "Trocar link" do Modo TV (QA-10). Os outros foram salvar/enviar foto, que é o esperado.
  - Controles que não mudaram nada na tela ("Novo contato" em /clientes/novo, "Manual / digitar" no pedido de compra, "Responsável técnico e documentos" no contrato novo): ainda vou conferir à mão na rodada 2 antes de virarem defeito.

## Multiempresa

1. **Vale para qualquer empresa?** Sim. Todos os testes foram repetidos numa segunda empresa criada do zero pela tela. Na rodada 3 a Gelo Sul fez o fluxo (a) e chegou à primeira OS concluída só pelas telas. Na rodada 4 o reteste do QA-41 (conclusão sem sinal) foi feito na Gelo Sul, e QA-49, QA-50 e QA-58 não dependem de dado da demo: qualquer contrato com conta na competência e qualquer lista de QR maior que uma tela.
2. **Algo fixo da Termofrio?** QA-06 (Leads do site só servem à TERMOFRIO_EMPRESA_ID). O "by Termofrio" aparece no menu de outra empresa e na tela de criar senha do técnico da Gelo Sul (reconfirmado). Rodada 4: nada novo. A homologação da NFS-e e o webhook do WhatsApp usam os dados da empresa logada.
3. **Isolamento por empresaId?** Testado por URL, API de leitura e API de gravação, com IDs da outra empresa. Nenhum vazamento.
   - Rodada 3: a página pública do QR da Gelo Sul, aberta logada na Polar, não mostra o link de histórico da equipe; a numeração de OS começa em OS-1 na empresa nova.
   - Rodada 4: o zip de "Exportar dados" da Polar não tem nenhum registro da Gelo Sul (busca por nomes e e-mails dela nos 19 CSVs), e o webhook do WhatsApp achou o cliente só na empresa dona do número configurado.
4. **Empresa nova sem configurar?** QA-03, QA-05, QA-07, QA-08, QA-12 e QA-13 só aparecem nela (sem e-mail, sem WhatsApp, implantação aberta). Rodada 3: QA-39 (perfil Financeiro escolhido sozinho) aparece em qualquer empresa sem perfil Supervisor; QA-37 é só da demonstração. Rodada 4: QA-53 aparece em toda empresa com o Atendimento desligado, que é o padrão de empresa nova; QA-56 aparece no dia em que alguém liga o checklist diário.
5. **Dados existentes?** Este PR é só documento e prints. Não muda código nem banco. O QA-49 e o QA-50 já podem ter deixado medições "pagas" sem conta em quem usa medição adicional com contrato. A consulta abaixo acha esses casos, para a dona do Financeiro avaliar, e não foi rodada em produção:
   ```sql
   select m.numero, m.status, m.tipo, m.mes, m.ano from medicoes m
   where m.status not in ('RASCUNHO','AGUARDANDO_APROVACAO','CANCELADA') and not exists (select 1 from contas_receber c where c.medicao_id = m.id);
   ```
