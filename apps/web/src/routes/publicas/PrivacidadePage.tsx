import { CONTATO_EMAIL, TERMOS_VERSAO } from "@hercules/shared";
import { PaginaPublica } from "./PaginaPublica.tsx";

const contato = <a className="text-acento underline" href={`mailto:${CONTATO_EMAIL}`}>{CONTATO_EMAIL}</a>;

export function PrivacidadePage() {
  return (
    <PaginaPublica titulo="Privacidade">
      <p>Esta política explica quais dados o Hércules guarda, para quê, e como você apaga tudo. Versão de {TERMOS_VERSAO.split("-").reverse().join("/")}.</p>

      <h2>Quem é o responsável</h2>
      <p>Angelo Luiz de Matos Correa (Corrêa Info), CNPJ 41.828.726/0001-02. Contato para qualquer assunto de privacidade: {contato}.</p>

      <h2>O que guardamos</h2>
      <ul>
        <li><strong>Conta:</strong> nome, e-mail e senha (só o resultado de um cálculo, nunca a senha em si). Quem entra com o Google: nome, e-mail e o identificador da conta Google, sem senha.</li>
        <li><strong>Corpo:</strong> peso, altura e objetivo, se você preencher.</li>
        <li><strong>Treino:</strong> fichas, exercícios que você criou, séries, cargas, repetições, datas e horários.</li>
        <li><strong>Corrida:</strong> o trajeto, com localização e horário de cada ponto, distância e duração.</li>
        <li><strong>Aceite:</strong> a data e a versão dos termos que você aceitou.</li>
        <li><strong>Assinatura:</strong> se você assinar, o identificador da compra no Google Play, o plano, o estado e a validade. Não vemos nem guardamos cartão, endereço ou outros dados de pagamento.</li>
        <li><strong>Técnicos:</strong> os acessos abertos e o endereço de internet (IP), usado para conter abuso e investigar falhas. Se você ativar notificações no site, também o endereço de envio que o navegador fornece.</li>
      </ul>

      <h2>Para que usamos</h2>
      <p>Só para o app funcionar: registrar e mostrar seus treinos e corridas, sugerir cargas, liberar o que a assinatura dá, manter você conectado e enviar os códigos que você pede. Não há anúncios e não vendemos seus dados.</p>
      <p>Peso, altura e treinos podem revelar informações de saúde. Por isso pedimos um consentimento separado para eles e para a localização, ao criar a conta. Você pode retirá-lo quando quiser, excluindo a conta.</p>

      <h2>Localização</h2>
      <p>O GPS é usado somente durante uma corrida que você iniciou no app. Enquanto ela dura, a localização continua sendo registrada mesmo com a tela apagada, e o Android mostra um aviso permanente. Ao encerrar ou descartar a corrida, o registro para.</p>

      <h2>Quem mais participa</h2>
      <ul>
        <li><strong>Servidor:</strong> seus dados ficam em um servidor contratado nos Estados Unidos. Isso é uma transferência internacional de dados.</li>
        <li><strong>Google:</strong> entrega os e-mails com códigos, confirma sua identidade, se você escolher entrar com o Google, e fornece a fonte dos títulos, o que revela seu IP a ele. Também guarda cópias de segurança criptografadas, que ele não consegue abrir.</li>
        <li><strong>Google Play:</strong> vende a assinatura e processa o pagamento, segundo a política do próprio Google. Enviamos a ele um código aleatório da sua conta, sem nome nem e-mail, para saber de quem é a compra, e perguntamos de tempos em tempos se ela continua ativa.</li>
        <li><strong>OpenStreetMap:</strong> fornece o mapa das corridas. Ao abrir um mapa, ele recebe seu IP e a região mostrada, sem seu nome nem o trajeto.</li>
      </ul>
      <p>Também entregamos dados quando a lei ou a Justiça obriga.</p>

      <h2>Por quanto tempo</h2>
      <p>Enquanto você tiver a conta. Ao excluí-la, tudo é apagado do servidor na hora. As cópias de segurança somem em até 35 dias. Os registros de acesso (data, hora e IP) ficam guardados por 6 meses, como pede o Marco Civil da Internet, mesmo que você exclua a conta, e depois são apagados. Cadastros não concluídos são apagados em poucas horas.</p>

      <h2>Seus direitos</h2>
      <p>A Lei Geral de Proteção de Dados (LGPD) garante a você confirmar se tratamos seus dados, ver, corrigir, levar para outro serviço, apagar e retirar o consentimento. Peça por {contato}. Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).</p>
      <p>Para apagar tudo, use Mais, Minha conta, Excluir minha conta, ou a página <a className="text-acento underline" href="/excluir-conta">Excluir conta</a>.</p>

      <h2>Idade</h2>
      <p>O Hércules é só para maiores de 18 anos. Se soubermos de uma conta de menor, ela será apagada.</p>

      <h2>Mudanças</h2>
      <p>Se esta política mudar de forma importante, avisaremos no app antes.</p>
    </PaginaPublica>
  );
}
