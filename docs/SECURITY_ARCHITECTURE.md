# Arquitetura de segurança — princípios e guardrails da APE

**Escopo:** princípios obrigatórios de segurança para a plataforma APE.  
**Status:** este documento define controles esperados; não afirma que todos já estejam implementados. A implementação deve ser verificada nas rotas, módulos, modelos, configurações e testes.

## Regras obrigatórias

- Manter segredos somente em variáveis de ambiente ou gerenciador de segredos. O `.env.example` não deve conter valores reais; arquivos de ambiente com segredos não devem ser versionados.
- Não colocar tokens de provedores Pix, credenciais de produção, chaves privadas, cookies, dados pessoais ou dumps no Git.
- Validar no servidor toda entrada, papel, propriedade do registro, preço, saldo, janela de rodada e estado de pagamento. Nunca confiar em valores financeiros calculados pelo navegador.
- Usar transações de banco de dados, restrições de unicidade e idempotência para impedir pagamentos, títulos, participações, comissões, créditos, baixas ou saques duplicados.
- Verificar a autenticidade dos webhooks conforme a documentação do provedor; persistir eventos de forma segura, tolerar reentregas e processar notificações fora de ordem.
- O QR Code de cobrança não comprova pagamento. A confirmação Pix deve ocorrer no servidor, por webhook validado e/ou consulta confiável de status, com reconciliação.
- Manter o estado financeiro como registro auditável. Não corrigir saldo diretamente sem lançamento compensatório rastreável.
- Segregar permissões por papel e propriedade dos dados. Ocultar ou desabilitar controles na interface não substitui autorização no backend.
- Proteger autenticação com hash de senha apropriado, cookies de sessão seguros, proteção contra CSRF quando aplicável, limitação de tentativas e logs sem segredos.
- Auditar alterações administrativas, mudanças de configuração, confirmações de pagamento, ajustes, fechamentos, comissões, cobranças, liberações e saques.
- Usar migrações revisadas, backups verificados e plano de reversão antes de mudanças em ambientes compartilhados.
- Separar desenvolvimento, teste e produção. Validar pagamentos em sandbox antes de considerar qualquer fluxo pronto para produção.
- Não realizar implantação, migração destrutiva ou alteração de serviço de produção sem revisão e autorização explícitas.

## Regras de trabalho do repositório

1. Executar as alterações autorizadas na branch de trabalho registrada em `docs/BRANCH-STATUS.md`.
2. Não assumir que `main` é a branch de desenvolvimento autorizada para esta etapa.
3. Entregar mudanças pequenas, com testes e resumo dos arquivos e impactos.
4. Revisar segurança, compatibilidade e migrações antes de propor merge.
5. Confirmar variáveis e configurações de ambiente sem expor valores secretos.
6. Validar em ambiente não produtivo e manter caminho de reversão.
7. Não fazer merge, release ou deploy sem autorização expressa do responsável pelo projeto.

## Pagamentos e dados financeiros

- **Mercado Pago:** fluxo de recebimento de pagamentos de compras/títulos.
- **Asaas:** fluxo de transferência/saída Pix para pagamento de prêmios, conforme integração aprovada.
- A confirmação de pagamento deve conferir provedor, identificador, valor, moeda, destinatário/conta e estado esperado, sem confiar apenas em parâmetros enviados pelo cliente.
- Pagamentos em dinheiro exigem ação autenticada e autorização adequada no servidor.
- Não implementar pagamento por cartão ou NFC.

## Limite deste documento

Estes princípios são requisitos de segurança e revisão. A presença de uma regra aqui não é evidência de que a funcionalidade esteja concluída. O estado real deve ser reportado com base no código e nos testes da branch validada.

## Carteiras, chaves Pix e transferências Asaas — decisões obrigatórias

