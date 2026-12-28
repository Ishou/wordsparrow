import { Link } from '@tanstack/react-router';
import { t } from '@/ui/i18n';
import { TextPage, TextSection } from './TextPage';

export function MentionsLegalesScreen() {
  return (
    <TextPage path="/mentions-legales" title={t('v2.mentions.title')} lede={t('v2.mentions.lede')}>
      <TextSection heading={t('v2.mentions.editeur.heading')}>
        <p>
          {t('v2.mentions.editeur.p1.pre')}<strong>ISHO IT</strong>{t('v2.mentions.editeur.p1.mid')}<strong>RCS de Nanterre</strong>{t('v2.mentions.editeur.p1.post')}
        </p>
        <p>
          {t('v2.mentions.editeur.p2.pre')}<strong>Colin Auberger</strong>{t('v2.mentions.editeur.p2.mid')}
          <a href="mailto:contact@wordsparrow.io">
            contact@wordsparrow.io
          </a>
          .
        </p>
      </TextSection>

      <TextSection heading={t('v2.mentions.hebergement.heading')}>
        <p>
          {t('v2.mentions.hebergement.pre')}<strong>Hetzner Online GmbH</strong>{t('v2.mentions.hebergement.mid1')}
          <a href="https://www.hetzner.com" target="_blank" rel="noopener noreferrer">
            hetzner.com
          </a>
          {t('v2.mentions.hebergement.mid2')}<strong>Cloudflare, Inc.</strong>{t('v2.mentions.hebergement.mid3')}
          <a href="https://www.cloudflare.com" target="_blank" rel="noopener noreferrer">
            cloudflare.com
          </a>
          ).
        </p>
      </TextSection>

      <TextSection heading={t('v2.mentions.pi.heading')}>
        <p>{t('v2.mentions.pi.p1')}</p>
        <p>
          <a href="/third-party-licenses.txt">
            {t('v2.mentions.pi.p2.link1')}
          </a>
          {t('v2.mentions.pi.p2.mid')}
          <Link to="/a-propos">
            {t('v2.mentions.pi.p2.link2')}
          </Link>
          {t('v2.mentions.pi.p2.post')}
        </p>
      </TextSection>

      <TextSection heading={t('v2.mentions.donnees.heading')}>
        <p>
          {t('v2.mentions.donnees.pre')}
          <Link to="/confidentialite">
            {t('v2.mentions.donnees.link')}
          </Link>
          .
        </p>
      </TextSection>

      <TextSection heading={t('v2.mentions.mediation.heading')}>
        <p>
          {t('v2.mentions.mediation.pre')}<strong>AME Conso</strong>{t('v2.mentions.mediation.post')}
          <a
           
            href="https://www.mediationconso-ame.com"
            target="_blank"
            rel="noopener noreferrer"
          >
            mediationconso-ame.com
          </a>
          ).
        </p>
      </TextSection>

      <TextSection heading={t('v2.mentions.signaler.heading')}>
        <p>
          {t('v2.mentions.signaler.pre')}
          <a href="mailto:contact@wordsparrow.io">
            contact@wordsparrow.io
          </a>
          .
        </p>
      </TextSection>
    </TextPage>
  );
}
