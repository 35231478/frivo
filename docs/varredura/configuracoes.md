# Configurações: inventário e proposta de reorganização

Sessão Configurações+Permissões+Velocidade+Componentes, varredura de profissionalização. Base: master `c2110e7`.
Atualizado em 08/12 na master `3e4a38f`: situação das decisões (seção 5.1), anotações do Edione de 07/12 (seção 5.2)
e pedidos das outras sessões (seção 7).

Este documento é só proposta. Nada da estrutura muda em código antes da aprovação do Edione. O que já pode ser
corrigido sem aprovação (linguagem, texto para o (i), pontas soltas) está na seção 6 e vai em PR separado.

Prints: `docs/prints/varredura-configuracoes/` (antes: `antes-*`; rascunho do depois: `depois-rascunho-*`).

## 1. Como foi feito

- Leitura de todas as telas de `app/(dashboard)/configuracoes/**` e dos componentes e rotas que elas usam, do modelo
  `Configuracao` (cerca de 116 colunas, 11 em JSON), de `EmailConfig`, `TipoOs`, `IntegracaoInter`, `DesempenhoConfig`,
  `AdmissaoConfig`, das constantes de padrão (`*_PADRAO`) e de `lib/permissoes.ts`.
- Para cada chave, busca de quem a lê em `app`, `components`, `lib`, `hooks` e `worker`, fora da própria tela e da
  própria rota de gravar. "Ninguém lê" foi conferido de novo à mão em 9 chaves (todas confirmadas).
- O inventário completo, opção por opção, está no Anexo (seção 8), com rótulo, chave, tipo, padrão de fábrica,
  quem usa e observação.

**Valor atual na Termofrio: a conferir.** O acesso de leitura ao banco de produção (Neon) não foi liberado nesta sessão.
A consulta abaixo é só leitura, não traz segredos e lista cada chave com o valor atual. Rodando-a (ou liberando o
acesso de leitura), a coluna entra no Anexo e cada decisão da seção 5 ganha a linha "Na Termofrio".

```sql
-- Só leitura. Valores atuais de uma empresa (troque o nome no filtro). Segredos ficam de fora.
with e as (select id from empresas where nome ilike '%termofrio%' or "nomeFantasia" ilike '%termofrio%' limit 1)
select 'configuracoes' as tabela, j.key as chave, j.value as valor
  from configuracoes c join e on c.empresa_id = e.id, jsonb_each(to_jsonb(c) - 'id' - 'empresa_id') j
union all
select 'email_config', j.key, j.value
  from email_config c join e on c.empresa_id = e.id, jsonb_each(to_jsonb(c) - 'api_key' - 'id' - 'empresa_id') j
union all
select 'tipos_os: ' || t.nome, j.key, j.value
  from tipos_os t join e on t.empresa_id = e.id, jsonb_each(to_jsonb(t)) j
 where t.ativo and j.key in ('pedir_orcamento', 'orcamento_pela_situacao', 'fotos_antes_minimo', 'fotos_depois_minimo', 'modelo_relatorio')
order by 1, 2;
```

## 2. Números de hoje

| Item | Quantidade |
|---|---|
| Cartões no hub (3 abas) | 44, mais "Modelos de e-mail", que só abre pela tela de E-mail |
| Telas de configuração fora do hub | 5: App do colaborador (Equipes), Desempenho › Configuração, Checklists de veículo (Frota), Renovação da ART (modal em ARTs), categorias de Despesas de campo (Financeiro) |
| Chaves que ninguém lê | 31, das quais **23 aparecem na tela** e "salvam com sucesso" sem efeito (17 em Preferências, 6 em E-mail) |
| Chaves usadas pelo sistema mas sem tela | 7: raio de chegada, itens do primeiro acesso, locais da unidade externa, regras da situação do equipamento, regras por tipo de equipamento, fotos mínimas antes e depois do tipo de OS |
| Decisões configuradas em dois ou três lugares | 12 (seção 3) |
| Parágrafos explicativos soltos na tela, fora do (i) | cerca de 110 em 30 arquivos (Anexo, seção X) |
| "Termofrio" fixo no código | 17 linhas em 8 arquivos (Anexo, seção H) |

## 3. O que um estranho encontra hoje

Prints: `antes-hub-operacionais-1366.png`, `antes-hub-financeiras-1366.png`, `antes-hub-conta-1366.png` (e os mesmos em
390), `antes-preferencias-1366.png`, `antes-tipos-os-1366.png`, `antes-perfis-1366.png`, `antes-portal-1366.png`.

1. **Opções que não fazem nada.** Preferências tem 25 opções e 17 não têm efeito. Exemplos: os 6 "campos obrigatórios
   no cadastro de clientes", "Exigir CPF/CNPJ" (o formulário exige sempre), "Exigir foto para concluir OS", "Permitir
   técnico editar OS após concluída", as 4 notificações por e-mail e WhatsApp ao abrir ou concluir OS e os 3 de
   "Aparência e mapa". Em E-mail, 6 das 11 notificações não são enviadas por ninguém.
2. **A mesma decisão em lugares diferentes.**
   - Orçamento depois do atendimento: "Ao concluir, pedir orçamento" e "Orçamento pela situação do equipamento", no
     mesmo tipo de OS, em grupos diferentes; o prazo fica em Orçamentos; Ocorrências tem outro prazo para "A orçar".
   - Relatório ao cliente quando a OS conclui: "OS concluída" (E-mail) manda o relatório da OS e "Automático ao
     concluir a OS" (Envio do relatório) manda o de cada atividade. Com os dois ligados, o cliente recebe dois e-mails.
     Preferências tem um terceiro interruptor, sem efeito.
   - Fotos obrigatórias: "Exigir foto para concluir OS" (sem efeito), as fotos mínimas do tipo de OS (com efeito, sem
     tela) e "Relatório completo exige foto antes e depois" (Desempenho).
   - Dias de retorno: Comissões (30) e Desempenho (30), mesma lista de tipos de OS.
   - ISS: Preferências, Dados fiscais por município e cada Serviço.
   - Inscrição municipal em Dados da empresa e em Dados fiscais; CNAE (fiscal) em Dados da empresa.
   - Logo: a da empresa e outra só do portal; contato da empresa e outro do QR; boas-vindas do portal e do QR.
   - Formulário ligado a tipo de OS: em Formulários e em Tipos de equipamento › Formulários.
   - Tipo de OS editado em três telas: Tipos de OS, Impressão da OS (modelo e fotos por equipamento) e Formulários.
   - Localização no app: quatro chaves para uma decisão (pedido P-01 do app, `docs/varredura/app.md`).
   - Cadastrar e corrigir equipamento em campo: chave do app e permissão do perfil (g4-05).
   - Conferência de materiais: chave de Preferências e ação do perfil com o mesmo nome.
3. **Regras no cartão errado.** O interruptor das despesas pelo app fica no App do colaborador e a política em
   Financeiras; as opções do portal e a comissão por indicação ficam em Ocorrências; "Pedir avaliação do cliente" e a
   alíquota de ISS ficam em Preferências; o Horário comercial (que vale para WhatsApp, prazos e agenda) fica em Ordens
   de serviço.
4. **Telas importantes fora do hub.** Quem procura "configurar o app do técnico" não encontra nas Configurações.
5. **Linguagem e texto solto.** Quase toda tela explica a regra num parágrafo cinza em vez do (i). Rótulos diferentes
   para a mesma coisa ("Etapas com prazo", "Nome do prazo", "Adicionar prazo").
6. **Pontas soltas.** Portal do cliente salva sem toast, não mostra erro de rede e não fica só leitura para quem não
   pode editar. Nenhum cadastro tem exclusão (só inativar), mas quatro telas excluem de verdade; o vocabulário
   ("Inativar", "Desativar", "Tirar da tabela", "Excluir") muda de tela para tela.

## 4. Proposta: como fica

Princípios:

- **Uma decisão, um lugar.** Quando duas chaves decidem a mesma coisa, a tela mostra uma escolha só. O banco pode
  continuar com as duas colunas; a tela traduz (nenhum dado muda de valor).
- **Na ordem em que uma empresa nova configura**: empresa, pessoas, operação, comercial e financeiro, cliente.
- **Nada que não funciona aparece.** Opção sem efeito sai da tela, ou passa a funcionar (decisão caso a caso, seção 5).
- **Avançado escondido.** O que quase ninguém muda fica atrás de "Mostrar opções avançadas" dentro do próprio cartão.
- **Busca no topo** que acha o cartão pelo rótulo de qualquer opção dentro dele ("ISS", "marca d'água", "raio").
- **Telas de outros módulos entram como cartão**, visível só com o módulo ligado (o endereço antigo continua valendo).

Rascunho: `depois-rascunho-1366.png` e `depois-rascunho-390.png` (estrutura e rótulos; o visual final usa os
componentes do sistema).

### 4.1 Estrutura

Cinco grupos em vez de três abas. No computador, os grupos ficam numa coluna à esquerda; no celular, numa lista.

| Grupo | Cartões, na ordem | De onde vem |
|---|---|---|
| **1. Empresa** | Primeiros passos | Implantação (aparece no topo enquanto falta algo) |
| | Dados da empresa | Dados da empresa, sem CNAE e sem inscrição municipal (vão para Dados fiscais); com Renovação da ART dentro de "Responsável técnico" |
| | Módulos | Módulos, mais Ocorrências como módulo (hoje é "Ocorrências ligadas") |
| | Horário comercial | Sai de Ordens de serviço: vale para prazos, WhatsApp, alarmes e agenda |
| | Tela inicial | igual |
| | Avançado: Numeração de documentos, Padronização de digitação, Exportar dados | Conta › Empresa e Manutenção de dados |
| **2. Pessoas e acesso** | Usuários, Perfis de acesso, Cargos | igual |
| | App do colaborador | Sai de Equipes. Localização numa escolha só (P-01), raio de chegada dentro dela; "Lançar despesas pelo app" vai para Despesas de campo |
| | Admissão digital, Modelos de documento | igual (com o módulo) |
| | Desempenho | Desempenho › Configuração (com o módulo); dias de retorno só aqui |
| **3. Operação** | Tipos de OS | Mais: modelo do relatório e fotos por equipamento (saem de Impressão), fotos mínimas antes e depois (hoje sem tela) e a escolha única de orçamento (seção 5, D1) |
| | Regras das OS | O que sobra de vivo em Preferências: andamento ao vivo, previstos pelo orçamento, prestação de contas de material |
| | Materiais e estoque | Conferir materiais, tolerância, estoque do veículo |
| | Formulários | Um lugar só para ligar formulário a tipo de OS (D9) |
| | Motivos de pausa, Etapas com prazo | igual, com rótulos acertados |
| | Ocorrências | Sem as opções do portal (vão para Portal) e sem comissão por indicação (vai para Comissões); avançado: regras da situação do equipamento (hoje sem tela) |
| | Relatório ao cliente | Impressão da OS e Envio do relatório num cartão, duas seções; o assunto do e-mail do relatório aparece aqui |
| | Checklist do veículo | Frota › Checklists (com o módulo) |
| | Catálogo: Tipos de equipamento, Serviços, Produtos, Categorias de produto, Kits de material, Tabelas de preços | igual; avançado em Tipos de equipamento: locais da unidade externa e regras por tipo (hoje sem tela) |
| **4. Comercial e financeiro** | Orçamentos e propostas | Mais a alíquota de ISS (sai de Preferências) |
| | Comissões | Mais a comissão por indicação (sai de Ocorrências); dias de retorno lidos do Desempenho |
| | Termos de referência | igual |
| | Categorias financeiras, Centros de custo | igual |
| | Despesas de campo e reembolso | Mais "Lançar despesas pelo app" e as categorias de cada despesa (hoje em Financeiro) |
| | Dados fiscais (NFS-e) | Mais CNAE e inscrição municipal |
| | Banco Inter | igual |
| **5. Clientes e comunicação** | Cadastro de clientes | Os campos obrigatórios (se passarem a funcionar, D3) e "Exigir pelo menos um endereço" |
| | Portal do cliente | Mais: avaliação do cliente, equipamentos em atenção e reclamação pelo portal; logo própria do portal vira avançado (padrão: a da empresa) |
| | QR Code | Contato e boas-vindas vêm da empresa; trocar vira avançado |
| | E-mail | Conexão e as notificações que funcionam; Modelos de e-mail como seção do mesmo cartão |
| | WhatsApp | igual (com o módulo) |

**Preferências deixa de existir**: das 25 opções, 8 vão para os cartões acima e 17 saem ou passam a funcionar (D3, D4).

### 4.2 O que vira avançado (escondido no próprio cartão)

Numeração de documentos; Padronização de digitação; Exportar dados; no App do colaborador: limite de fotos gerais,
um dispositivo por colaborador, medir o uso do app, dias até a conversa da OS ficar só leitura, itens do primeiro
acesso; tolerância dos materiais (%); máximo de lembretes por orçamento; logo e cor do portal; contato e boas-vindas
do QR; higienização padrão do relatório; fotos por equipamento no relatório; regras da situação do equipamento;
locais da unidade externa; regras por tipo de equipamento.

### 4.3 O que some da tela

| Opção | Onde está | Por quê |
|---|---|---|
| Permitir OS sem contrato vinculado | Preferências | ninguém lê |
| Exigir foto para concluir OS | Preferências | ninguém lê; quem decide são as fotos mínimas do tipo de OS (que ganham tela) |
| Exigir questionário preenchido para concluir OS | Preferências | ninguém lê; quem decide é "Obrigatório para concluir a visita" do formulário |
| Permitir técnico editar OS após concluída | Preferências | ninguém lê |
| Notificar cliente por e-mail ou WhatsApp ao abrir ou concluir OS (4) | Preferências | ninguém lê; o envio do relatório decide |
| Mostrar mapa, distância e técnico mais próximo (3) | Preferências | ninguém lê |
| Enviar relatório/medição ao gerar; Lembrete de vencimento e dias; Cobrança vencida; OS aberta; Contrato para assinatura (6) | E-mail | ninguém envia (D5: some, ou entra numa etapa futura com o envio de verdade) |

### 4.4 O que se junta

| Junta | Fica | Decisão |
|---|---|---|
| "Ao concluir, pedir orçamento" + "Orçamento pela situação do equipamento" | uma escolha no tipo de OS | D1 |
| "OS concluída" (E-mail) + "Envio do relatório" | uma escolha em Relatório ao cliente | D2 |
| Prazo do "Orçamento a fazer" + lembrete "A orçar" das Ocorrências | um prazo | D6 |
| Dias de retorno de Comissões + de Desempenho | um valor (Desempenho) | D7 |
| Localização: exigir + rastrear + raio + módulo mapa | uma escolha: Desligada / Registrar / Exigir | P-01 do app |
| "Permitir cadastrar equipamento em campo" + permissão "Equipamentos › Criar" | a permissão | D8 (g4-05) |
| Formulário ligado ao tipo de OS em dois lugares | um lugar | D9 |
| Inscrição municipal em dois lugares; CNAE | Dados fiscais | sem decisão: o dado é o mesmo |
| Alíquota de ISS de Preferências | Orçamentos e propostas | sem decisão: só muda de cartão |

