import { Fragment, useState, useEffect } from "react";
import Layout from "./components/Layout";
import { ToastProvider } from "./components/Toast";
import { AppProvider, useApp } from "./context/AppContext";
import { StopProvider, useBack, usePhoneBack, useTrail } from "./context/Trail";

import Login from "./screens/Login";
import Onboarding from "./screens/Onboarding";
import Dashboard from "./screens/Dashboard";
import POS from "./screens/POS";
import Products from "./screens/Products";
import CustomerDue from "./screens/CustomerDue";
import Suppliers from "./screens/Suppliers";
import Purchases from "./screens/Purchases";
import Expenses from "./screens/Expenses";
import CashAccounts from "./screens/CashAccounts";
import Reports from "./screens/Reports";
import Inventory from "./screens/Inventory";
import Settings from "./screens/Settings";
import MobileDashboard from "./screens/MobileDashboard";
import MobilePOS from "./screens/MobilePOS";
import Invoice from "./screens/Invoice";
import Customers from "./screens/Customers";
import Employees from "./screens/Employees";
import Notifications from "./screens/Notifications";
import Marketing from "./screens/Marketing";
import DeliveryAggregator from "./screens/DeliveryAggregator";
import FintechBanking from "./screens/FintechBanking";
import Reselling from "./screens/Reselling";
import WebsiteBuilder from "./screens/WebsiteBuilder";
import MonitoringAlerts from "./screens/MonitoringAlerts";
import Messaging from "./screens/Messaging";
import BuyAdvisory from "./screens/BuyAdvisory";
import BusinessAnalytics from "./screens/BusinessAnalytics";
import CustomerStorefront from "./screens/CustomerStorefront";
import StockVelocity from "./screens/StockVelocity";
import WholesaleQuoter from "./screens/WholesaleQuoter";
import VolumeSimulator from "./screens/VolumeSimulator";
import TargetProfit from "./screens/TargetProfit";
import Restaurant from "./screens/Restaurant";
import Jobs from "./screens/Jobs";
import Farm from "./screens/Farm";
import LimitAlertPopup from "./components/LimitAlertPopup";
import PWAInstallPrompt from "./components/PWAInstallPrompt";
import SellPopups from "./components/SellPopups";
import { clearSession, getLastPhone, getSession, isKnownAccount, localGhPhone, rememberAccount, setSession } from "./utils/auth";

type AppState = "login" | "onboarding" | "app";
type Screen =
  | "dashboard" | "sales" | "pos" | "purchases" | "products" | "inventory"
  | "customers" | "suppliers" | "dues" | "expenses" | "cash" | "employees"
  | "reports" | "notifications" | "settings" | "addproduct" | "customerdetail"
  | "profitloss" | "mobile-dashboard" | "mobile-pos" | "invoice"
  | "marketing" | "delivery" | "fintech" | "reselling" | "website" | "alerts"
  | "messages" | "advisory" | "analytics" | "storefront" | "tax"
  | "stockvelocity" | "priceshock" | "volumesimulator" | "targetprofit" | "restaurant" | "jobs" | "farm";

/** Tracks the same breakpoint Layout uses to swap to its mobile chrome (lg). */
function useIsMobile() {
  const query = "(max-width: 1023px)";
  const [isMobile, setIsMobile] = useState(() => window.matchMedia(query).matches);

  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener("change", onChange);
    setIsMobile(mq.matches);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return isMobile;
}