- Segregar a carteira de PLAYER (créditos de prêmios digitais) da carteira consolidada de CASHIER (comissões dos produtos). A autorização deve validar papel e titular no servidor; não usar somente o identificador de usuário recebido no corpo.
- Chaves Pix do Vendedor são cadastradas pelo Administrador Geral; chaves Pix do Jogador são cadastradas pelo próprio Jogador autenticado. Armazenar ambas criptografadas com AES-256-GCM e segredo de ambiente STORE_PIX_KEY_ENCRYPTION_KEY; persistir tipo e versão mascarada separadamente. Não expor texto puro em API de consulta, logs, notificações ou auditoria.
- A origem do prêmio deve distinguir participação digital do Jogador e título físico ao portador. A posse legítima do título físico permite resgate sem exigir que o portador seja o comprador cadastrado. Não creditar título físico na carteira do comprador ou Vendedor.
- Reservar **todo o saldo disponível** da carteira do titular em transação serializável e com idempotência antes de chamar o provedor. Saque parcial/valor escolhido pelo cliente não é permitido; o servidor calcula o total elegível pelo ledger, excluindo valores bloqueados e reservas existentes. A chamada externa ocorre fora da transação. Resultado ambíguo mantém reserva para reconciliação; nunca repetir criação de transferência sem pesquisar primeiro a referência externa.
- Só o estado canônico consultado no Asaas pode confirmar PAID ou falha definitiva. Verificar ID, referência externa, valor, operação, destino Pix e vínculo com Withdrawal. Webhook é aviso e deve tolerar repetição e ordenação adversa.
- WITHDRAWAL_PAID não debita saldo novamente. WITHDRAWAL_RELEASE devolve exatamente uma vez reserva de saque definitivamente falho/cancelado. Toda transição terminal deve ser idempotente e auditável.
- Bloqueio de uma hora aplica-se somente a recusa definitiva comprovada de insuficiência de saldo da conta da plataforma; nunca a saldo insuficiente do usuário ou erro ambíguo. Zabbix é canal de alerta e não participa da decisão contábil.
- Notificações de crédito/saque devem ser vinculadas ao usuário autenticado, idempotentes e sem dados Pix em claro.
- Não habilitar produção enquanto testes de concorrência, falha, evento duplicado/fora de ordem, reconciliação e migrations não estiverem aprovados. Não empacotar APK, fazer merge ou deploy sem autorização expressa.


## Provisionamento administrativo de Vendedores

- Somente ADMIN pode criar contas CASHIER e alterar sua chave Pix de destino. Validar sessão, papel e estado da conta no servidor; a interface não é controle de autorização.
- A criação da conta, hash da senha inicial, chave Pix criptografada, tipo, máscara e evento de auditoria devem ser gravados de forma transacional. Exigir troca de senha no primeiro acesso.
- Respostas de consulta e listagem podem expor somente chave mascarada e tipo. Nunca retornar chave em claro ou ciphertext.
- A chave Pix deve ser alterável somente por ação autenticada do ADMIN, com auditoria da máscara anterior/nova e do tipo, sem persistir a chave em texto puro nos metadados.
- O saque do Vendedor utiliza exclusivamente a chave pré-cadastrada; não aceitar chave Pix nem destino alternativo no POST de saque.


## Identidade e sessões do Vendedor — sem lojas

- A conta CASHIER é criada diretamente pelo Administrador Geral e pertence ao usuário Vendedor. Não existe entidade Store/loja, perfil STORE_ADMIN, vínculo storeId ou cadastro de estabelecimento na arquitetura APE.
- O login do Vendedor pode manter sessões simultâneas em várias maquininhas, sem cadastro, pareamento ou identidade individual de dispositivo.
- A autorização e o escopo dos dados devem ser vinculados ao userId autenticado. Vendas, comissão, fechamentos, cobranças, carteira e menu administrativo acompanham o usuário em qualquer maquininha.
- Qualquer maquininha autenticada pode executar as vendas permitidas e apresentar ao Vendedor o menu administrativo/financeiro da própria conta. Uma sessão não pode acessar dados de outro Vendedor.
- Não adicionar dependência de loja/Store/storeId em autenticação, autorização, emissão, fechamento, comissão, cobrança, carteira ou interfaces do Vendedor.