## 5. Decisões para o Edione

Cada decisão diz o que muda, o padrão de fábrica sugerido e o efeito na Termofrio. "Na Termofrio" depende dos
valores atuais (seção 1); onde a tela só traduz duas colunas em uma escolha, o comportamento não muda.

**D1. Orçamento depois do atendimento (tipo de OS).**
- Hoje: "Ao concluir, pedir orçamento" (abre "Orçamento a fazer" sempre que a OS conclui) e "Orçamento pela situação do
  equipamento" (no Concluir do app, "Precisa de orçamento" já vem marcado quando algum equipamento ficou em Atenção ou
  Parado). As duas acabam na mesma pendência.
- Proposta: uma escolha "Orçamento depois do atendimento": **Sempre** / **Quando um equipamento ficar em Atenção ou
  Parado** / **Só quando o técnico pedir**. O prazo (hoje em Orçamentos) aparece no (i) com o link.
- Padrão de fábrica: "Quando um equipamento ficar em Atenção ou Parado" (é o de hoje).
- Na Termofrio: a escolha é calculada das duas colunas (Sempre = pedir ligado; Atenção ou Parado = pedir desligado e
  situação ligada; Só quando pedir = os dois desligados). Nenhum dado muda e nenhuma OS muda de comportamento.
- Correção junto: o comentário do schema diz que "vazio pede quando o tipo não exige equipamento", e o código não faz
  isso. O comentário passa a dizer o que o código faz.

**D2. Relatório ao cliente quando a OS conclui.**
- Hoje: "OS concluída" (E-mail) manda o relatório da OS inteira; "Automático ao concluir a OS" (Envio do relatório)
  manda o de cada atividade. Os dois podem estar ligados: dois e-mails.
- Proposta: em Relatório ao cliente, "Quando enviar": **Depois que o escritório confere** / **Automático ao concluir**,
  e "O que enviar": **O relatório da OS** / **O relatório de cada atividade**. "OS concluída" sai do E-mail.
- Padrão de fábrica: "Depois que o escritório confere" (é o de hoje).
- Na Termofrio: se hoje os dois estiverem ligados, escolher qual dos dois relatórios fica.

**D3. Campos obrigatórios do cadastro de clientes (7 opções sem efeito).**
- Proposta: passam a funcionar (e-mail, WhatsApp, telefone, CEP, responsável técnico, número da ART e CPF/CNPJ), num
  cartão "Cadastro de clientes". Uma empresa que atende residência pode não ter CPF de todo cliente; outra exige ART.
- Padrão de fábrica: só CPF/CNPJ obrigatório (é o que o formulário faz hoje).
- Na Termofrio: os valores salvos passam a valer. Se algum estiver ligado sem querer, o cadastro passa a exigir o
  campo; a consulta da seção 1 mostra quais estão ligados antes de publicar.

**D4. As outras 10 opções sem efeito de Preferências (seção 4.3).** Proposta: saem da tela. A coluna fica no banco
(nada é apagado). Na Termofrio: nada muda.

**D5. As 6 notificações de E-mail que ninguém envia.** Proposta: saem da tela agora. Se alguma for desejada (ex.:
lembrete de vencimento ao cliente), entra depois com o envio de verdade. Na Termofrio: nada muda.

**D6. Prazo para orçar.** Hoje há o prazo do "Orçamento a fazer" (2 dias úteis, Orçamentos) e o lembrete "A orçar" da
ocorrência (2 dias, Ocorrências). Proposta: um prazo só, em Orçamentos; Ocorrências passa a usá-lo. Padrão: 2 dias
úteis. Na Termofrio: se os dois valores forem iguais, nada muda; se forem diferentes, vale o de Orçamentos.

**D7. Dias de retorno.** Comissões e Desempenho têm o mesmo valor (30) e a mesma lista de tipos de OS. Proposta: um
valor só, em Desempenho; Comissões mostra o valor com o link. Na Termofrio: se forem diferentes, escolher um.

**D8. Cadastrar e corrigir equipamento em campo.** Pedido g4-05 do app: a permissão do perfil decide quem pode; a
chave do app só diz como (correção direta, com conferência ou só sugestão). Na Termofrio: o perfil Técnico já tem
criar e editar equipamento; nada muda para quem usa o padrão.

**D9. Formulário ligado ao tipo de OS.** Hoje, em Formulários ("Tipo de OS vinculado") e em Tipos de equipamento ›
Formulários (por tipo de OS, com "obrigatório"). Proposta: só em Tipos de equipamento › Formulários, que já sabe se é
obrigatório; Formulários mostra onde cada um é usado. Na Termofrio: os vínculos existentes continuam valendo.

**D10. Ocorrências como módulo.** Hoje é um interruptor dentro de Ocorrências. Proposta: entra em Módulos, com o
mesmo valor. Na Termofrio: nada muda.

**D11. Logo e contato próprios do portal e do QR.** Proposta: o portal e o QR usam a logo e o contato da empresa;
trocar vira avançado. Na Termofrio: se houver logo do portal diferente, continua (aparece em avançado).

**D12. Busca e grupos à esquerda.** Proposta da seção 4.1. Os endereços antigos (`/configuracoes/<cartão>`) continuam
abrindo o cartão certo.

### 5.1 Situação em 08/12 (master `3e4a38f`)