function MainApp() {
  const { lang, setLang, settings } = useApp();
  // Signed in on this device → straight into the app; otherwise phone sign-in first
  const [appState, setAppState] = useState<AppState>(() => (getSession() ? "app" : "login"));
  const [signupPhone, setSignupPhone] = useState("");

  const signIn = (phone: string) => {
    setSession(phone);
    rememberAccount(phone);
    setAppState("app");
  };
  const logout = () => {
    clearSession();
    setAppState("login");
  };
  const isMobile = useIsMobile();
  // Every page opened is a stop on a trail, so "back" returns to where it was opened from, as it was left
  const { here, canGoBack, steps, openPage, openView, goBack, setMoreOpen } = useTrail<Screen>(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const urlScreen = params.get("screen");
      if (urlScreen) return urlScreen as Screen;
    }
    return "dashboard";
  }, "dashboard", isMobile);
  const screenRaw = here.screen;

  // The phone's back button. Signed out there is no way back into the shop's pages
  usePhoneBack(appState === "app" || screenRaw === "storefront" ? steps : 0, goBack);
  useBack(appState === "onboarding" ? 1 : 0, () => setAppState("login"));

  /** `focus`: one customer or supplier the page should open straight away */
  const setScreen = (s: string, focus?: number) => openPage(s as Screen, focus);

  // Every view below gets the limit popup on top (Sell included)
  const renderBody = () => {
  // Direct Customer Storefront Route (bypasses merchant login for external customers)
  if (screenRaw === "storefront") {
    return (
      <CustomerStorefront
        lang={lang}
        onBack={canGoBack ? goBack : () => setScreen("website")}
        previewMode={canGoBack}
      />
    );
  }

  if (appState === "login") {
    return (
      <Login
        lang={lang}
        isKnown={phone => isKnownAccount(phone, settings.phone)}
        initialPhone={getLastPhone()}
        onVerified={phone => {
          if (isKnownAccount(phone, settings.phone)) {
            signIn(phone);
          } else {
            setSignupPhone(phone);
            setAppState("onboarding");
          }
        }}
      />
    );
  }

  if (appState === "onboarding") {
    return (
      <Onboarding
        lang={lang}
        setLang={setLang}
        phone={signupPhone ? localGhPhone(signupPhone) : undefined}
        onComplete={() => {
          if (signupPhone) signIn(signupPhone);
          else setAppState("app");
          setScreen("dashboard");
        }}
      />
    );
  }

  // Full-page mobile / invoice screens (if viewed standalone)
  if (screenRaw === "invoice") {
    return (
      <Layout currentScreen={screenRaw} setScreen={setScreen} onLogout={logout} onBack={goBack} moreOpen={here.moreOpen} setMoreOpen={setMoreOpen}>
        <Invoice key={here.id} lang={lang} setScreen={setScreen} onBack={goBack} />
      </Layout>
    );
  }

  if (screenRaw === "mobile-pos") {
    return (
      <MobilePOS lang={lang} setScreen={setScreen} />
    );
  }

  // On a phone the home screen IS the redesigned mobile home — it carries its
  // own header and bottom nav, so it renders outside Layout rather than
  // doubling up on chrome. Desktop keeps the wide analytics dashboard.
  if (screenRaw === "mobile-dashboard" || (screenRaw === "dashboard" && isMobile)) {
    return (
      <MobileDashboard key={here.id} lang={lang} setScreen={setScreen} moreOpen={here.moreOpen} setMoreOpen={setMoreOpen} />
    );
  }

  const renderScreen = () => {
    switch (screenRaw) {
      case "dashboard":
        return <Dashboard lang={lang} setScreen={setScreen} />;
      case "pos":
      case "sales":
        return (
          <SellPopups>
            <POS lang={lang} setScreen={setScreen} onBack={goBack} />
          </SellPopups>
        );
      case "products":
      case "addproduct":
      case "inventory":
        return <Inventory lang={lang} onBack={goBack} />;
      case "dues":
        return <CustomerDue lang={lang} setScreen={setScreen} onBack={goBack} focusId={here.focus} />;
      case "customerdetail":
        return <CustomerDue lang={lang} showDetail setScreen={setScreen} onBack={goBack} />;
      case "customers":
        return <Customers lang={lang} setScreen={setScreen} onBack={goBack} />;
      case "suppliers":
        return <Suppliers lang={lang} setScreen={setScreen} onBack={goBack} focusId={here.focus} />;
      case "purchases":
        return <Purchases lang={lang} setScreen={setScreen} onBack={goBack} />;
      case "expenses":
        return <Expenses lang={lang} onBack={goBack} />;
      case "cash":
        return <CashAccounts lang={lang} setScreen={setScreen} onBack={goBack} />;
      case "reports":
        return <Reports lang={lang} setScreen={setScreen} onBack={goBack} />;
      case "tax":
        return <Reports lang={lang} showTax setScreen={setScreen} onBack={goBack} />;
      case "profitloss":
        return <Reports lang={lang} showPL setScreen={setScreen} onBack={goBack} />;
      case "settings":
        return <Settings lang={lang} setLang={setLang} onLogout={logout} />;
      case "employees":
        return <Employees lang={lang} onBack={goBack} />;
      case "notifications":
        return <Notifications lang={lang} setScreen={setScreen} />;
      case "marketing":
        return <Marketing lang={lang} setScreen={setScreen} onBack={goBack} />;
      case "delivery":
        return <DeliveryAggregator lang={lang} setScreen={setScreen} onBack={goBack} />;
      case "fintech":
        return <FintechBanking lang={lang} setScreen={setScreen} onBack={goBack} />;
      case "reselling":
        return <Reselling lang={lang} setScreen={setScreen} onBack={goBack} />;
      case "website":
        return <WebsiteBuilder lang={lang} setScreen={setScreen} />;
      case "alerts":
        return <MonitoringAlerts lang={lang} setScreen={setScreen} onBack={goBack} />;
      case "messages":
        return <Messaging lang={lang} setScreen={setScreen} onBack={goBack} />;
      case "advisory":
        return <BuyAdvisory lang={lang} setScreen={setScreen} onBack={goBack} />;
      case "stockvelocity":
        return <StockVelocity lang={lang} setScreen={setScreen} onBack={goBack} />;
      case "priceshock":
        return <WholesaleQuoter lang={lang} setScreen={setScreen} onBack={goBack} />;
      case "volumesimulator":
        return <VolumeSimulator lang={lang} setScreen={setScreen} onBack={goBack} />;
      case "targetprofit":
        return <TargetProfit lang={lang} setScreen={setScreen} onBack={goBack} />;
      case "restaurant":
        return <Restaurant lang={lang} setScreen={setScreen} onBack={goBack} />;
      case "jobs":
        return <Jobs lang={lang} />;
      case "farm":
        return <Farm lang={lang} />;
      case "analytics":
        return <BusinessAnalytics lang={lang} setScreen={setScreen} onBack={goBack} />;
      default:
        return <Dashboard lang={lang} setScreen={setScreen} />;
    }
  };

  return (
    <Layout currentScreen={screenRaw} setScreen={setScreen} onLogout={logout} onBack={goBack} moreOpen={here.moreOpen} setMoreOpen={setMoreOpen}>
      <Fragment key={here.id}>{renderScreen()}</Fragment>
    </Layout>
  );
  };

  return (
    <>
      <StopProvider value={{ kept: here.kept, openView }}>{renderBody()}</StopProvider>
      <ToastProvider lang={lang} />
      {appState === "app" && <LimitAlertPopup setScreen={setScreen} />}
      {appState === "app" && screenRaw !== "storefront" && <PWAInstallPrompt lang={lang} />}
    </>
  );
}

export default function App() {
  return (
    <AppProvider>
      <MainApp />
    </AppProvider>
  );
}
