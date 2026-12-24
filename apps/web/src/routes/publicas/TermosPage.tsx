import { CONTATO_EMAIL, TERMOS_VERSAO } from "@hercules/shared";
import { PaginaPublica } from "./PaginaPublica.tsx";

const link = "text-acento underline";

export function TermosPage() {
  return (
    <PaginaPublica titulo="Termos de uso">
      <p>Ao criar uma conta no Hércules, você concorda com estes termos. Versão de {TERMOS_VERSAO.split("-").reverse().join("/")}.</p>

      <h2>O que é o Hércules</h2>
      <p>Um app para montar fichas, registrar treinos e gravar corridas, feito por Angelo Luiz de Matos Correa (Corrêa Info), CNPJ 41.828.726/0001-02.</p>

      <h2>Saúde</h2>
      <p>O Hércules não é serviço médico nem substitui um profissional de educação física. As fichas prontas são uma sugestão geral para quem está começando, e não consideram sua condição física.</p>
      <p>Se você tem dor, lesão, problema de saúde, está grávida ou parado há muito tempo, consulte um médico antes. Pare o exercício se sentir dor, tontura ou falta de ar. Na corrida, preste atenção ao trânsito e ao lugar.</p>
      <p>Distância, ritmo e trajeto dependem do GPS do aparelho e podem ter erro.</p>

      <h2>Sua conta</h2>
      <ul>
        <li>É preciso ter 18 anos ou mais.</li>
        <li>Use um e-mail seu e não divida sua senha. Se notar um acesso estranho, troque a senha e fale com a gente.</li>
        <li>Quem cadastrou com e-mail entra com e-mail. Quem cadastrou com o Google entra com o Google.</li>
      </ul>

      <h2>O que não pode</h2>
      <p>Tentar acessar contas ou dados de outras pessoas, sobrecarregar o serviço, copiar o catálogo em massa ou usar o app para algo ilegal. Podemos encerrar contas que façam isso.</p>

      <h2>Conteúdo</h2>
      <p>Os vídeos e as descrições dos exercícios têm licenças próprias, descritas em <a className={link} href="/licencas">Licenças</a>. As fichas, os exercícios e os treinos que você registra são seus.</p>

      <h2>Disponibilidade</h2>
      <p>Fazemos o possível para manter o app no ar e guardar seus dados, mas pode haver falhas e interrupções. Se o serviço for encerrado, avisaremos antes, com tempo para você pedir seus dados.</p>

      <h2>Encerrar a conta</h2>
      <p>Você pode excluir sua conta quando quiser, no app ou em <a className={link} href="/excluir-conta">Excluir conta</a>. A exclusão é imediata e não pode ser desfeita.</p>

      <h2>Privacidade</h2>
      <p>O uso dos seus dados está na <a className={link} href="/privacidade">Política de privacidade</a>.</p>

      <h2>Lei</h2>
      <p>Valem as leis brasileiras, inclusive o Código de Defesa do Consumidor. Nada aqui retira direitos que a lei garante a você.</p>
      <p>Dúvidas: <a className={link} href={`mailto:${CONTATO_EMAIL}`}>{CONTATO_EMAIL}</a>.</p>
    </PaginaPublica>
  );
}
