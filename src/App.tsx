import { Fragment, useEffect, useState, useSyncExternalStore } from "react";
import Layout from "./components/Layout";
import { ToastProvider, toast } from "./components/Toast";
import { AppProvider, useApp } from "./context/AppContext";
import { StopProvider, useBack, usePhoneBack, useTrail } from "./context/Trail";

import Login from "./screens/Login";
import StaffLogin from "./screens/StaffLogin";
import StaffHome from "./screens/StaffHome";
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
import ShortMoneySheet from "./components/ShortMoneySheet";
import PWAInstallPrompt from "./components/PWAInstallPrompt";
import Shops from "./screens/Shops";
import { clearSession, getLastPhone, getSession, localGhPhone, rememberAccount, setSession } from "./utils/auth";
import { mayOpen, seesShopHome } from "./utils/rights";
import { shopsFor, startShop } from "./utils/shops";
import { RECOVERY_NOTE } from "./utils/cloudWords";
import { newId } from "./utils/ids";
import { isOwnersPhone } from "./sync/cloud";
import { openShop, openShopId, openShopKey, watchOpenShop } from "./utils/shopStore";

type AppState = "login" | "onboarding" | "app";
type Screen =
  | "dashboard" | "sales" | "pos" | "purchases" | "products" | "inventory"
  | "customers" | "suppliers" | "dues" | "expenses" | "cash" | "employees"
  | "reports" | "notifications" | "settings" | "addproduct" | "customerdetail"
  | "profitloss" | "mobile-dashboard" | "mobile-pos" | "invoice"
  | "marketing" | "delivery" | "fintech" | "reselling" | "website" | "alerts"
  | "messages" | "advisory" | "analytics" | "storefront" | "tax"
  | "stockvelocity" | "priceshock" | "volumesimulator" | "targetprofit" | "restaurant" | "jobs" | "farm" | "shops";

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

/** A code the owner showed as a picture opens the app with it in the address: "#link=ABCDEFGH". */
const takeJoinCode = (): string => {
  const code = /^#link=([A-Za-z0-9]{8})$/.exec(window.location.hash)?.[1] || "";
  if (code) window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  return code.toUpperCase();
};

/** Left alone this long, the app asks again who is using it. */
const LOCK_AFTER = 10 * 60_000;

function MainApp() {
  const { lang, setLang, settings, user, lock } = useApp();
  const [joinCode, setJoinCode] = useState(takeJoinCode);
  // Signed in on this device → straight into the app; otherwise phone sign-in first
  const [appState, setAppState] = useState<AppState>(() => (getSession() && !joinCode ? "app" : "login"));
  const [signupPhone, setSignupPhone] = useState("");

  /** Into the shop of this number: the one last open if it is theirs, else the first. */
  const signIn = (phone: string, shop?: string) => {
    const shops = shopsFor(phone);
    const id = shop ?? (shops.find(s => s.id === openShopId()) || shops[0]).id;
    if (!shops.find(s => s.id === id)?.owner) rememberAccount(phone);
    setSession(phone);
    openShop(id);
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
  // All the owner's shops together are for the owner alone
  const opens = (page: string) => !user || (page === "shops" ? user.id === "owner" : mayOpen(page, user.rights));
  // A page this person may not open (from a link, or a button on another page) is Home for them
  const screenRaw: Screen = opens(here.screen) ? here.screen : "dashboard";

  // The phone's back button. Signed out there is no way back into the shop's pages
  usePhoneBack((appState === "app" && user) || screenRaw === "storefront" ? steps : 0, goBack);
  useBack(appState === "onboarding" ? 1 : 0, () => setAppState("login"));

  useEffect(() => {
    if (!settings.staffLogin || !user) return;
    let left = 0;
    const onSwitch = () => {
      if (document.visibilityState === "hidden") left = Date.now();
      else if (left && Date.now() - left > LOCK_AFTER) lock();
    };
    document.addEventListener("visibilitychange", onSwitch);
    return () => document.removeEventListener("visibilitychange", onSwitch);
  }, [settings.staffLogin, user, lock]);

  /** `focus`: one customer, supplier or chat the page should open straight away */
  const setScreen = (s: string, focus?: number) => {
    if (!opens(s)) toast({ type: "info", title: lang === "bn" ? "Wo nni ho kwan" : "Only the owner can open this" });
    else openPage(s as Screen, focus);
  };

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
        isKnown={phone => shopsFor(phone).length > 0}
        initialPhone={getLastPhone()}
        joinCode={joinCode}
        onVerified={phone => {
          setJoinCode("");
          if (shopsFor(phone).length) {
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
        onComplete={(shop, demo) => {
          const told = isOwnersPhone(signupPhone) ? { notifications: [{ ...RECOVERY_NOTE, id: newId(), at: new Date().toISOString(), read: false }] } : {};
          signIn(signupPhone, startShop(shop, signupPhone, demo, told));
        }}
      />
    );
  }

  if (!user) return <StaffLogin lang={lang} onForgot={logout} />;

  if ((screenRaw === "dashboard" || screenRaw === "mobile-dashboard") && !seesShopHome(user.rights)) {
    return (
      <Layout currentScreen="dashboard" setScreen={setScreen} onLogout={logout} onBack={goBack} moreOpen={here.moreOpen} setMoreOpen={setMoreOpen}>
        <StaffHome key={here.id} lang={lang} setScreen={setScreen} />
      </Layout>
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
          <POS lang={lang} setScreen={setScreen} onBack={goBack} />
        );
      case "addproduct":
        return <Inventory lang={lang} onBack={goBack} adding />;
      case "products":
      case "inventory":
        return <Inventory lang={lang} onBack={goBack} />;
      case "dues":
        return <CustomerDue lang={lang} setScreen={setScreen} onBack={goBack} focusId={here.focus} />;
      case "customerdetail":
        return <CustomerDue lang={lang} showDetail setScreen={setScreen} onBack={goBack} />;
      case "customers":
        return <Customers lang={lang} setScreen={setScreen} onBack={goBack} focusId={here.focus} />;
      case "suppliers":
        return <Suppliers lang={lang} setScreen={setScreen} onBack={goBack} focusId={here.focus} />;
      case "purchases":
        return <Purchases lang={lang} setScreen={setScreen} onBack={goBack} focusId={here.focus} />;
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
        return <Settings lang={lang} setLang={setLang} setScreen={setScreen} onLogout={logout} focusId={here.focus} />;
      case "employees":
        return <Employees lang={lang} onBack={goBack} />;
      case "shops":
        return <Shops lang={lang} setScreen={setScreen} />;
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
        return <Messaging lang={lang} setScreen={setScreen} onBack={goBack} focusId={here.focus} />;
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
      {appState === "app" && screenRaw !== "storefront" && user?.rights.includes("reports") && <LimitAlertPopup setScreen={setScreen} />}
      {appState === "app" && <ShortMoneySheet />}
      {appState === "app" && screenRaw !== "storefront" && <PWAInstallPrompt lang={lang} />}
    </>
  );
}

/** Someone else at the phone starts at their own Home, not on the page the last person left open. */
function ForUser() {
  const { user } = useApp();
  return <MainApp key={String(user?.id ?? "")} />;
}

export default function App() {
  // Another shop is another set of records: everything starts over with it
  const shop = useSyncExternalStore(watchOpenShop, openShopKey);
  return (
    <AppProvider key={shop}>
      <ForUser />
    </AppProvider>
  );
}
