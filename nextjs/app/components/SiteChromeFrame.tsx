import { AuthProvider, LoginModalProvider } from '@/lib/auth';
import { UserLocationProvider } from '@/lib/map/UserLocationContext';
import BridgeAuth from '@/app/[locale]/(spa)/BridgeAuth';
import BurgerDrawer from './BurgerDrawer';
import SiteNav from './SiteNav';
import PressFeedback from './PressFeedback';
import RemyDock from './buddy/RemyDock';
// Die Wortmarke gehört in die gemeinsame Hülle, damit Layout und Seite sie nur einmal laden.
import './Wordmark.generated.css';

interface ChromeOptions {
  /** Der Seitenfuß. Das Profil hat keinen. */
  footer?: React.ReactNode;
  /** Remys Dock. Die Restaurantseite rendert ihres selbst (mit Spot-Kontext),
   *  das geteilte Deck gar keins. */
  remy?: boolean;
  /** Standort-Kontext. Das geteilte Deck fragt niemanden nach seinem Standort:
   *  der Anlass, dort zu landen, ist ein fremder Link — die erste Handlung
   *  darf kein Systemdialog sein. */
  location?: boolean;
  /** Der Scroll-Container der SPA-Gruppe (`.app-pages`, globals.css). Ab
   *  768px scrollt er statt des Fensters; der Fuß steht dann in ihm. */
  appPages?: boolean;
}

/**
 * Die Hülle jeder Seite: Anmeldung, Navigation, Burger, Fuß, Remy. Was sich
 * zwischen den Layouts unterscheidet, sind die Schalter oben.
 */
export default function SiteChromeFrame({
  children,
  footer,
  remy = true,
  location = true,
  appPages = false,
}: ChromeOptions & { children: React.ReactNode }) {
  const page = (
    <>
      <span id="main-content" tabIndex={-1} />
      {children}
      {footer}
    </>
  );
  const body = (
    <>
      <BridgeAuth />
      <PressFeedback />
      <SiteNav />
      <BurgerDrawer />
      {appPages ? (
        <div className="app-pages" id="appPages">
          {page}
        </div>
      ) : (
        page
      )}
      {remy && <RemyDock />}
    </>
  );
  return (
    <AuthProvider>
      <LoginModalProvider>
        {location ? <UserLocationProvider>{body}</UserLocationProvider> : body}
      </LoginModalProvider>
    </AuthProvider>
  );
}