| Decisão | Situação |
|---|---|
| D4, D5 | Publicado (#495) |
| D12 e a estrutura da seção 4.1 | Publicado (#497). App do colaborador já está em Pessoas e acesso |
| D1, D2, D3, D6 a D11 | Esperam a decisão (seção 5) |
| D13 a D15 | Novos, das anotações de 07/12 (seção 5.2) |

### 5.2 Anotações do Edione de 07/12

Pedido geral: cada configuração onde se espera encontrar, na ordem em que uma empresa usa. Isso já é a estrutura da
seção 4.1, publicada no #497. Os pontos abaixo são o que as anotações acrescentam.

**D13. Usuários são só quem usa o sistema web. As equipes de campo são colaboradores.**

Como o banco está hoje:

- `Usuario` é o login. Tem o papel (`role`: SUPER_ADMIN, ADMIN, GERENTE, OPERADOR, TECNICO) e o perfil de acesso
  (`perfilAcessoId`).
- `Tecnico` é o colaborador (a ficha de Equipes). Também tem `perfilAcessoId`.
- O login do app é um `Usuario` com papel TECNICO, criado pelo "Usa o app de campo" da ficha do colaborador.
- Login e colaborador se ligam pelo e-mail. Não existe coluna de ligação (`lib/colaborador/login-vinculado.ts`,
  `lib/tecnico/escopo.ts:13`).
- A tela Usuários (`lib/cadastros/registro.ts:608`) lista todos os `Usuario` da empresa, inclusive os logins do app.
  Na demonstração, a lista tem 2 usuários, e 1 deles é o login do app do Rafael.

Proposta:

- **Usuários** lista só os logins do sistema web (papel diferente de TECNICO). "Novo usuário" continua criando login
  do sistema, com o perfil escolhido.
- **O acesso ao app fica na ficha do colaborador:** "Usa o app de campo", o perfil do app, o convite e "Nova senha".
  Já é assim hoje. A diferença é que esse login deixa de aparecer em Usuários.
- **Perfis de acesso** mostra, em cada perfil, quantos usuários e quantos colaboradores o usam. É o mesmo modelo para
  os dois.
- **Quem trabalha no escritório e no campo** tem um login do sistema (aparece em Usuários) e a ficha de colaborador.
  Hoje a ficha só avisa disso quando o e-mail muda (`avisoLoginDoPainel`). Proposta: em "Acesso ao app", a ficha
  mostra "Entra pelo login do sistema", com o link para Usuários.
- **Banco:** nenhuma coluna nova e nenhum dado muda. É só um filtro na lista e uma contagem a mais em Perfis.
- **Na Termofrio:** os técnicos saem da lista de Usuários e continuam com acesso ao app pela ficha.

Para decidir: um técnico que também precisa do sistema web (por exemplo, um encarregado) ganha um login de usuário
separado, criado em Usuários. Ou o perfil do app dele passa a abrir o sistema web também?

**D14. Nome e e-mail aparecem duas vezes.**

- Hoje o cabeçalho mostra nome e e-mail à direita (`components/layout/header.tsx:382-385`). O cartão do topo do menu
  lateral também mostra (`components/layout/sidebar.tsx:425-430`).
- Proposta para o cabeçalho: fica só o avatar.
- Proposta para o menu lateral: o cartão fica numa linha (avatar e nome). O e-mail e "empresa · perfil" passam para
  o menu que abre no avatar, junto com Meu perfil e Sair.
- No celular nada muda (o cabeçalho já esconde nome e e-mail).
- É um componente compartilhado: vai num PR de componentes, sem dado e sem SQL.

**D15. Empresas do Frivo.**

Só o dono do Frivo vê esta área (SUPER_ADMIN, `veAreaDeEmpresas`).

- **O link:** hoje ocupa uma linha fixa no rodapé do menu (`sidebar.tsx:588-605`). Proposta: passa para o menu do
  avatar, como "Empresas do Frivo", com a mesma regra de quem vê.
- **A tela `/admin/empresas`** (`components/admin/empresas-admin.tsx`). Hoje:
  - o diagnóstico do armazenamento aparece numa frase solta no topo;
  - cada linha tem três botões lado a lado (Editar, Nova senha do admin, Inativar);
  - a lista não mostra se a empresa está em uso.
- **Proposta para a tela:**
  - colunas Empresa, CNPJ, Usuários, Último acesso, Implantação (etapas feitas) e Situação;
  - clicar na linha abre a empresa numa gaveta, com Dados, Administrador (nova senha) e Histórico;
  - Inativar fica dentro da gaveta;
  - o diagnóstico do armazenamento vai para o (i) do título.
- Não muda dado nem SQL.

**Termos de referência (só anotado).** Saiu do menu de Configurações no #493. Continua funcionando nas propostas
antigas que ainda o usam, e nenhum dado foi apagado. Fica assim até o Edione decidir apagar ou manter.

**ISS por município (só anotado).**

- A função existe: a tabela da empresa fica em Dados fiscais › ISS por município (`components/fiscal/iss-municipios.tsx`,
  modelo `IssMunicipio`).
- A nota e as retenções usam a cidade do local de prestação. Cidade fora da tabela usa a regra do serviço.
- O que falta é cadastro: cada empresa inclui as cidades em que presta serviço. Não é código. Nada de cidade fixa no
  sistema.
- Se ajudar, dá para importar uma planilha de cidades pela Implantação (proposta futura, sem código agora).

## 6. Correções que não esperam aprovação (PR "Configurações: linguagem, (i) e pontas soltas")

- Portal do cliente: toast ao salvar, erro de rede com mensagem, só leitura para quem não pode editar.
- Etapas com prazo: um rótulo só ("Etapa com prazo", "Adicionar etapa").
- Parágrafos explicativos soltos nas telas de Configurações vão para o (i) (`components/ui/dica.tsx`), começando pelas
  com mais texto: Desempenho, Despesas de campo, Comissões, Impressão da OS, Módulos, Modelos de e-mail, WhatsApp,
  Exportar dados, App do colaborador, Envio do relatório (a explicação de cada opção do rádio vai para um (i) só).
- Vocabulário de inativar: "Inativar" e "Reativar" em todos os cadastros; "Excluir" só onde apaga de verdade.
- Comentário do schema de `pedirOrcamento` (D1).

## 7. Pedidos das outras sessões que tocam Configurações

Só os pedidos que mexem em Configurações. Os de componentes e velocidade estão em `docs/varredura/componentes.md`.
Situação conferida em 08/12.

| Pedido | Origem | Onde entra | Situação |
|---|---|---|---|
| P-01 a P-06: chaves do App do colaborador (localização, primeiro acesso, alerta de andamento, foto só pela câmera, esconder valores, medir uso) | app.md (R5) | cartão App do colaborador | Espera as decisões do doc do app |
| Cadastrar e corrigir equipamento em campo pela permissão do perfil | app g4-05 | App do colaborador e Perfis | Decisão D8 |
| Aviso ao cliente que depende de "Exibir contatos do cliente" | app g4-47 | App do colaborador: as duas opções juntas, ou a dependência no (i) | Entra com P-01 a P-06 |
| Paleta de cor do tipo de OS sem verde, vermelho e âmbar (sentido de Normal, Parado, Atenção no app) | app R6 | Tipos de OS | PR de componentes |
| Prazos de aviso configuráveis (aprovado em 07/12: contratos vencendo, frota, garantia) | operacional.md seção 6 (CT-03, GER-05, VE-18) | cartão "Prazos de aviso" no grupo Empresa (seção 7.1) | Espera as colunas da sessão Escritório |
| "Horário padrão ao agendar" | operacional.md seção 6 (4.1) | cartão Horário comercial | Espera a coluna da sessão Escritório |
| "Avisar despesas do veículo com X dias" | operacional.md seção 6 (4.1) | cartão "Prazos de aviso", linha Frota | Espera a coluna da sessão Escritório |
| Configuração do PMOC em Configurações, se aprovada | operacional.md seção 6 (PM-10) | grupo Operação, cartão PMOC (com o módulo) | Espera aprovação |
| Escolher os clientes na tela de Tabelas de preços | operacional.md seção 6 (4.2) | Tabelas de preços | PR #514 aberto; o campo do cadastro do cliente sai depois da confirmação do Edione |
| Tirar do menu "Conferir materiais", "Conferir cadastro" e "ARTs" quando cada um entrar na própria tela | operacional.md seção 6 (4.1) | menu lateral | Espera os PRs 2, 3 e 4 da sessão Escritório |
| Opções de e-mail que nada lê | financeiro-portais-relatorios.md seção 6 (PROP-E2) | E-mail transacional | Publicado (#495, D5) |
| Um e-mail só na conclusão ("OS concluída" e envio do relatório) | financeiro-portais-relatorios.md (PROP-E1) | Relatório ao cliente | Decisão D2 |
| Categorias financeiras, centros de custo e comissões | financeiro-portais-relatorios.md seção 6 | grupo Comercial e financeiro | Nada a mudar |
| "by Termofrio" fixo no login, no rodapé do menu, na abertura do app e no rodapé institucional | app R3, operacional P-03, financeiro POR-10 | componentes | Publicado (#505) |

### 7.1 Prazos de aviso: combinado com a sessão Escritório

Aprovado pelo Edione em 07/12. Os prazos de aviso viram configuração da empresa, com o padrão de hoje. A sessão Escritório cria as colunas e troca as leituras; esta sessão faz o campo na tela.

**Colunas em `Configuracao` (pedido à sessão Escritório)**

| Campo no Prisma | Coluna | Padrão | Faixa | O que avisa |
|---|---|---|---|---|
| `diasAvisoContrato` | `dias_aviso_contrato` | 60 | 1 a 365 | Contrato ativo vencendo |
| `diasAvisoVeiculo` | `dias_aviso_veiculo` | 30 | 1 a 365 | Documento e manutenção do veículo vencendo |
| `diasAvisoGarantia` | `dias_aviso_garantia` | 30 | 1 a 365 | Garantia do equipamento vencendo |

SQL aditivo sugerido (o arquivo em `prisma/sql/` é da sessão Escritório):

```sql
ALTER TABLE configuracoes ADD COLUMN IF NOT EXISTS dias_aviso_contrato INTEGER NOT NULL DEFAULT 60;
ALTER TABLE configuracoes ADD COLUMN IF NOT EXISTS dias_aviso_veiculo INTEGER NOT NULL DEFAULT 30;
ALTER TABLE configuracoes ADD COLUMN IF NOT EXISTS dias_aviso_garantia INTEGER NOT NULL DEFAULT 30;
```

**Onde o valor fixo é lido hoje (troca da sessão Escritório)**

- Contrato: `lib/dashboard/dados.ts:159` usa 60 dias. A lista de contratos usa 30 (`lib/listas/filtros.ts:203` e `app/(dashboard)/contratos/page.tsx:74`). Com a coluna, as três leem o mesmo valor.
- Veículo: `DIAS_AVISO_VEICULO` em `lib/veiculo-listagem.ts:12` (lido em :60).
- Garantia: `DIAS_AVISO_GARANTIA` em `lib/equipamento-garantia.ts:10`. Lido em:
  - `lib/equipamento-listagem.ts:79`;
  - `lib/dashboard/dados.ts:216`;
  - `app/(dashboard)/equipamentos/page.tsx:118`;
  - `lib/equipamento-garantia.ts:16`;
  - o texto "nos próximos N dias" em `components/dashboard/blocos.tsx:235`.

**A tela (esta sessão)**

- Cartão "Prazos de aviso" no grupo Empresa, depois de Horário comercial. Com a estrutura do #497, a antiga aba
  Conta › Preferências não existe mais. Os prazos valem para a empresa toda, por isso ficam em Empresa.
- Três campos numéricos: "Contratos vencendo", "Frota" e "Garantia de equipamento", cada um em dias.
- Salva em `PUT /api/configuracoes`, a mesma rota das outras opções da empresa, com a faixa de 1 a 365.
- A busca acha o cartão por "vencendo", "garantia", "frota" e "contrato".
- Cada campo tem uma (i) que diz onde o aviso aparece.
- O PR da tela entra depois que as colunas estiverem no master.

## 8. Anexo: inventário completo

Levantado na master `d2e1525` em 07/12/2026. Referências de linha valem para essa versão.

Siglas usadas nas referências:
- **S** = `prisma/schema.prisma`
- **CC** = `components/forms/configuracoes-client.tsx`
- **AC** = `components/equipes/app-colaborador-client.tsx`
- **REG** = `lib/cadastros/registro.ts`
- **NAV** = `lib/navegacao/configuracoes.ts`
- **CFG/** = `components/config/`

Regras de leitura das tabelas:
- "Padrão de fábrica" é o `@default` do schema ou a constante PADRAO do código.
- "Quem usa" lista leitores reais fora da própria tela e da própria API de gravar. **ninguém lê** quer dizer que só a tela de configuração, a API, o schema e docs/sql citam a chave (grep em app, components, lib, hooks e worker).
- (i) = texto dentro do componente `Dica` (`components/ui/dica.tsx:19`, "O ÚNICO tooltip do sistema"). Ele aparece direto ou pela prop `dica` de FormField, FormSection, ToggleSwitch, ToggleGroup e PageHeader.
- **solto** = texto explicativo impresso fora do (i). Vem da prop `description` (`components/ui/toggle-switch.tsx:31`), da prop `hint` (`components/ui/form-field.tsx:192`) ou de `<p className="text-xs text-ink-muted">`.

---

#### 0. Estrutura do hub (ordem exata)

O hub é a página `/configuracoes`, que renderiza `CFG/painel-configuracoes.tsx` com 3 abas. Cada cartão abre uma gaveta em `?aba=&secao=`, e o mapa id→tela fica em `CFG/telas/index.tsx`. As rotas antigas `app/(dashboard)/configuracoes/*/page.tsx` só fazem `redirect(hrefSecaoConfig(id))`. Há duas exceções: `checklists-veiculo` é uma página real, e `formularios-por-tipo` redireciona para tipos-equipamento.

| Aba (NAV linha) | Subgrupo | Cartões na ordem (dica do cartão em NAV) | Permissão própria |
|---|---|---|---|
| Configurações operacionais "Operacionais" (53) | Ordens de serviço (57) | Tipos de OS (59), Formulários (60), Motivos de pausa (61), Etapas com prazo (62), Impressão da OS (63), Envio do relatório (65), Ocorrências (67), Horário comercial (68) | — |
| | Comercial (72) | Orçamentos e propostas (74), Comissões (76), Termos de referência (79) | Comissões = desempenho.gerenciar |
| | Catálogo (83) | Tipos de equipamento (85), Serviços (86), Produtos (87), Categorias de produto (88), Kits de material (89), Tabelas de preços (90) | — |
| Configurações financeiras "Financeiras" (96) | Classificação (100) | Categorias financeiras (102), Centros de custo (103) | — |
| | Despesas de campo (107) | Despesas de campo e reembolso (109) | financeiro.fluxoCaixa |
| | Integrações (113) | Banco Inter (115) | — |
| | Fiscal (119) | Dados fiscais (NFS-e) (121) | financeiro.fiscal |
| Configurações da conta "Conta" (127) | Empresa (131) | Implantação (135), Dados da empresa (136), Preferências (137), Tela inicial (140), Numeração de documentos (141), Módulos (144), Exportar dados (146, soAdmin) | — |
| | Acesso e pessoas (150) | Usuários (154), Perfis de acesso (155), Cargos (156), Admissão digital (157), Modelos de documento (158) | admissao.gerenciar; documentos.gerenciar |
| | Integrações (162) | E-mail transacional (164), Portal do cliente (165), QR Code (166), WhatsApp (168) | atendimento.gerenciar |
| | Manutenção de dados (172) | Padronização de digitação (174) | — |
| (sem cartão) | — | Modelos de e-mail (186, `origem: "email"`) | — |

Telas de configuração que ficam **fora do hub**:
- Equipes › App do colaborador (`/equipes/app-colaborador`)
- Desempenho › Configuração
- Frota › Checklists de veículo (`/configuracoes/checklists-veiculo`)
- ARTs › Renovação (modal em `components/arts/arts-tela.tsx:124`)
- Financeiro › Despesas de campo › categorias (`components/financeiro/despesas-campo-view.tsx`)

Quem pode gravar: quase tudo exige `configuracoes.gerenciar`. O `PUT /api/configuracoes` (`app/api/configuracoes/route.ts`) tira os campos que têm rota própria e também tira os campos mortos (`semCampoMorto`; `delete dados.orcamentoMostrarValoresMateriais` na linha 259).

---

#### 1. Aba OPERACIONAIS › Ordens de serviço

##### 1.1 Tipos de OS (CadastroPadrao; REG:809-897; tela `components/cadastros/telas/tipos-os.tsx`; modelo TipoOs S:2500)
| Grupo atual | Rótulo na tela | Chave técnica | Tipo | Padrão de fábrica | Quem usa | Observação |
|---|---|---|---|---|---|---|
| Tipos de OS | Nome | TipoOs.nome | texto obrig. | — | listas de OS/agenda | |
| Tipos de OS | Descrição | TipoOs.descricao | textarea | vazio | — | |
| Tipos de OS | Cor | TipoOs.cor | cor | "#3b82f6" S:2505 | agenda/listas | (i) REG:819 |
| Tipos de OS | Exige equipamento para concluir | TipoOs.exigeEquipamento | bool | true S:2510 | conclusão da OS | (i) longa REG:822 |
| Tipos de OS | Prazo padrão (dias) | TipoOs.prazoExecucaoDias | inteiro | null S:2513 | preenche o "Prazo para finalizar" da OS | (i) REG:826 |
| Tipos de OS | Ao concluir, pedir orçamento | TipoOs.pedirOrcamento | bool (nullable) | null S:2531, tratado como false | lib/orcamentos/pendencia.ts:35-47 | **Comentário do schema (S:2528-2530) diz que null pede quando o tipo não exige equipamento; o código pede só com `=== true`.** Ver §D1 |
| Tipos de OS › App do técnico | Abas do equipamento no app | TipoOs.etapasEquipamento | select | "ANTES_DEPOIS" S:2519 | app (lib/os/perfil-tipo-os.ts) | (i) REG:838 |
| Tipos de OS › App do técnico | Aba Materiais no app | TipoOs.abaMateriais | bool | true S:2521 | app | |
| Tipos de OS › App do técnico | Usar o checklist geral | TipoOs.checklistGeral | bool | true S:2523 | app | |
| Tipos de OS › App do técnico | Materiais ao concluir | TipoOs.materiaisAoConcluir | select ("Padrão pela aba Materiais"/Obrigatório/Opcional/Não usa) | null S:2527 = segue abaMateriais | lib/tecnico/materiais-concluir | O "padrão" depende de outro campo |
| Tipos de OS › App do técnico | Acompanhado por, ao concluir | TipoOs.acompanhanteAoConcluir | select | "SUGERIDO" S:2535 | lib/tecnico/acompanhante | |
| Tipos de OS › App do técnico | Orçamento pela situação do equipamento | TipoOs.orcamentoPelaSituacao | bool | true S:2538 | lib/tecnico/precisa-orcamento.ts:36; lib/execucao/precisa-orcamento.ts:34-38 | Ver §D1 |
| (Impressão da OS) | Formato do relatório (Padrão/Vistoria/Higienização/Desinstalação) | TipoOs.modeloRelatorio | select | null S:2516 | relatório da atividade | **É campo do Tipo de OS, mas é editado em Impressão da OS** |
| (Impressão da OS) | Fotos por equipamento | TipoOs.relatorioFotosPorEquipamento | int | null S:2542 = todas | lib/relatorio-os/fotos | idem |
| (Impressão da OS) | Modelo de relatório | TipoOs.relatorioModeloId | select | null = padrão da empresa | lib/relatorio-os/modelo-server | O modelo do cliente vale antes |
| (sem tela) | — | TipoOs.fotosAntesMinimo / fotosDepoisMinimo | int | 1 / 1 S:2547-2548 | lib/tecnico/fotos-minimas | **Só pela API** (comentário em REG:887) |

Cadastro: criar e editar com toast (`avisarSalvo`, `components/cadastros/cadastro-padrao.tsx:199`), inativar/reativar por `InativarRegistro` (:213), sem exclusão definitiva. Lista com a coluna "Em uso".

##### 1.2 Formulários (`CFG/telas/formularios.tsx` + `CFG/formularios/construtor.tsx`)
| Grupo atual | Rótulo na tela | Chave técnica | Tipo | Padrão de fábrica | Quem usa | Observação |
|---|---|---|---|---|---|---|
| Formulários | Nome / Descrição | FormularioTemplate.nome/descricao | texto | — | app, relatório | |
| Formulários | Tipo de OS vinculado | FormularioTemplate.tipoOs | select | nenhum | telas de OS (REG:815 `incluir.formularios`) | **Segundo lugar que liga formulário a tipo de OS** (o outro é Tipos de equipamento › Formulários). Ver §D |
| Formulários | Perguntas (construtor) | perguntas JSON | builder | — | app | 3 parágrafos soltos no construtor |

Cadastro: criar, editar, duplicar e inativar, com toast.

##### 1.3 Motivos de pausa (REG:937)
Campos:
- Motivo
- Tipo
- "O técnico escreve o motivo"
- Ordem

CadastroPadrao: toast e inativar, sem excluir. É lido pelo app ao pausar.

##### 1.4 Etapas com prazo (REG:685 `modelos-prazo`)
Campos:
- "Nome do prazo"
- etapas, cada uma com Prazo / Responsável / Canal / Mensagem

**Rótulos inconsistentes:** o cartão diz "Etapas com prazo", o editor diz "Nome do prazo", o botão diz "Adicionar prazo" e a ajuda diz "Adicionar etapas". CadastroPadrao: toast e inativar.

##### 1.5 Impressão da OS (`CFG/impressao-os-client.tsx`; rota `/api/configuracoes/impressao-os`; leitor `lib/relatorio-os/config-server.ts:6`)
| Grupo atual | Rótulo na tela | Chave técnica | Tipo | Padrão de fábrica | Quem usa | Observação |
|---|---|---|---|---|---|---|
| Seções do relatório | Resultado do atendimento | relatorioOsConfig.resultado {ativo, cliente} | switch + "Cliente vê/Só interno" | ativo, cliente vê — lib/relatorio-os/config.ts:63 | config-server.ts:6 → relatório | A dica de cada seção é impressa **solta** (impressao-os-client.tsx:184) |
| idem | Previstos e vinculados | .previstoVinculado | idem | ativo, só interno :66 | idem | |
| idem | Cliente e local | .clienteLocal | idem | ativo, cliente :67 | idem | |
| idem | Equipe, técnicos e veículo | .equipe | idem | ativo, cliente :68 | idem | |
| idem | Equipamentos atendidos | .equipamentos | idem | ativo, cliente :69 | idem | |
| idem | Fotos da execução | .fotos | idem | ativo, cliente :70 | idem | |
| idem | Serviços adicionais | .adicionais | idem | ativo, cliente :71 | idem | |
| idem | Formulário geral da atividade | .checklistGeral | idem | ativo, cliente :72 | idem | Mesmo id "checklistGeral" do campo TipoOs.checklistGeral, com significado diferente |
| idem | Equipamentos não atendidos | .naoAtendidos | idem | ativo, só interno :73 | idem | |
| idem | Horários e duração | .tempos | idem | ativo, só interno :74 | idem | |
| idem | Observações | .observacoes | idem | ativo, cliente :75 | idem | |
| idem | Assinaturas | .assinaturas | idem | ativo, cliente :76 | idem | |
| idem | Executado por | .executadoPor | idem | ativo, cliente :77 | idem | |
| Relatório da atividade | Situação por equipamento | .situacaoEquipamento | idem | ativo, cliente :79 | idem | Seções de atividade: lib/relatorio-os/config.ts:44-51 |
| idem | Quem acompanhou no local | .acompanhante | idem | :80 | idem | |
| idem | Conclusão e próximo passo | .conclusao | idem | :81 | idem | |
| idem | Produto aplicado | .higienizacaoProduto | idem | :82 | idem | |
| idem | Método | .higienizacaoMetodo | idem | :83 | idem | Só no modelo HIGIENIZACAO |
| Relatório da atividade por tipo de OS | modelo (Padrão/Vistoria/Higienização) | TipoOs.modeloRelatorio | select por tipo | null | relatório da atividade | **Edita TipoOs fora da tela de Tipos de OS** |
| idem | Fotos por equipamento | TipoOs.relatorioFotosPorEquipamento | int por tipo | null | lib/relatorio-os/fotos | idem |
| Higienização padrão | Produto / Fabricante / Registro / Método (linhas 90-94) | relatorioHigienizacao {produto, fabricante, registro, metodo} | JSON | null S:900 | lib/relatorio-server.ts:251; app/api/ordens/[id]/atividades/[atividadeId]/relatorio-conteudo/route.ts:58 | Texto solto "Plano B: vale quando…" (:87) |
| Especialidades | Mostrar especialidades do técnico (:215) | mostrarEspecialidadesTecnico | bool | true S:897 | lib/relatorio-os/dados.ts:669 | Também vale para OS e portal, não só para o relatório |

Feedback: toast "Configuração salva. Vale para os próximos relatórios abertos ou impressos." (:138).

##### 1.6 Envio do relatório (`CFG/envio-relatorio-client.tsx`)
| Grupo atual | Rótulo na tela | Chave técnica | Tipo | Padrão de fábrica | Quem usa | Observação |
|---|---|---|---|---|---|---|
| Envio do relatório | Quando enviar (:57): "Depois que o escritório confere" / "Automático ao concluir a OS" | relatorioEnvioModo | radio | "CONFERIR" S:867; lib/relatorio-envio/regras.ts:20 | lib/relatorio-envio/server.ts:49, :345 | DICA_MODO impressa **solta** sob cada opção. AUTOMATICO depende de EmailConfig.ativo. Ver §D2 |
| Envio do relatório | Mensagem do envio (:75) + "Restaurar mensagem padrão" | relatorioEnvioMensagem | textarea com {{campos}} | null = MENSAGEM_PADRAO lib/relatorio-envio/regras.ts:96 | relatorio-envio/server.ts | Soltos: "Campos automáticos (toque para inserir):", "Linha com campo vazio não sai…" (:85), "O assunto do e-mail fica em Modelos de e-mail." (:90) |

Feedback: toast "Envio do relatório salvo." (:46).

##### 1.7 Ocorrências (`CFG/ocorrencias-client.tsx`; defaults `lib/ocorrencias/regras.ts:184-191` e `REGRA_PADRAO` :241)
| Grupo atual | Rótulo na tela | Chave técnica | Tipo | Padrão de fábrica | Quem usa | Observação |
|---|---|---|---|---|---|---|
| Ocorrências | Ocorrências ligadas (:80) | ocorrenciasLigadas (+ ocorrenciasLigadasEm) | bool | true S:955 | lib/ocorrencias/quem-trata-server.ts:28-40; lib/navegacao/rotas-por-configuracao.ts:18; app/(dashboard)/ocorrencias/page.tsx:22 | Funciona como módulo, mas não está em Módulos. O acesso é por Perfis › Ocorrências |
| Quem trata (tabela por tipo: Parado, Atenção, Reclamação, Impedimento) | Papel / Pessoa (:102-104); Escalona para (Papel/Pessoa :132-133) + dias; Etapa de orçamento; Avisos: Sino, Push, Resumo diário | OcorrenciaRegra (S:7052) | tabela | REGRA_PADRAO regras.ts:241-246 | quem-trata-server.ts | Solto: "Resumo diário: um e-mail de manhã…" (:154). Sobrepõe-se às permissões tratarParado/… (§D5) |
| Lembretes | A orçar / Orçamento enviado sem resposta / Aprovado sem corretiva agendada / Recusado (voltar a oferecer) | ocorrenciasLembreteOrcarDias / EnviadoDias / AprovadoDias / RecusadoDias | int | 2 / 7 / 3 / 30 S:962-965 | quem-trata-server / lembretes | **Duplica** orcamentoPendenciaDias (2) e os lembretes de orçamento do E-mail (§D1, §D2) |
| Reincidência | Dias da reincidência (:181) | ocorrenciasReincidenciaDias | int | 90 S:959 | lib/ocorrencias | Conceito vizinho do "retorno" de Comissões/Desempenho (30 d) |
| Comissão | Comissão por indicação do técnico (:187) | ocorrenciasComissaoIndicacao | bool | false S:967 | lib/ocorrencias/servidor.ts | Regra de comissão que fica fora do cartão Comissões |
| Portal do cliente | Equipamentos que precisam de atenção (:195) | ocorrenciasPortalAtencao | bool | true S:969 | portal | Regra de portal que fica fora do cartão Portal |
| Portal do cliente | Registrar reclamação pelo portal (:197) | ocorrenciasPortalReclamacao | bool | true S:971 | portal | idem |

Feedback: toast "Ocorrências salvas." (:62) e o botão "Restaurar o padrão de fábrica".

##### 1.8 Horário comercial (`CFG/horario-comercial-client.tsx`)
| Grupo atual | Rótulo na tela | Chave técnica | Tipo | Padrão de fábrica | Quem usa | Observação |
|---|---|---|---|---|---|---|
| Horário comercial | (dia da semana) switch + "das" / "às" | horarioComercial {dias:[{dia,inicio,fim}]} | JSON | null = JORNADA_PADRAO seg–sex 8–18 (lib/atendimento/prazo.ts:94) | lib/atendimento/prazo-server.ts:71; lib/orcamentos/pendencia-server.ts:60; lib/execucao/andamento-server.ts:18 (também whatsapp/alarmes-server.ts:39, resposta-automatica-server.ts:25, calendario/sugestao-server.ts:33) | Solto: "Os prazos já gravados nas OS não mudam." (:87). Toast (:45) + "Restaurar padrão" |

---

#### 2. Aba OPERACIONAIS › Comercial

##### 2.1 Orçamentos e propostas (`CFG/orcamento-padroes-client.tsx`; leitor `lib/orcamentos/padroes-server.ts:16-37`)
| Grupo atual | Rótulo na tela | Chave técnica | Tipo | Padrão de fábrica | Quem usa | Observação |
|---|---|---|---|---|---|---|
| Validade e garantias | Validade padrão (dias) (:94) | orcamentoValidadeDias | int | 10 S:911 | padroes-server.ts | |
| idem | Garantia dos serviços (:97) | orcamentoGarantiaServico | texto | "90 dias" S:917 | padroes-server.ts:32 | O fallback repete o texto fixo no código (:32) |
| idem | Garantia das peças (:100) | orcamentoGarantiaPecas | texto | "Conforme garantia do fabricante" S:918 | padroes-server.ts:33 | idem |
| Não incluso (:108) | (textarea) | orcamentoNaoIncluso | texto longo | null S:919 | padroes-server | |
| Materiais | Como os materiais entram na cobrança (:114) | orcamentoCobrancaMateriais | enum INCLUSO/A_PARTE | INCLUSO S:928 | lib/os/materiais-server.ts:72; contratos/novo/page.tsx:24; ordens/[id]/page.tsx:184 | |
| Materiais | Mostrar a lista de materiais ao cliente (:121) | orcamentoMostrarMateriais | bool | true S:923 | padroes-server | Só aparece com INCLUSO. Solto: "Dentro de cada serviço, sem valor." (:122) |
| (morto) | — | orcamentoMostrarValoresMateriais | bool | false S:925 | **ninguém lê** | Removido no PUT (route.ts:259) |
| Pedido do cliente | Avisar no sino depois de (dias) (:133) | pedidoClienteDiasAlerta | int | 7 S:913 | lib/pedido-cliente/server.ts:405 | |
| Pedido do cliente | Lembrar o contato de compras por e-mail (:139) | pedidoLembretesAtivo | bool | true S:915 | lib/pedido-cliente/lembretes-server.ts:123-135 | Solto (:140). Existe também o Cliente.pedidoLembretesAtivo, por cliente (cliente-form.tsx:186) |
| Pedido do cliente | Enviar nos dias (:147) | pedidoLembretesDias | int[] | [3,7,15] S:916 | lembretes-server.ts | Depende do switch acima |
| Orçamento a fazer | Prazo (dias úteis) (:158) | orcamentoPendenciaDias | int | 2 S:909 | lib/orcamentos/pendencia-server.ts:45 (+ horário comercial :60) | A (i) da seção aponta para "Configurações › Tipos de OS". Ver §D1 |
| Normas atendidas (:164) | (checkboxes) | orcamentoNormas | string[] | [] S:921 | padroes-server | |

Feedback: toast "Padrões salvos. Valem para os próximos orçamentos." (:83). Um erro de rede gera mensagem inline (:85).

##### 2.2 Comissões (`CFG/comissoes-client.tsx`; API `/api/comissoes`; permissão desempenho.gerenciar)
| Grupo atual | Rótulo na tela | Chave técnica | Tipo | Padrão de fábrica | Quem usa | Observação |
|---|---|---|---|---|---|---|
| Regras | Quem recebe / Sobre / Categoria de serviço / Serviço / Calculado como / Para quem / Pessoa / Cargo / Tipo de contrato / Durante os primeiros (meses) / Dividir entre os técnicos (:475-556) | RegraComissao | cadastro | — | lib/comissoes/servidor.ts | Criar, editar e desativar com toast (:146, :155) |
| Pagamento das comissões › Vendedor | Liberar a comissão (:316) | comissaoQuando | select RECEBIMENTO/APROVACAO/CONCLUSAO_OS | "RECEBIMENTO" S:879 | lib/comissoes/servidor.ts:119, :864-887 | |
| idem | Base líquida de impostos (:322) | comissaoLiquidaImpostos | bool | false S:881 | servidor.ts | |
| Vencimento | Vence no mês seguinte (:331) + Dia | comissaoVencimentoTipo / comissaoVencimentoDia | select + int | "DIA_UTIL" / 5 S:888-889 | lib/desempenho/fechamento-server.ts:232 | **Duplica o conceito** do "Dia do salário" do Reembolso (DIA_UTIL 5) |
| Técnico | Liberar a comissão do técnico (:352) | comissaoExecutorQuando | select | "CONCLUSAO_OS" S:883 | lib/comissoes/executor-server.ts:88-91 | |
| Técnico | Retorno no mesmo equipamento (dias) (:357) | comissaoRetornoDias | int | 30 S:885 | executor-server.ts | **Duplica** DesempenhoConfig.retornoDias (30, S:7206) |
| Técnico | Tipos de OS de retorno | DesempenhoTipoRetorno (lista compartilhada) | multi | — | desempenho + comissões | (i) "A mesma lista do Desempenho: mudar aqui muda lá." |
| Contratos | Renovação também gera (:393) | comissaoRenovacaoGera | bool | false S:891 | lib/comissoes/contrato-server.ts:298 | |
| Teto mensal | Para / Pessoa / Cargo / Por mês (R$) (:433-452) | TetoComissao | cadastro | — | servidor.ts | Criar, editar e **EXCLUIR** com toast (:197) |

Feedback: toast "Pagamento das comissões salvo." (:116). São 7 parágrafos soltos (linhas 250, 341, 350, 380, 410 e outras).

##### 2.3 Termos de referência (REG:667)
Campos:
- Nome
- Descrição
- Conteúdo

CadastroPadrao: toast e inativar.

---

#### 3. Aba OPERACIONAIS › Catálogo (todos CadastroPadrao: toast `avisarSalvo`, inativar/reativar, sem exclusão definitiva, gravação com configuracoes.gerenciar)

| Grupo atual | Cadastro (REG linha) | Campos do registro | Observação |
|---|---|---|---|
| Catálogo | Tipos de equipamento (REG:629; editor `components/cadastros/editores/editor-tipo-equipamento.tsx`) | Aba **Geral**: Nome do equipamento, Observações, ícone (solto :163). Aba **Checklist** (`checklist-tipo.tsx`, 8 parágrafos soltos). Aba **Formulários**: FormTypeMapping por tipo de OS, com "Obrigatório para concluir a visita" e "Obrigatório para registrar impedimento" (solto :348) | Liga formulário a tipo de OS uma segunda vez (§D). As regras do tipo em campo (appTipoEquipamentoRegras) não têm tela |
| Catálogo | Serviços (REG:487) | Nome, Código, Descrição, Unidade, Disponível para, Valor padrão, Categoria, Materiais padrão, Material do campo, campos NFS-e (só com financeiro.fiscal), retenções, Observação fiscal | A alíquota de ISS do serviço é o terceiro lugar com ISS (§D) |
| Catálogo | Produtos (REG:410) | Nome, Descrição, Unidade, Unidade de uso + fator, Disponível para, Valor padrão, Estoque mínimo, Local no estoque, Código de origem, Fabricante, Registro (Anvisa/MAPA), Categoria, Controla estoque, Uso | |
| Catálogo | Categorias de produto (REG:745) | Nome | CategoriaProduto.comportamento (D3) **não tem efeito** |
| Catálogo | Kits de material (REG:764) | Nome, Descrição, Comprimento padrão, Valor do metro adicional, itens | 2 parágrafos soltos |
| Catálogo | Tabelas de preços (REG:643) | Nome, Descrição, itens (Tipo de preço / Valor / Desconto); reajuste | TabelaPreco.tipo (D4) saiu da tela e **ninguém lê**. 5 parágrafos soltos (editor + reajuste) |

---

#### 4. Aba FINANCEIRAS

| Grupo atual | Rótulo na tela | Chave técnica | Tipo | Padrão de fábrica | Quem usa | Observação |
|---|---|---|---|---|---|---|
| Classificação | Categorias financeiras (REG:554): Nome, Cor | CategoriaFinanceira | cadastro | — | financeiro; despesas de campo | CadastroPadrao |
| Classificação | Centros de custo (REG:731): Nome | CentroCusto | cadastro | — | financeiro; reembolso | CadastroPadrao |

##### 4.1 Despesas de campo e reembolso (`CFG/despesas-reembolso-client.tsx`; rota `/api/despesas-campo/politica`; `REEMBOLSO_PADRAO` em `lib/reembolso/config.ts:58-61`; leitor `lib/reembolso/servidor.ts:35`)
| Grupo atual | Rótulo na tela | Chave técnica | Tipo | Padrão de fábrica | Quem usa | Observação |
|---|---|---|---|---|---|---|
| Quando reembolsar | Quando reembolsar (:77): "Junto com o pagamento do salário" / "Dia fixo da semana" / "A cada N dias" / "Na aprovação" | reembolsoConfig.quando | radio | "SALARIO" config.ts:59 | reembolso/servidor.ts:35 | DICA_QUANDO impressa **solta** sob cada opção |
| idem | Tipo do dia do salário (:91) / Dia do salário (:97) | .salario.tipo / .salario.dia | select / int | DIA_UTIL / 5 | idem | **Duplica** comissaoVencimento* (§D3) |
| idem | Dia da semana do reembolso (:103) | .diaSemana | select | 5 | idem | |
| idem | A cada quantos dias (:111) / Data-base (:114) | .nDias / .base | int / data | 15 / "2027-01-01" | idem | |
| idem | Dias de antecedência (:120) | .antecedenciaDias | int | 3 | idem | Frase solta |
| Conta a pagar do reembolso | Forma de pagamento do reembolso (:133) | .formaPagamento | select PIX/Transferência | "PIX" | idem | |
| idem | Centro de custo do reembolso (:138) | .centroCustoId | select | null | idem | |
| Política das despesas | Exigir a OS (:148) | .exigeOs | bool | false | lib/execucao/despesas.ts; app via politicaDoApp | Solto: "Sem OS, o app não deixa lançar." |
| idem | Exigir a foto do cupom (:149) | .exigeFoto | bool | true | idem | Solto (:149) |
| idem | Dias para o sinal de lançada depois (:151) | .diasAtrasoSinal | int | 7 | idem | |
| idem | Limites por categoria (por despesa / por dia) | .limites | mapa | {} | idem | Solto (:176) |
| **Fora do hub** (Financeiro › Despesas de campo) | categoria financeira de cada categoria fixa | despesasCampoCategorias | JSON | null = a de mesmo nome S:836 | lib/reembolso/servidor.ts:125; lib/execucao/despesas.ts:300 | Editado em `components/financeiro/despesas-campo-view.tsx` (10 parágrafos soltos) |
| Fora do hub (App do colaborador) | Lançar despesas pelo app | appLancarDespesas | bool | true S:802 | lib/execucao/despesas.ts:50 | Interruptor-mestre das despesas, que fica **em outra tela** |

Feedback: toast "Salvo. Vale para as próximas despesas e aprovações." (:65).

##### 4.2 Banco Inter (`CFG/inter-config-client.tsx`; modelo IntegracaoInter S:980)
| Grupo atual | Rótulo na tela | Chave técnica | Tipo | Padrão | Quem usa | Observação |
|---|---|---|---|---|---|---|
| Banco Inter | Integração ativa (:147) | IntegracaoInter.ativo | bool | false | boletos/baixa | |
| idem | Ambiente (:152) | .ambiente | select | — | idem | |
| idem | Conta corrente (Inter PJ) (:158) | .contaCorrente (S:987) | texto | — | idem | |
| idem | Client ID / Client Secret (:164, :167) | .clientId/.clientSecret | texto/segredo | — | idem | |
| idem | Certificado (.crt / .pem) / Chave privada (.key) (:173, :180) | .certificado/.chavePrivada | arquivo | — | idem | hint solto "Mantida criptografada no servidor" (:180) |
| idem | Testar conexão; gerar URL do webhook | — | ação | — | — | Toast (:113). Parágrafos longos soltos (:209-217) |
| (sem tela) | — | IntegracaoInter.pixChave (S:991) | texto | null | **ninguém lê** fora do próprio GET/PUT | **Duplica** Empresa.pixChave |

Feedback: toast "Configuração do Banco Inter salva." (:86).

##### 4.3 Dados fiscais (NFS-e) (`components/fiscal/dados-fiscais-client.tsx`, mais `components/fiscal/iss-municipios.tsx`; rota `/api/fiscal/emitente`)
| Grupo atual | Rótulo na tela | Chave técnica | Tipo | Padrão | Quem usa | Observação |
|---|---|---|---|---|---|---|
| Tributação | Inscrição municipal (:175) | Empresa.inscricaoMunicipal | texto obrig. | — | lib/nfse/emissao-server.ts | **O mesmo campo** aparece em Dados da empresa (CC:276) |
| Tributação | Regime tributário (:178) / Regime especial (:184) | emitente | select | — | PlugNotas | (i) |
| Tributação | Incentivo fiscal / Incentivador cultural (:192-193) | emitente | bool | false | PlugNotas | (i) |
| Município da emissão | Código IBGE / Município / UF (:203-209) | emitente | texto | — | PlugNotas | Endereço da empresa impresso solto |
| Ambiente | Homologação / Produção | emitente.ambiente | radio | — | PlugNotas | (i) da seção |
| Autenticação na prefeitura | Login / Senha (:255-259) | emitente | texto | — | PlugNotas | Solto (:264) |
| Certificado digital A1 | Arquivo do certificado / Senha do certificado (:270, :303) | emitente | arquivo | — | PlugNotas | Solto (:307) |
| ISS por município | cidade, UF, alíquota ISS, ISS retido, retenções federais, observação | IssMunicipio | tabela | — | NFS-e | Toasts "Cidade salva."/"Cidade incluída."/"saiu da tabela." Soltos: (:86), (:141). **Terceiro lugar com ISS** (§D) |

Feedback: toast (:96), mais msg inline para erro e pendências. O CNAE principal fica em Dados da empresa, mas só é editável com financeiro.fiscal.

---

#### 5. Aba CONTA › Empresa

##### 5.1 Implantação
Checklist de etapas com "Não se aplica / fazer depois". Grava em `implantacaoDispensadas` (string[], [] S:943), que é lido por `lib/implantacao/servidor.ts:41`.

##### 5.2 Dados da empresa (CC; o mesmo componente da Preferências; botão "Salvar dados da empresa" → toast "Dados da empresa salvos." CC:193)
| Grupo atual | Rótulo na tela | Chave técnica | Tipo | Padrão | Quem usa | Observação |
|---|---|---|---|---|---|---|
| Logomarca (CC:230) | upload/excluir | Empresa.logo (S:466) | imagem (/api/empresa/logo) | — | lib/portal-server.ts:39; lib/pmoc-documento.ts:414; lib/admissao/admissao-server.ts:700 | Toast próprio (CC:150/164). O portal pode trocar por portalLogo (§D) |
| Informações (CC:254) | Razão social (256) / Nome fantasia (259) / CNPJ (264) / E-mail (267) | Empresa.* | texto | — | documentos, e-mails, admissão (admissao-server.ts:375) | |
| idem | Inscrição estadual (273) / Inscrição municipal (276) | Empresa.inscricaoEstadual/Municipal | texto | — | ficha/NFS-e | (i). IM duplicada em Dados fiscais |
| idem | CNAE principal (283) | Empresa.cnaePrincipal | texto | — | lib/nfse/emissao-server.ts:82; app/api/fiscal/apoio-servico/route.ts:15 | Hint solto "Somente leitura: requer a permissão Financeiro › Fiscal." **Campo fiscal na tela da empresa** |
| idem | Telefone (294) / Celular (297) / Site (300) | Empresa.telefone/celular/site (S:464-465) | texto | — | lib/email-templates.ts:21; lib/pmoc-documento.ts:412; QR (fallback) | O QR tem WhatsApp/site próprios (§D) |
| Endereço (CC:306) | CEP / Logradouro (309) / Número (313) / Complemento (314) / Bairro (317) / Cidade (318) / Estado (319) | Empresa.* + latitude/longitude (S:478) | texto | — | lib/calendario/sugestao-server.ts:27-51 | (i) da seção; coordenadas impressas soltas (:330) |
| Dados bancários (CC:334) | Banco (336) / Agência (337) / Conta (338) / Tipo de conta (341: Corrente/Poupança/Pagamento) / Titular (346) / Chave PIX (348) | Empresa.bancoNome/Agencia/Conta/TipoConta/Titular/pixChave (S:481-488) | texto/select | — | lib/orcamentos/dados-bancarios.ts:9-34; components/orcamento/orcamento-documento.tsx:144-147 | (i) |
| Responsável técnico (CC:351) | Responsável técnico padrão (352) | Empresa.responsavelTecnicoId (S:495) | select + criar RT (toast CC:364) | null | lib/orcamentos/padroes-server.ts:29; lib/arts/renovacao-server.ts:81 | (i) |

##### 5.3 Preferências (CC; botão "Salvar preferências" → toast "Preferências salvas." CC:210)
O cartão diz "Regras de cadastro, OS, notificações e ISS" (NAV:137). **17 das 25 opções não são lidas por ninguém.**

| Grupo atual | Rótulo na tela | Chave técnica | Tipo | Padrão de fábrica | Quem usa | Observação |
|---|---|---|---|---|---|---|
| Campos obrigatórios no cadastro de clientes (CC:393) | E-mail obrigatório (394) | clienteEmailObrigatorio | bool | false S:708 | **ninguém lê** | O cliente-form busca toda a config (cliente-form.tsx:191), mas não usa este campo |
| idem | WhatsApp obrigatório (395) | clienteWhatsappObrigatorio | bool | false S:709 | **ninguém lê** | |
| idem | Telefone obrigatório (396) | clienteTelefoneObrigatorio | bool | false S:710 | **ninguém lê** | |
| idem | CEP obrigatório (397) | clienteCepObrigatorio | bool | false S:711 | **ninguém lê** | |
| idem | Responsável técnico obrigatório (398) | clienteRtObrigatorio | bool | false S:712 | **ninguém lê** | |
| idem | Número ART obrigatório (399) | clienteArtObrigatorio | bool | false S:713 | **ninguém lê** | |
| Regras de cadastro (CC:402) | Exigir pelo menos um endereço no cadastro de cliente (403) | clienteExigirUnidade | bool | false S:730 | app/api/clientes/route.ts:141-142; components/forms/cliente-form.tsx:279 | (i). Única viva do bloco |
| idem | Exigir CPF/CNPJ no cadastro de cliente (404) | clienteExigirDocumento | bool | true S:731 | **ninguém lê** | O CPF/CNPJ é sempre `required` (cliente-form.tsx:494): desligar não tem efeito |
| Ordens de serviço (CC:407) | Exigir foto para concluir OS (408) | osExigirFoto | bool | false S:734 | **ninguém lê** | (i) promete efeito. Conflita com TipoOs.fotosAntes/DepoisMinimo, que são vivos e não têm tela |
| idem | Permitir OS sem contrato vinculado (409) | osPermitirSemContrato | bool | true S:738 | **ninguém lê** | |
| idem | Exigir questionário preenchido para concluir OS (410) | osExigirQuestionario | bool | false S:739 | **ninguém lê** | O FormTypeMapping "Obrigatório para concluir a visita" é quem faz isso de fato |
| idem | Permitir técnico editar OS após concluída (411) | osPermitirEdicaoConcluida | bool | false S:740 | **ninguém lê** | |
| idem | Mostrar o andamento ao vivo (414) | osAndamentoAoVivo | bool | true S:743 | app/(dashboard)/ordens/[id]/page.tsx:150; lib/os/lista-server.ts:107; lib/os/andamento-ao-vivo-server.ts:11 | (i) |
| idem | Pedir avaliação do cliente (416) | aceitePedirAvaliacao | bool | true S:861 | lib/os/aceite-server.ts:84 | (i). Coluna comentada como "Aceite"/Portal |
| idem | Exigir prestação de contas de material para finalizar a OS (418) | osExigirPrestacaoMaterial | bool | false S:746 | lib/execucao/dados.ts:379; lib/estoque/devolucao-server.ts:128-132; ordens/[id]/page.tsx:178 | (i). Acopla com TipoOs.materiaisAoConcluir |
| idem | Preencher os equipamentos previstos pelo orçamento (420) | osPrevistoDoOrcamento | bool | true S:749 | lib/orcamentos/gerar-os-server.ts:61-62 | (i) |
| Materiais do campo e estoque do veículo (CC:426) | Conferir materiais das OS concluídas (428) | conferirMateriais | bool | true S:946 | lib/materiais/conferencia-server.ts:37; lib/navegacao/rotas-por-configuracao.ts:17 | **Tem o mesmo nome da ação RBAC** ordens.conferirMateriais (§D5) |
| idem | Destacar quando o lançado passar do previsto em (%) (432) | materiaisToleranciaPct | int | 50 S:948 | conferencia-server.ts:37 | Só aparece com conferirMateriais |
| idem | Controlar estoque do veículo (439) | controlarEstoqueVeiculo | bool | false S:951 | lib/estoque/veiculo.ts:26 | Sobrepõe-se ao módulo "estoque" |
| Notificações (CC:444) | Notificar cliente por e-mail ao abrir OS (445) | notifEmailAbrirOs | bool | false S:842 | **ninguém lê** | Duplica EmailConfig.notifOsAberta (também morto) |
| idem | Notificar cliente por e-mail ao concluir OS (446) | notifEmailConcluirOs | bool | false S:843 | **ninguém lê** | Duplica EmailConfig.notifOsConcluida (vivo) e relatorioEnvioModo (§D2) |
| idem | Notificar cliente por WhatsApp ao abrir OS (447) | notifWhatsappAbrirOs | bool | false S:844 | **ninguém lê** | O módulo whatsapp é outro |
| idem | Notificar cliente por WhatsApp ao concluir OS (448) | notifWhatsappConcluirOs | bool | false S:845 | **ninguém lê** | |
| Aparência e mapa (CC:451) | Mostrar mapa no cadastro de cliente (452) | mostrarMapa | bool | true S:848 | **ninguém lê** | |
| idem | Mostrar distância da empresa no cadastro de cliente (453) | mostrarDistancia | bool | true S:849 | **ninguém lê** | |
| idem | Mostrar card de técnico mais próximo (454) | mostrarTecnicoProximo | bool | true S:850 | **ninguém lê** | |
| Orçamentos (CC:457) | Alíquota de ISS sobre serviços (%) (459) | issAliquota | decimal | 0 S:875 | app/api/orcamentos/route.ts:123; app/api/orcamentos/[id]/route.ts:170; app/api/fiscal/apoio-servico/route.ts:16 | Hint solto "Vale para os orçamentos criados a partir de agora." (:460) + (i). **Fica fora** do cartão Orçamentos e propostas |
| (removido) | — | osExigirAssinatura | bool | false S:737 | **ninguém lê** ("SEM USO") | O PUT o retira |

##### 5.4 Tela inicial (`CFG/tela-inicial-client.tsx`)
| Grupo atual | Rótulo na tela | Chave técnica | Tipo | Padrão | Quem usa | Observação |
|---|---|---|---|---|---|---|
| No escritório (sistema completo) | (opções: calendário, dashboard, pendências, ordens, estoque, financeiro) | telaInicialEscritorio | radio | "calendario" S:726; PADRAO_EMPRESA lib/inicio/tela-inicial.ts:53 | lib/inicio/servidor.ts:17-21 | **TELA_DE_SEMPRE (:56) cai em "dashboard"**, não no padrão "calendario" |
| No app de campo (técnicos) | meu-dia / agenda | telaInicialCampo | radio | "meu-dia" S:727 | idem | |

Feedback: toast "Tela inicial salva. Vale na próxima vez que cada pessoa entrar." (:29), "Restaurar padrão" e parágrafo solto (:155-158).

##### 5.5 Numeração de documentos (`CFG/numeracao-client.tsx`; modelo Numeracao S:685; tipos em `lib/numeracao.ts:28-38`)
Uma linha por tipo, cada uma com o campo "Próximo número" e um botão de salvar próprio:
- Orçamento (ORC)
- Ordem de serviço (OS)
- Chamado (portal e QR) (CHM)
- Contrato (CT)
- Medição / Fatura (MED)
- Pedido de compra (PCI)
- Conta a receber (CR)
- Conta a pagar (CP)
- Relatório da OS (REL)
- QR Code (QR)
- Projeto / obra (OBR)

Feedback: toast "Numeração salva: o próximo … sai como …" (:61). O comentário do schema não menciona "projeto".

##### 5.6 Módulos (`CFG/modulos-client.tsx`; EmpresaModulo S:660; catálogo `lib/modulos/catalogo.ts:80-306`)
Módulos de núcleo (sempre ligados):
- dashboard, clientes, ordens, calendario, equipes, relatorio-os, configuracoes

Módulos que se ligam e desligam:
- veiculos, compras, equipamentos, qrcodes, pmoc, estoque, projetos, orcamentos, contratos, financeiro, fiscal, folha, desempenho, admissao, documentos, documentacao-equipe, app-tecnico, mapa, portal, relatorios
- whatsapp (padraoDesligado)

Ligar ou desligar pede confirmação e mostra toast ("… ligado." / "… desligado." :106-108). Soltos: descrição, "Depende de", "Desligar leva junto" e auditoria (:141-154), além da nota em :184.

##### 5.7 Exportar dados (soAdmin)
Tela de ação, sem chave. Toast "Exportação concluída…" (:79). 5 parágrafos soltos.

---

#### 6. Aba CONTA › Acesso e pessoas

##### 6.1 Usuários (REG:608)
Campos:
- Nome
- E-mail (login)
- Perfil de acesso, com hint solto "Define o que a pessoa vê e faz. Sem perfil = sem acesso (só o início)." (`editor-usuario.tsx:112`)

Não dá para inativar a si mesmo. Toast e inativar.

##### 6.2 Perfis de acesso (REG:567, editorProprio `components/cadastros/editores/editor-perfil.tsx`)
Campos:
- Nome
- Descrição
- Tipo
- Cor
- matriz de permissões

Ações (`lib/permissoes.ts:8-13`, rótulos em `ACOES_LABEL` :25-61):
- visualizar, criar, editar, excluir, concluir, aprovar, gerenciar
- medicoes, contasReceber, fluxoCaixa, folha ("Custo de pessoal"), fiscal ("Fiscal (NFS-e)"), perdas, checklist, exportar
- separar, revisar, disciplinar, enviar, verCusto, alterarPrecoTabela, liberarSemPedido, trocarVendedor
- verSoProprios (**restritiva**, `ACOES_RESTRITIVAS` :67)
- anteciparReembolso, contar, aprovarContagem, atender, verTodas, enviarRelatorio, conferirMateriais, concluirSemFotos
- tratarParado, tratarAtencao, tratarReclamacao, tratarImpedimento

Módulos e ações (`SECOES` :72-180):
| Seção | Módulo (label) | Ações |
|---|---|---|
| Operação | ordens (Ordens de serviço) | visualizar, criar, editar, concluir, excluir, liberarSemPedido, verSoProprios, enviarRelatorio, conferirMateriais, concluirSemFotos |
| | conversas (Conversas) | visualizar, enviar |
| | clientes / equipamentos / pmoc | visualizar, criar, editar, excluir |
| | ocorrencias (Ocorrências) | tratarParado, tratarAtencao, tratarReclamacao, tratarImpedimento |
| | projetos (Projetos / obras) | visualizar, criar, editar, excluir, verCusto, medicoes |
| | calendario | visualizar |
| | qrcodes (QR Codes) | visualizar, gerenciar |
| | estoque | visualizar, gerenciar, separar, contar, aprovarContagem |
| | compras | visualizar, gerenciar |
| Comercial | orcamentos | visualizar, criar, editar, aprovar, excluir, verCusto, alterarPrecoTabela, trocarVendedor, verSoProprios |
| | contratos | visualizar, criar, editar, excluir (= cancelar) |
| | atendimento (Atendimento pelo WhatsApp) | atender, verTodas, gerenciar |
| Financeiro | financeiro | visualizar, medicoes, contasReceber, fluxoCaixa, folha, fiscal, perdas, anteciparReembolso |
| Equipe | equipes (Equipes / Colaboradores) | visualizar, gerenciar, excluir |
| | veiculos | visualizar, checklist, gerenciar, excluir |
| | desempenho | visualizar, revisar, gerenciar |
| | admissao (Admissão digital) | gerenciar |
| | documentos (Documentos do colaborador) | criar, gerenciar, disciplinar, enviar |
| Sistema | configuracoes | visualizar, gerenciar |
| | relatorios | visualizar, exportar |
| (fora da matriz) | dashboard (MODULOS :182) | visualizar |

Presets (`PRESETS` :432-478; rótulos `TIPOS_PERFIL_LABEL` :488; cores `CORES_PERFIL` :479):
- **Administrador**: tudo menos as restritivas.
- **Supervisor**: dashboard; ordens (vis/criar/editar/concluir/excluir/conferirMateriais/concluirSemFotos); clientes, equipamentos e pmoc (vis/criar/editar); ocorrências (4); calendário; qrcodes (vis/ger); equipes (vis/ger); veículos (vis/checklist/ger); desempenho vis; estoque (vis/ger/separar); relatórios (vis/exportar).
- **Financeiro**: dashboard; clientes vis; ordens vis; orçamentos (vis/criar/editar/aprovar); contratos (4); financeiro (vis/medicoes/contasReceber/fluxoCaixa/folha/fiscal); compras (vis/ger); estoque vis; relatórios (vis/exp).
- **Técnico**: dashboard; ordens (vis/criar/editar/concluir); equipamentos (vis/criar/editar); calendário; veículos (vis/checklist); qrcodes vis.
- **Auxiliar**: dashboard; ordens vis; equipamentos vis; calendário; veículos (vis/checklist).
- **Personalizado**: vazio.

Itens com permissão própria (`CONFIG_COM_PERMISSAO_PROPRIA` :343): dados-fiscais, admissao, modelos-documento, whatsapp. Comissões (desempenho.gerenciar) e Despesas (financeiro.fluxoCaixa) também têm permissão própria em NAV, mas não estão nessa lista. App do colaborador (`/equipes/app-colaborador`) usa configuracoes.gerenciar por exceção em `moduloDaRota` (:374).

##### 6.3 Demais cadastros de "Acesso e pessoas"
- **Cargos** (REG:543): Nome, Descrição. CadastroPadrao.
- **Admissão digital** (`CFG/admissao-config-client.tsx`; AdmissaoConfig S:7716; `CONFIG_PADRAO` em `lib/admissao/admissao-server.ts:86`; `DOCUMENTOS_PADRAO` em `lib/admissao/admissao.ts:304-313`). Campos:
  - Documentos pedidos (lista)
  - Texto do contrato (:147, hint solto "Use {{campo}}…")
  - Validade do link (dias) (:171, padrão 7, admissao.ts:378)
  - Experiência (dias) (:175, 45)
  - Prorrogação (dias) (:179, 45)
  - Texto das orientações (:192, hint solto)
  - Toast "Configuração da admissão salva." (:94)
- **Modelos de documento** (REG:899): Nome, Tipo, Texto, Gaveta na ficha, Tem lista de itens, Validade, Pede assinatura. CadastroPadrao.

---

#### 7. Aba CONTA › Integrações

##### 7.1 E-mail transacional (`CFG/email-config-client.tsx`; EmailConfig S:1007; rota `/api/email/config`)
| Grupo atual | Rótulo na tela | Chave técnica | Tipo | Padrão | Quem usa | Observação |
|---|---|---|---|---|---|---|
| Conexão | E-mails ativos (:110) | EmailConfig.ativo | bool | false S:1010 | lib/email.ts; relatório automático | É pré-requisito de relatorioEnvioModo=AUTOMATICO |
| idem | Resend API Key (:112) / E-mail remetente (:115) / Nome remetente (:118) / E-mail de resposta (reply-to) (:119) | apiKey/remetente/nomeRemetente/replyTo | texto | — | lib/email.ts | "Testar configuração" + solto "O teste usa a configuração salva. Salve antes de testar." (:131) |
| Notificações automáticas | Enviar boleto ao emitir | notifBoletoEmitido | bool | false S:1017 | lib/email.ts:237 | descrição na (i) |
| idem | Enviar relatório/medição ao gerar | notifMedicaoGerada | bool | false S:1018 | **ninguém lê** | |
| idem | Lembrete de vencimento | notifLembreteVencimento | bool | false S:1019 | **ninguém lê** | |
| idem | Confirmação de pagamento | notifConfirmacaoPagamento | bool | false S:1020 | lib/email.ts:265 | |
| idem | Cobrança vencida | notifCobrancaVencida | bool | false S:1021 | **ninguém lê** | |
| idem | OS aberta | notifOsAberta | bool | false S:1022 | **ninguém lê** | Duplica notifEmailAbrirOs (Preferências) |
| idem | OS concluída | notifOsConcluida | bool | false S:1023 | lib/os/aceite-server.ts:219-221 (via lib/os/ao-concluir-server.ts:16-28) | §D2 |
| idem | Orçamento enviado | notifOrcamentoEnviado | bool | false S:1024 | app/api/orcamentos/[id]/enviar/route.ts:94 | |
| idem | Contrato para assinatura | notifContratoAssinatura | bool | false S:1025 | **ninguém lê** | |
| idem | Lembrete de vencimento (dias antes) (:143) | diasLembreteVencimento | select 1/3/5/7 | 3 S:1034 | **ninguém lê** | |
| Lembretes de orçamentos | Orçamento não respondido / Orçamento vencendo / Orçamento vencido / Aprovado sem OS gerada | lembreteOrc* | bool | false S:1028-1031 | app/api/email/processar-lembretes/route.ts:54-64; lib/orcamentos/ciclo-server.ts:110 | Sobrepõe-se aos lembretes de Ocorrências |
| idem | Parar se o cliente visualizou (:154) | pararSeVisualizado | bool | true S:1032 | processar-lembretes/route.ts:36 | |
| idem | Não respondido (dias após envio) (:157) / Vencendo (dias antes) (:160) / Aprovado sem OS (dias após) (:163) / Máximo de lembretes por orçamento (:166) | diasLembreteOrcamento / diasLembreteOrcamentoVencendo / diasAposAprovacaoSemOs / maxLembretesOrcamento | select | 3 / 3 / 5 / 3 S:1035-1038 | processar-lembretes/route.ts:30-74 | |

Feedback: toast "Configuração de e-mail salva." (:80).

##### 7.2 Modelos de e-mail (sem cartão; `CFG/email-templates-client.tsx`)
Campos por modelo:
- "Modelo ativo" (dica "Inativo, este e-mail não é enviado.")
- Assunto
- Corpo (HTML)

Toasts:
- "Modelo de e-mail salvo." (:83)
- "Carregar modelos padrão" (:68)

Tem 6 parágrafos soltos e não tem exclusão. É **acessível só a partir da tela de E-mail**. A tela "Envio do relatório" manda o usuário para cá.

##### 7.3 Portal do cliente (`CFG/portal-config-client.tsx`)
| Grupo atual | Rótulo na tela | Chave técnica | Tipo | Padrão | Quem usa | Observação |
|---|---|---|---|---|---|---|
| Aparência | Cor primária do portal (:58) | portalCorPrimaria | cor | null S:853 | lib/portal-server.ts:35-42 | |
| Aparência | Logo do portal (:64) | portalLogo | **dataURL base64 em coluna Text** | null S:854 → cai em Empresa.logo (portal-server.ts:39) | portal-server.ts:39 | Upload diferente do da logo da empresa (§D) |
| Aparência | Mensagem de boas-vindas (:80) | portalBoasVindas | texto | null S:855 | portal-server.ts | O QR tem outra "Mensagem de boas-vindas personalizada" |
| Chamado | Pedir a confirmação dos serviços antes de um novo chamado (:85) | portalAceiteObrigatorio | bool | false S:858 | lib/os/aceite-server.ts:376 | description solta (:86) + (i) |
| PMOC | Tolerância da preventiva do PMOC (dias) (:92) | preventivaToleranciaDias | int | 0 S:864 | lib/portal/conformidade-server.ts:17 | Vale também para o relatório mensal do contrato, não só para o portal |
| Tipos de problema | nome, Urgência sugerida, Tipo de OS sugerido, ordem | TipoProblema (REG:963) | cadastro | — | portal/QR chamado | Toast e inativar |
| Motivos de urgência | Motivo, Aparece em Urgente/Crítico, ordem | MotivoUrgencia (REG:997) | cadastro | — | portal | idem |
| (outra tela) | Equipamentos que precisam de atenção / Registrar reclamação pelo portal | ocorrenciasPortal* | bool | true/true | portal | Ficam em **Ocorrências**, não aqui |

Feedback: **inline "Alterações salvas."** em vez de toast. O `try/finally` de `salvar()` (:41-52) **não tem catch**, então um erro de rede não mostra nada. **Não há `podeEditar`**: a tela não fica em modo leitura para quem só visualiza (as outras telas ficam).

##### 7.4 QR Code (`CFG/qr-config-client.tsx`; `QR_CONFIG_PADRAO` em `lib/qr-config.ts:26-43`; leitores `app/(publico)/qr/[token]/page.tsx:63-190`, `app/api/qr/[token]/chamado/route.ts:57-88`)
| Grupo atual | Rótulo na tela | Chave técnica (qrConfig.*) | Tipo | Padrão | Quem usa | Observação |
|---|---|---|---|---|---|---|
| Acesso público (:51) | Página pública ativa (:52) | paginaPublicaAtiva | bool | true :27 | qr/[token]/page.tsx | Sobrepõe-se ao módulo "qrcodes" |
| idem | Mostrar histórico de manutenções (:53) | mostrarHistorico | bool | true :28 | idem | |
| idem | Mostrar próxima manutenção agendada (:54) | mostrarProximaManutencao | bool | true :29 | idem | |
| idem | Mostrar dados do equipamento (:55) | mostrarDadosEquipamento | bool | true :30 | idem | |
| idem | Mostrar localização do equipamento (:56) | mostrarLocalizacao | bool | true :31 | idem | |
| idem | Mostrar a situação do PMOC (:57) | mostrarPmoc | bool | true :33 | idem | |
| Botões de contato (:61) | Botão "Falar conosco" via WhatsApp | botaoWhatsapp | bool | true :34 | idem | (i) do grupo |
| idem | Botão "Solicitar orçamento" | botaoOrcamento | bool | **false** :35 | idem | |
| idem | Botão "Abrir chamado" | botaoChamado | bool | true :36 | chamado/route.ts | |
| Contato | WhatsApp para contato (:69) | whatsappNumero | texto | "" = Empresa.celular | idem | Hint solto. **Duplica** o contato da empresa |
| Contato | Link do site (:72) | linkSite | texto | "" = Empresa.site | idem | Hint solto |
| Contato | Mensagem de boas-vindas personalizada (:76) | mensagemBoasVindas | texto | "" | idem | Duplica a do portal |
| Restrições (:80) | Chamado somente para clientes logados no portal (:81) | chamadoSomenteLogado | bool | false | chamado/route.ts | |
| idem | Histórico completo somente para clientes logados (:82) | historicoSomenteLogado | bool | false | page.tsx | |
| idem | Formulário de orçamento somente para clientes logados (:83) | orcamentoSomenteLogado | bool | false | page.tsx | |

Feedback: toast "Configurações do QR Code salvas." (:42).

##### 7.5 WhatsApp (`CFG/whatsapp-config-client.tsx`, `whatsapp-conectar.tsx`, `whatsapp-preferencias.tsx`, `whatsapp-modelos.tsx`; WhatsappConta S:9110)
| Grupo atual | Rótulo na tela | Chave técnica | Tipo | Padrão | Quem usa | Observação |
|---|---|---|---|---|---|---|
| Conexão | Phone number ID (:148) / WhatsApp Business Account ID (WABA) (:151) / Token de acesso (:156) / Segredo do app (App Secret) (:170) | WhatsappConta.* | texto/segredo | — | lib/whatsapp | Soltos (:228, :235) |
| Conexão | Copiar a URL / Copiar o verify token / Celular com DDD (teste) / PIN do número (opcional) | — | ação | — | — | PIN com hint solto (conectar :102) |
| Alarmes | Sem resposta depois de (minutos) (:68) | config.semRespostaMin | int | 30 lib/whatsapp/preferencias.ts:15 | lib/whatsapp/alarmes-server.ts:39 | |
| Alarmes | Sem OS depois de (minutos) (:72) | config.semOsMin | int | 120 preferencias.ts:16 | idem | |
| Resposta automática | Responder automaticamente fora do expediente (:81) / Texto da resposta (:85) | config.respostaAuto* | bool/texto | PREFERENCIAS_PADRAO :36 | lib/whatsapp/resposta-automatica-server.ts:25 | Usa o Horário comercial. Solto (:82, :64) |
| Modelos | Nome do modelo na Meta / Idioma / Categoria / Corpo / Ativo (:108-124) | WhatsappModelo | cadastro | — | atendimento | Criar, editar e **EXCLUIR** (toast :60) |

A permissão do cartão é `atendimento.gerenciar`, mas o módulo da empresa é "whatsapp" (padrão desligado).

##### 7.6 Padronização de digitação
Tela de ação, sem chave. Toast (:56), 2 parágrafos soltos.
**08/12: removida** (anotação do Edione). A correção é na hora, ao sair do campo, com o interruptor
"Corrigir maiúsculas e minúsculas ao digitar" em Preferências › Regras de cadastro (ver docs/padronizacao-digitacao.md).

---

#### 8. FORA DO HUB

##### 8.1 Equipes › App do colaborador (AC; rota `/equipes/app-colaborador`; `CONFIG_APP_PADRAO` em `lib/tecnico/config-app.ts:119-149`; leitura `normalizarConfigApp` :262 via `lib/tecnico/config-app-server.ts:8`)
O botão único "Salvar preferências" mostra o toast "Preferências do app salvas." (AC:85). Grava em 3 rotas: `/api/configuracoes`, `/api/configuracoes/conversa` e `/conversa/setores`.

| Grupo atual | Rótulo na tela | Chave técnica | Tipo | Padrão (S) | Quem usa | Observação |
|---|---|---|---|---|---|---|
| O que o colaborador enxerga do cliente (AC:114) | Exibir dados do cliente no app (116) | appExibirDadosCliente | bool | true S:756 | components/tecnico/os-moldura.tsx:110; aceite-cliente.tsx:38 | |
| idem | Exibir contatos do cliente no app (121) | appExibirContatosCliente | bool | true S:758 | os-moldura.tsx:111; aviso-cliente.tsx:133 | |
| idem | Esconder valor de produtos e serviços (126) | appEsconderValores | bool | true S:760 | lib/execucao/ficha-equipamento.ts:54; components/tecnico/ficha-equipamento.tsx:179 | |
| Fotos e execução (AC:139) | Marca d'água nas fotos (141) | appMarcaDagua | bool | true S:762 | components/tecnico/captura.tsx:39 | Solto "A marca d'água vai registrar:" |
| idem | Identificador da OS (151) / Endereço (152) / Coordenadas (154) | appMarcaDaguaOs / Endereco / Coordenadas | bool | true / false / false S:764-768 | captura.tsx | Dependem da marca d'água |
| idem | Exigir localização ativa para usar o app (161) | appExigirLocalizacao | bool | false S:770 | components/tecnico/app-tecnico.tsx:103 | |
| idem | Foto somente pela câmera (166) | appFotoSomenteCamera | bool | false S:772 | components/tecnico/fotos-os.tsx:91; fotos-chat.tsx:19 | |
| idem | Limite de fotos gerais por OS (176) | appFotosGeraisLimite | int | 60 S:774 | fotos-os.tsx:57; lib/execucao/acoes.ts:377 | (i) |
| idem | Campo de conclusão obrigatório (184) | appConclusaoObrigatoria | bool | false S:776 | lib/tecnico/config-app-server.ts:21; lib/tecnico/sync.ts:347 | |
| idem | Permitir cadastrar equipamento em campo (189) | appCadastrarEquipamento | bool | true S:780 | components/tecnico/equipamento.tsx:168 | |
| idem | Permitir desvincular equipamento em campo (194) | appDesvincularEquipamento | bool | true S:783 | lib/execucao/desvincular-equipamento.ts:117 | |
| idem | Avisar o cliente (a caminho / cheguei) (199) | appAvisarCliente | bool | true S:789 | components/tecnico/aviso-cliente.tsx:51 | |
| idem | Mostrar “O que levar” (materiais previstos) (204) | appOQueLevar | bool | true S:792 | components/tecnico/o-que-levar.tsx:57 | |
| idem | Lançar despesas pelo app (209) | appLancarDespesas | bool | true S:802 | lib/execucao/despesas.ts:50 | A política fica em Financeiras › Despesas |
| idem | Perguntar quem está junto na atividade (214) | appPerguntarPresentes | bool | true S:810 | lib/equipes/presentes-server.ts:57 | |
| Atividade esquecida em andamento (AC:224) | Avisar depois de N horas em andamento (233) | appAlertaAndamentoHoras | int 1–24 | 4 S:800 | lib/execucao/andamento-server.ts:17 | (i). Usa o horário comercial |
| OS simultâneas (AC:244) | Uma OS por vez / Mais de uma no mesmo local / Sem restrição | appOsSimultaneas | radio | "MESMO_LOCAL" S:813 | components/tecnico/simultaneas.tsx:76 | (i) |
| O técnico corrige dados do equipamento (AC:264) | Sim, com conferência do escritório / Só sugere (o escritório aplica) / Não | appCorrigirEquipamento | radio | "CONFERENCIA" S:787 | lib/tecnico/corrigir-equipamento.ts:8 | (i) |
| Localização › Mapa dos técnicos (AC:287) | Rastrear localização dos técnicos (289) | appRastrearLocalizacao | bool | false S:795 | components/tecnico/contexto.tsx:101 | Desabilitado quando o módulo "mapa" está desligado. Soltos: aviso de módulo e LGPD (AC:299-302) |
| Notificações no celular (AC:308) | Nova OS atribuída ao técnico / OS reagendada / OS cancelada / Atividade esquecida em andamento / Mensagem nova no chat / Ressalva, comentário ou nota baixa no aceite / Despesas de campo (aprovada ou recusada) → Obrigatório/Opcional/Desligado | appPushRegras | JSON | null = REGRAS_PADRAO lib/push/regras-app.ts:28-31 (5 obrigatórios; ACEITE e DESPESA opcionais) | app/api/push/preferencias/route.ts:20; lib/push/servidor.ts:146; lib/push/sem-notificacoes-server.ts:20 | Solto "Quem define os avisos do app é a empresa." (AC:313) |
| Conversas (components/equipes/conversa-config.tsx) | Nome da conversa / Escolher imagem / Voltar ao padrão | Empresa.chatNome (S:469) + imagem | texto/imagem | "Escritório" (NOME_CONVERSA_PADRAO) / logo | lib/chat/identidade-servidor.ts:30 | Imagem guardada como dataURL |
| Conversas › Setores (setores-config.tsx) | Setores: nome, imagem, Ativo, Quem atende, ordem | setores (rota /conversa/setores) | lista | nenhum | chat | Solto (:44) |
| Conversa da OS (AC:340) | Conversa entre as equipes da OS (342) | conversaOsAtiva | bool | true S:805 | lib/chat/conversa-os-servidor.ts:26; components/os/os-detalhe.tsx:172 | |
| idem | Dias até a conversa da OS ficar só para leitura (354) | conversaOsDiasLeitura | int | 30 S:807 | conversa-os-servidor.ts | |
| Acesso por aparelho (AC:370) | Apenas um dispositivo ativo por colaborador (372) | appUmDispositivo | bool | true S:778 | lib/sessao-ativa.ts:94; lib/tecnico/saiu-do-dia-server.ts:68 | |
| Uso do app (AC:385) | Medir o uso do app (387) | appMedirUso | bool | true S:834 | lib/metricas-app/uso-server.ts:6 | |

**Chaves do app SEM TELA (só API ou banco):**
| Grupo atual | Rótulo | Chave | Tipo | Padrão | Quem usa | Observação |
|---|---|---|---|---|---|---|
| (sem tela) | — | appRaioChegadaM | int | 150 S:798 | components/tecnico/app-tecnico.tsx:238; indicador-localizacao.tsx:67 | Depende de appRastrearLocalizacao |
| (sem tela) | — | appPrimeiroAcesso | JSON | null = REGRAS_PRIMEIRO_ACESSO_PADRAO lib/tecnico/primeiro-acesso.ts:39 | lib/tecnico/primeiro-acesso-server.ts:37, :93 | Inclui texto LGPD |
| (sem tela) | — | appLocaisExterna | JSON | null = LOCAIS_EXTERNA_PADRAO lib/tecnico/unidade-externa.ts:34 | unidade-externa.ts:31 | |
| (sem tela) | — | appSituacaoEquipamento | JSON | null = REGRAS_SITUACAO_PADRAO (lib/tecnico/situacao-equipamento.ts:96) | lib/ocorrencias/servidor.ts:45, :176 | Afeta a abertura de Ocorrências |
| (sem tela) | — | appTipoEquipamentoRegras | JSON | null = REGRAS_TIPO_PADRAO lib/tecnico/tipo-sugestao.ts:66 | lib/execucao/tipo-sugestao-server.ts:19 | Rota própria /api/configuracoes/tipo-equipamento, que **nenhum componente chama** |
| (sem tela) | — | TipoOs.fotosAntesMinimo / fotosDepoisMinimo | int | 1/1 | lib/tecnico/fotos-minimas | REG:887 "Só pela API por enquanto" |
| (sem tela) | — | IntegracaoInter.pixChave | texto | null | ninguém | |

##### 8.2 Desempenho › Configuração (`components/desempenho/configuracao-client.tsx`; DesempenhoConfig/Perfil/Regra/TipoRetorno S:7202-7284; padrões `lib/desempenho/regras.ts:135-138`)
| Grupo atual | Rótulo na tela | Chave | Tipo | Padrão | Quem usa | Observação |
|---|---|---|---|---|---|---|
| Perfis e regras (:99) | Nome do perfil (:252) / O que o perfil mede (:254) / participantes / "Tirar do ranking" | DesempenhoPerfil | cadastro | — | lib/desempenho | Criar, editar e **EXCLUIR perfil** (toast :91) |
| Pesos das métricas (:334) | pesos | DesempenhoRegra.peso* | int | 40/30/30 regras.ts:135 | idem | Regra com vigência ("Vale já em…" :329) |
| idem | Relatório completo exige foto antes e depois (:341) | exigirFoto | bool | true | idem | description solta (:342). Conceito vizinho de fotos mínimas do TipoOs e de osExigirFoto (morto) |
| Meta mínima e penalidades (:346) | Meta mínima / Desconto por retorno / Desconto por reclamação | metaMinima / penalidadeRetorno / penalidadeReclamacao | int | 70 / 5 / 5 em regras.ts; **o schema diz 0/0** (S:7269-7270) | idem | Padrões divergentes |
| Faixas e valor do bônus (:356) | Nome da faixa / Escore mínimo / Valor do bônus | faixas | lista | Bronze 70 / Prata 80 / Ouro 90, valor 0 | idem; fechamento-server | "Excluir faixa" |
| O que entra na lista “A revisar” (:416) | Prazo do retorno (dias) (:421) | DesempenhoConfig.retornoDias | int | 30 S:7206 | lib/desempenho | **Duplica** comissaoRetornoDias. Hint solto (:421) |
| idem | Tipos de OS que contam como corretiva (:430) | DesempenhoTipoRetorno | multi | nenhum | desempenho + comissões | Solto "Sem nenhum tipo marcado, nenhum retorno é detectado." (:431) |
| (sem tela) | — | DesempenhoConfig.notaBaixaAte | int | 2 S:7209 | **ninguém lê** ("SEM USO") | |
| Modo TV | Link da TV (:487): Gerar / Trocar link / Desligar | token | ação | desligado | página TV | Hint solto (:487) |

Feedback: "Salvar ajustes" mostra o toast "Ajustes salvos." (:409). São 13 parágrafos soltos.

##### 8.3 Frota › Checklists de veículo (`app/(dashboard)/configuracoes/checklists-veiculo/page.tsx`, página real; o link de voltar aponta para /veiculos; módulo veiculos, por `lib/permissoes.ts:362`)
| Grupo atual | Rótulo | Chave | Tipo | Padrão | Quem usa | Observação |
|---|---|---|---|---|---|---|
| Checklist obrigatório no app (`CFG/checklist-diario-config.tsx:44`) | Exigir o checklist do veículo ao abrir o app (:56) | checklistDiarioAtivo | bool | false S:932 | lib/checklist-diario/regras.ts:40-49; servidor.ts:26 | Rota /api/checklist-diario/config. 3 parágrafos soltos |
| idem | Dias com checklist | checklistDiarioDias | int[] | [1..5] S:934 | idem | |
| idem | Modelo de checklist | checklistDiarioTemplateId | select | null S:936 | idem | Sem modelo, o porteiro não aparece |
| idem | Todos / Só os escolhidos | checklistDiarioTodos / checklistDiarioTecnicos | radio + multi | true / [] S:938-939 | idem | |
| Modelos (`CFG/checklist-templates-client.tsx`) | Nome / Frequência / Descrição / Itens | ChecklistTemplate | cadastro | — | veículos | Criar, editar e inativar com toast |

##### 8.4 ARTs › Renovação da ART (modal; `components/arts/arts-tela.tsx:124-139`)
| Grupo atual | Rótulo | Chave | Tipo | Padrão | Quem usa | Observação |
|---|---|---|---|---|---|---|
| Renovação da ART | Mandar a renovação ao responsável técnico por e-mail | artRenovacaoAuto | bool | false S:717 | lib/arts/art-server.ts:28-35; lib/arts/renovacao-server.ts:230 | (i) DICA_RENOVACAO |
| idem | Aviso (dias antes) | artAvisoDias | int | 30 S:718 | idem | |
| idem | Lembrete (dias antes) | artLembreteDias | int | 7 S:719 | idem | |
| idem | E-mail do escritório (cópia e avisos) | artEmailEscritorio | texto | null = e-mail da empresa S:721 | idem | Placeholder "Vazio = o e-mail da empresa" |

Feedback: toast "Renovação da ART salva." (:72).

---

#### D. Duplicações e acoplamentos

1. **"Ao concluir, pedir orçamento" × "Orçamento pela situação do equipamento"**
   - TipoOs.pedirOrcamento (REG:830) faz a OS concluída **sempre** abrir a pendência "Orçamento a fazer" (`lib/orcamentos/pendencia.ts:35-47`).
   - TipoOs.orcamentoPelaSituacao (REG:863) só pré-marca "Precisa de orçamento" no Concluir do app quando algum equipamento está em Atenção ou Parado (`lib/tecnico/precisa-orcamento.ts:36`). Isso grava `atividade.precisaOrcamento`, e esse campo **cai na mesma pendência** (`whereAtividadePedeOrcamento`: `precisaOrcamento OR tipoOs.pedirOrcamento`).
   - Os dois ficam na mesma tela, em grupos diferentes ("geral" × "App do técnico").
   - O prazo da pendência vem de outro cartão: Orçamentos › "Orçamento a fazer" › Prazo (dias úteis) (orcamentoPendenciaDias = 2), mais o Horário comercial.
   - **Ocorrências** tem uma terceira régua sobre o mesmo fato: etapa "A orçar", lembrete de 2 dias, "Etapa de orçamento" por tipo.
   - O **schema contradiz o código**: S:2528-2530 diz que null pede quando o tipo não exige equipamento; o código só pede com `=== true`.
2. **Enviar o relatório ao concluir a OS: três interruptores**
   - Preferências › "Notificar cliente por e-mail ao concluir OS" (notifEmailConcluirOs, **morto**).
   - E-mail › "OS concluída" (EmailConfig.notifOsConcluida, vivo).
   - Envio do relatório › "Automático ao concluir a OS" (relatorioEnvioModo, vivo).
   - Os dois vivos rodam em `lib/os/ao-concluir-server.ts:16-28`; com ambos ligados, o cliente recebe 2 e-mails.
   - "Abrir OS" tem o mesmo problema: notifEmailAbrirOs (morto) × notifOsAberta (morto também).
   - Lembretes de orçamento estão em 2 lugares: E-mail (lembreteOrc*) e Ocorrências (Orçamento enviado sem resposta, 7 dias).
3. **Conceitos repetidos em telas diferentes**
   - Dias de retorno: Comissões › "Retorno no mesmo equipamento (dias)" (comissaoRetornoDias 30) × Desempenho › "Prazo do retorno (dias)" (DesempenhoConfig.retornoDias 30). A lista "Tipos de OS de retorno" é compartilhada e a (i) avisa. Ocorrências tem ainda a "Reincidência" (90).
   - "N-º dia útil": Reembolso › Dia do salário (DIA_UTIL 5) × Comissões › Vencimento (DIA_UTIL 5).
4. **Dados da empresa duplicados**
   - Logo: Empresa.logo (upload) × portalLogo (dataURL) × imagem da conversa (dataURL).
   - Contato: Empresa.celular/site × qrConfig.whatsappNumero/linkSite.
   - Boas-vindas: portalBoasVindas × qrConfig.mensagemBoasVindas.
   - Chave PIX: Empresa.pixChave × IntegracaoInter.pixChave (morta).
   - Inscrição municipal: editada em Dados da empresa **e** em Dados fiscais. O CNAE é fiscal, mas fica em Dados da empresa.
   - ISS em 3 lugares: Preferências › Alíquota de ISS (orçamento), Dados fiscais › ISS por município, Serviço › alíquota ISS.
5. **Configuração × RBAC × Módulos**
   - `conferirMateriais` é ao mesmo tempo bool de config (Preferências) e ação RBAC `ordens.conferirMateriais` (`lib/permissoes.ts:93`).
   - `ocorrenciasLigadas` funciona como módulo, mas está fora de Módulos. O acesso é pelas ações tratar* em Perfis, e a "Quem trata" de Ocorrências também nomeia pessoas e papéis.
   - Módulo "mapa" × appRastrearLocalizacao (o switch fica desabilitado).
   - Módulo "qrcodes" × qrConfig.paginaPublicaAtiva.
   - Módulo "portal" × config do Portal e ocorrenciasPortal*.
   - Módulo "whatsapp" × notifWhatsapp* (mortos). O cartão usa a permissão atendimento.gerenciar.
   - Módulo "estoque" × controlarEstoqueVeiculo.
   - "Exigir foto": osExigirFoto (morto) × TipoOs.fotosAntes/DepoisMinimo (vivo, sem tela, e a RBAC concluirSemFotos) × Desempenho "Relatório completo exige foto antes e depois".
   - "Exigir questionário": osExigirQuestionario (morto) × FormTypeMapping "Obrigatório para concluir a visita".
6. **Tipos de OS editados em 3 telas**: Tipos de OS, Impressão da OS (modeloRelatorio, relatorioFotosPorEquipamento) e Formulários ("Tipo de OS vinculado"). O vínculo formulário↔tipo de OS existe **2 vezes**: FormularioTemplate.tipoOs × Tipos de equipamento › Formulários (FormTypeMapping por tipo de OS).
7. **Regras que moram em cartão "errado"**
   - ISS em Preferências, em vez de Orçamentos.
   - "Pedir avaliação do cliente" em Preferências, em vez de Portal ou Aceite.
   - Portal: atenção e reclamação em Ocorrências.
   - Comissão por indicação em Ocorrências.
   - Política de despesas: o interruptor-mestre fica no App do colaborador e as categorias em Financeiro.
   - Tolerância da preventiva no Portal, mas ela vale também para o relatório do contrato.
   - Mostrar especialidades do técnico em Impressão, mas vale também para OS e portal.
8. **Dependências não visíveis na mesma tela**
   - relatório automático → EmailConfig.ativo
   - appRaioChegadaM → appRastrearLocalizacao, que depende do módulo mapa
   - pedidoLembretesDias → pedidoLembretesAtivo **e** Cliente.pedidoLembretesAtivo
   - orcamentoMostrarMateriais → INCLUSO
   - materiaisAoConcluir "padrão" → abaMateriais
   - WhatsApp resposta automática, prazos, alarmes e "atividade esquecida" → Horário comercial

---

#### N. Ninguém lê (só a tela, a API, o schema ou docs citam)

**Configuracao — 19 chaves:**

| Chave | Rótulo na tela |
|---|---|
| clienteEmailObrigatorio | E-mail obrigatório |
| clienteWhatsappObrigatorio | WhatsApp obrigatório |
| clienteTelefoneObrigatorio | Telefone obrigatório |
| clienteCepObrigatorio | CEP obrigatório |
| clienteRtObrigatorio | Responsável técnico obrigatório |
| clienteArtObrigatorio | Número ART obrigatório |
| clienteExigirDocumento | Exigir CPF/CNPJ… (o form exige sempre: cliente-form.tsx:494) |
| osExigirFoto | Exigir foto para concluir OS |
| osPermitirSemContrato | Permitir OS sem contrato vinculado |
| osExigirQuestionario | Exigir questionário preenchido para concluir OS |
| osPermitirEdicaoConcluida | Permitir técnico editar OS após concluída |
| notifEmailAbrirOs | Notificar cliente por e-mail ao abrir OS |
| notifEmailConcluirOs | …e-mail ao concluir OS |
| notifWhatsappAbrirOs | …WhatsApp ao abrir OS |
| notifWhatsappConcluirOs | …WhatsApp ao concluir OS |
| mostrarMapa | Mostrar mapa no cadastro de cliente |
| mostrarDistancia | Mostrar distância da empresa no cadastro de cliente |
| mostrarTecnicoProximo | Mostrar card de técnico mais próximo |
| osExigirAssinatura | sem tela; "SEM USO" S:735 |
| orcamentoMostrarValoresMateriais | sem tela; S:924 |

As 17 primeiras (até mostrarTecnicoProximo) **ainda aparecem na tela** Preferências.

**EmailConfig — 6 chaves:** notifMedicaoGerada, notifLembreteVencimento, notifCobrancaVencida, notifOsAberta, notifContratoAssinatura, diasLembreteVencimento. Todas aparecem na tela E-mail transacional.

**Outros — 4 chaves:**
- IntegracaoInter.pixChave (sem tela)
- DesempenhoConfig.notaBaixaAte ("SEM USO", S:7207)
- TabelaPreco.tipo (D4, saiu da tela)
- CategoriaProduto.comportamento (D3, sem efeito)

Total: 31 chaves mortas, das quais **23 ainda aparecem na tela** (17 em Preferências e 6 no E-mail).

---

#### H. Hardcoded para uma empresa (`grep -rin termofrio app components lib`, sem testes e docs)
Arquivos de código:
- `app/(publico)/calculadora/page.tsx:16` — `process.env.TERMOFRIO_WHATSAPP`
- `app/(publico)/calculadora/page.tsx:18` — `process.env.TERMOFRIO_EMPRESA_ID`
- `app/(auth)/login/page.tsx:34` — "© {anoBR()} Frivo · by Termofrio"
- `components/pwa/splash-screen.tsx:33` — "by Termofrio"
- `components/layout/frivo-logo.tsx:36` — "by Termofrio"
- `components/publico/institucional-rodape.tsx:55` — "© {ano} Frivo · by Termofrio"
- `components/marketing/conteudo.ts:41` — e-mail `contato@termofrioengenharia.com.br`
- `components/marketing/conteudo.ts:224`, `:232`, `:235` — história e fundador "Termofrio Engenharia e Clima", alt da foto
- `lib/leads/criar-lead-site.ts:55`, `:57`, `:60`, `:64`, `:149` — o lead do site vai para o tenant `TERMOFRIO_EMPRESA_ID`. Sem essa env, o lead só é aceito com uma única empresa ativa.
- `lib/leads/criar-lead-site.ts:199` — `TERMOFRIO_EMAIL_NOTIFICACAO`
- `lib/materiais/regras.ts:10` — só um comentário ("Nada aqui é da Termofrio")

Fora de .ts/.tsx (json, css, etc.) não há ocorrências em app, components e lib. Nada disso é configurável por empresa: são env vars e textos fixos.

---

#### T. Telas sem retorno ao salvar / sem editar-excluir-inativar
- **Portal do cliente**: retorno inline "Alterações salvas." por 2,5 s, em vez de toast. `salvar()` usa `try/finally` **sem catch**, então uma falha de rede fica muda. Não há gating `podeEditar`, então quem só visualiza vê os campos editáveis e recebe erro só no PUT.
- **Preferências e Dados da empresa**: dão retorno, mas **17 opções** salvam "com sucesso" sem ter efeito.
- **Envio do relatório, Tela inicial, Horário comercial, Impressão, Ocorrências, Orçamentos, QR, E-mail, Inter, Admissão, Despesas, Comissões, Numeração, WhatsApp, ARTs**: todas com toast.
- **Nenhum CadastroPadrão tem exclusão definitiva** (só inativar/reativar). É o caso de Tipos de OS, Serviços, Produtos, Categorias, Kits, Tabelas, Termos, Etapas com prazo, Motivos de pausa, Tipos de problema, Motivos de urgência, Cargos, Perfis, Usuários, Categorias financeiras, Centros de custo e Modelos de documento. Isso contrasta com as telas que **excluem** de fato: Comissões › Teto, WhatsApp › Modelos, Desempenho › Perfil/Faixa e ISS por município ("Tirar da tabela").
- **Modelos de e-mail**: só editar e ativar/desativar; não cria nem exclui (há "Carregar modelos padrão"). Não tem cartão próprio.
- **Usuários**: não é possível inativar o próprio usuário.
- **Formulários**: tem duplicar e inativar, sem excluir.
- **Implantação**: marca "Não se aplica"; não há o que salvar.
- **Sem tela nenhuma** (não há como editar): appRaioChegadaM, appPrimeiroAcesso, appLocaisExterna, appSituacaoEquipamento, appTipoEquipamentoRegras, TipoOs.fotosAntesMinimo e fotosDepoisMinimo, IntegracaoInter.pixChave.

---

#### X. Texto explicativo solto na tela (fora do (i) `Dica`, `components/ui/dica.tsx`)
O padrão da casa é a `Dica` (:19, "O ÚNICO tooltip do sistema"). Ela entra direto ou pela prop `dica` de FormField, FormSection, ToggleSwitch, ToggleGroup e PageHeader. Mesmo assim, há texto solto por três vias:
- a prop `description` do ToggleSwitch (`toggle-switch.tsx:31`)
- a prop `hint` do FormField (`form-field.tsx:192`)
- parágrafos `<p … text-ink-muted>`

Contagem de `<p>` soltos por arquivo:

| Arquivo | Parágrafos soltos |
|---|---|
| components/desempenho/configuracao-client.tsx | 13 |
| components/financeiro/despesas-campo-view.tsx | 10 |
| cadastros/editores/checklist-tipo.tsx | 8 |
| comissoes-client.tsx | 7 |
| impressao-os-client.tsx | 7 (+ dica de cada seção impressa solta :184) |
| modulos-client.tsx | 6 |
| email-templates-client.tsx | 6 |
| whatsapp-config-client.tsx | 5 |
| exportar-dados-client.tsx | 5 |
| app-colaborador-client.tsx | 4 (marca d'água, aviso do mapa, LGPD :299-302, "Quem define os avisos do app é a empresa." :313) |
| dados-fiscais-client.tsx | 4 |
| editor-tipo-equipamento.tsx | 4 (:163, :348) |
| envio-relatorio-client.tsx | 3 (:85, :90 e o rótulo dos campos) |
| checklist-diario-config.tsx | 3 |
| construtor de formulários | 3 |
| whatsapp-modelos.tsx | 3 |
| editor-usuario.tsx | 3 |
| reajuste-tabela.tsx | 3 |
| demais arquivos | 1–2 cada (horario-comercial :87, tela-inicial :155-158, ocorrencias :154, email-config :131, inter :209-217, iss-municipios :86/:141, numeracao, padronizacao, kits, tabela-preco, etc.) |

**hint/description soltos (props):**
- CC:460 (ISS)
- CNAE "Somente leitura…" (CC:283)
- orcamento-padroes :122, :140
- portal :86
- despesas :148, :149
- admissao :147, :192
- inter :180
- whatsapp-conectar :102
- whatsapp-modelos :108, :124
- whatsapp-preferencias :82
- desempenho :342, :421, :487
- editor-usuario :112
- QR (WhatsApp para contato e Link do site, hints)

Há também explicação **duplicada**: no Envio do relatório (DICA_MODO) e nas Despesas (DICA_QUANDO), o texto é impresso sob cada opção do radio em vez de ir para o (i).

---

#### Contagens
- Cartões no hub: 44 (8+3+6 operacionais; 2+1+1+1 financeiras; 7+5+4+1 conta) + 1 sem cartão (Modelos de e-mail).
- Telas de configuração fora do hub: 5 (App do colaborador, Desempenho, Checklists de veículo, ARTs, categorias de Despesas de campo).
- Linhas de dados nas tabelas: 283 (29 tabelas), incluindo cerca de 24 cadastros e as tabelas de permissões, ninguém-lê e texto solto.
- Colunas do modelo Configuracao: cerca de 116, sendo 11 JSON.
- Chaves mortas: 31 (23 ainda visíveis na tela).
- Chaves vivas sem tela: 7 (5 do app + 2 de fotos mínimas do TipoOs) + 1 morta sem tela (Inter.pixChave).
- Ocorrências de "termofrio" em código: 17 linhas em 8 arquivos.
