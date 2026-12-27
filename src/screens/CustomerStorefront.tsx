import { useState, useMemo, useEffect } from "react";
import {
  Search, ShoppingCart, Heart, Star, ShieldCheck, Truck, CreditCard,
  Phone, MessageCircle, X, Plus, Minus, Trash2, ArrowRight, Check,
  CheckCircle, ChevronRight, Share2, Copy, Sparkles, Filter, ExternalLink,
  MapPin, Clock, ArrowLeft, RefreshCw, Smartphone, Monitor, AlertCircle,
  Tag, ChevronDown, Camera, Mic, Home, User, Menu, SlidersHorizontal,
  Package, CheckSquare, Zap, Eye, HelpCircle, Gift, Navigation, Store, Download
} from "lucide-react";
import { useApp, Product, type CourierParcel } from "../context/AppContext";
import { useBack } from "../context/Trail";
import { toast } from "../components/Toast";
import { normalizeGhPhone } from "../utils/auth";
import { isDemoShop } from "../utils/demoTrading";
import { recordTime } from "../utils/erpCalculations";
import { phoneFits } from "../utils/phoneCheck";
import { toWhatsAppNumber } from "../utils/receiptPdf";
import { itemsToSell } from "../utils/resell";
import { wholeLeft } from "../utils/stock";
import { whenText } from "../utils/when";

interface CustomerStorefrontProps {
  lang: "en" | "bn";
  onBack?: () => void;
  previewMode?: boolean;
}

// Robust Product Image Renderer (Handles URLs, Unsplash images, local paths & emojis cleanly)
const renderProductImage = (
  img?: string,
  sizeClass = "text-4xl",
  imgClass = "w-full h-full object-contain p-1 rounded-md"
) => {
  if (!img) return <span className={sizeClass}>📦</span>;
  const isUrl = img.startsWith("http://") || img.startsWith("https://") || img.startsWith("/") || img.startsWith("data:");
  if (isUrl) {
    return (
      <img
        src={img}
        alt="Product"
        className={imgClass}
        loading="lazy"
        onError={(e) => {
          e.currentTarget.style.display = "none";
          if (e.currentTarget.parentElement) {
            e.currentTarget.parentElement.innerHTML = `<span class="${sizeClass}">📦</span>`;
          }
        }}
      />
    );
  }
  return <span className={sizeClass}>{img}</span>;
};

/** How far an order is, by its parcel. */
const ORDER_STATUS: Record<CourierParcel["status"], { en: string; bn: string }> = {
  booked: { en: "Order received", bn: "Wɔagye ntɔdeɛ no" },
  picked_up: { en: "With the courier", bn: "Wɔafa" },
  in_transit: { en: "On the way", bn: "Ɛrekɔ" },
  delivered: { en: "Delivered", bn: "Aduru" },
  returned: { en: "Returned", bn: "Asan aba" },
};

const samePhone = (a: string, b: string) => !!normalizeGhPhone(a) && normalizeGhPhone(a) === normalizeGhPhone(b);

export default function CustomerStorefront({
  lang: initialLang = "bn",
  onBack,
  previewMode = true,
}: CustomerStorefrontProps) {
  const { products: shelf, resellProducts, sales, courierParcels, storefront, settings, placeOnlineOrder, formatTaka, tNum } = useApp();
  const products = useMemo(() => itemsToSell(shelf, resellProducts), [shelf, resellProducts]);
  /** Ratings and promo codes are samples: only the demo shop has them. */
  const demo = isDemoShop(sales);
  const ratings = (id: number) => 45 + ((Math.abs(id) * 17) % 350);
  const showRatings = demo && storefront.showReviews;
  const shopNumber = toWhatsAppNumber(storefront.whatsAppNumber || settings.phone);

  // Local Language
  const [lang, setLang] = useState<"en" | "bn">(initialLang);
  const isBn = lang === "bn";

  // Active bottom tab
  const [activeTab, setActiveTab] = useState<"home" | "you" | "cart" | "menu">("home");

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"featured" | "price-asc" | "price-desc" | "newest">("featured");
  const [inStockOnly, setInStockOnly] = useState(false);

  // Delivery Location
  const [selectedLocation, setSelectedLocation] = useState("Accra, Greater Accra");
  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);

  // Voice/Camera Search simulation modal
  const [isMediaSearchOpen, setIsMediaSearchOpen] = useState<"camera" | "voice" | null>(null);

  // Customer Profile State (Guest by default, registers upon order)
  const [customer, setCustomer] = useState<{
    name: string;
    phone: string;
    address: string;
    area: string;
    isRegistered: boolean;
  }>({
    name: "",
    phone: "",
    address: "",
    area: "Osu / Oxford Street, Accra",
    isRegistered: false,
  });

  // The customer's orders, as the shop has them: by the phone number they gave
  const customerOrders = useMemo(
    () =>
      courierParcels.flatMap(parcel => {
        const sale = samePhone(parcel.customerPhone, customer.phone) ? sales.find(x => x.invoiceNo === parcel.invoiceNo) : undefined;
        return sale ? [{ id: sale.invoiceNo, at: recordTime(sale), status: parcel.status, items: sale.items, total: sale.grandTotal }] : [];
      }),
    [courierParcels, sales, customer.phone]
  );

  // Edit Customer Profile Modal
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [tempProfileName, setTempProfileName] = useState("");
  const [tempProfilePhone, setTempProfilePhone] = useState("");
  const [phoneLookupInput, setPhoneLookupInput] = useState("");

  // The cart: what is in it, at today's price
  const [picked, setPicked] = useState<Array<{ id: number; qty: number }>>([]);
  const cart = picked.flatMap(l => {
    const product = products.find(p => p.id === l.id);
    return product ? [{ product, qty: l.qty }] : [];
  });
  const [couponCode, setCouponCode] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number } | null>(null);

  // Quick View / Product Detail Modal
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);

  // Checkout Modal State
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState<"details" | "success">("details");
  const [checkoutName, setCheckoutName] = useState(customer.name);
  const [checkoutPhone, setCheckoutPhone] = useState(customer.phone);
  const [checkoutAddress, setCheckoutAddress] = useState(customer.address);
  const [checkoutArea, setCheckoutArea] = useState(customer.area || "Osu / Oxford Street, Accra");
  const [paymentMethod, setPaymentMethod] = useState<"cod" | "bkash" | "whatsapp">(storefront.allowCOD ? "cod" : "bkash");
  const [orderId, setOrderId] = useState("");

  // Wishlist state
  const [wishlist, setWishlist] = useState<number[]>([]);

  // What sold best in the last 30 days
  const bestSellers = useMemo(() => {
    const since = Date.now() - 30 * 86_400_000;
    const units = new Map<number, number>();
    sales.forEach(x => {
      if (recordTime(x) >= since) x.items.forEach(i => i.productId !== undefined && units.set(i.productId, (units.get(i.productId) || 0) + i.qty));
    });
    return [...units].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id]) => id);
  }, [sales]);

  const featured = useMemo(() => {
    const chosen = storefront.featuredProductIds.length ? storefront.featuredProductIds : bestSellers;
    const items = chosen.flatMap(id => products.find(p => p.id === id) ?? []);
    return items.length ? items : products.slice(0, 5);
  }, [products, storefront.featuredProductIds, bestSellers]);

  // Categories list extracted from products, each with its round icon
  const categories = useMemo(() => {
    const unique = Array.from(new Set(products.map(p => p.category)));
    return [
      { id: "all", name: "All Items", nameBn: "Nnoɔma Nyinaa", icon: "🛒", bg: "bg-em-50 text-ink" },
      { id: "featured", name: "Featured", nameBn: "Nnoɔma Titiriw", icon: "⭐", bg: "bg-em-50 text-ink" },
      ...unique.map(cat => ({
        id: cat,
        name: cat,
        nameBn: cat === "Grocery" ? "Nnuane & Provisions" : cat === "Dairy" ? "Nufusuo & Dairy" : cat === "Snacks" ? "Biscuits & Snacks" : cat === "Beverages" ? "Nsa & Anonneɛ" : cat === "Personal Care" ? "Ahosiesie Nnoɔma" : cat === "Household" ? "Ofie Nnoɔma" : cat,
        icon: cat === "Grocery" ? "🌾" : cat === "Dairy" ? "🥛" : cat === "Snacks" ? "🍿" : cat === "Beverages" ? "🧃" : cat === "Personal Care" ? "🧴" : "📦",
        bg: cat === "Grocery" ? "bg-em-50 text-ink" : cat === "Dairy" ? "bg-em-50 text-ink" : cat === "Snacks" ? "bg-em-50 text-ink" : "bg-em-50 text-ink"
      }))
    ];
  }, [products]);

  // Filtered & Sorted Products
  const filteredProducts = useMemo(() => {
    return products.filter(p => {
      if (selectedCategory === "featured") return featured.includes(p);
      const matchesCategory = selectedCategory === "all" || p.category === selectedCategory;
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.nameBn && p.nameBn.toLowerCase().includes(q)) ||
        (p.brand && p.brand.toLowerCase().includes(q)) ||
        p.category.toLowerCase().includes(q);
      const matchesStock = !inStockOnly || p.stock > 0;
      return matchesCategory && matchesSearch && matchesStock;
    }).sort((a, b) => {
      if (sortBy === "price-asc") return a.sellPrice - b.sellPrice;
      if (sortBy === "price-desc") return b.sellPrice - a.sellPrice;
      if (sortBy === "newest") return b.id - a.id;
      return 0;
    });
  }, [products, featured, selectedCategory, searchQuery, inStockOnly, sortBy]);

  // Cart operations
  const addToCart = (product: Product, delta = 1) => {
    const had = getCartItemQty(product.id);
    const qty = Math.min(had + delta, wholeLeft(product));
    if (delta > 0 && qty <= had) {
      toast(had > 0 ? { type: "info", title: isBn ? `${had} pɛ na aka` : `Only ${had} left` } : { type: "info", lead: isBn ? product.nameBn || product.name : product.name, title: isBn ? "asa" : "is out of stock" });
      return;
    }
    setPicked(prev => {
      if (qty <= 0) return prev.filter(l => l.id !== product.id);
      return prev.some(l => l.id === product.id) ? prev.map(l => (l.id === product.id ? { ...l, qty } : l)) : [...prev, { id: product.id, qty }];
    });
    if (delta > 0) {
      toast({ type: "success", lead: isBn ? product.nameBn || product.name : product.name, title: isBn ? "wɔde agu kɛntɛn mu" : "added to cart" });
    }
  };

  const removeFromCart = (productId: number) => {
    setPicked(prev => prev.filter(l => l.id !== productId));
  };

  const toggleWishlist = (id: number) => {
    setWishlist(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const getCartItemQty = (id: number) => {
    const item = cart.find(i => i.product.id === id);
    return item ? item.qty : 0;
  };

  // Cart totals
  const subtotal = cart.reduce((sum, item) => sum + item.product.sellPrice * item.qty, 0);
  const totalItemsCount = cart.reduce((sum, item) => sum + item.qty, 0);
  const freeDeliveryThreshold = 150;
  const isFreeDelivery = subtotal >= freeDeliveryThreshold;
  const deliveryFee = subtotal === 0 || isFreeDelivery ? 0 : 15;
  const couponDiscount = appliedCoupon ? Math.min(appliedCoupon.discount, subtotal) : 0;
  const grandTotal = Math.max(0, subtotal + deliveryFee - couponDiscount);

  // Apply Promo Code
  const handleApplyCoupon = () => {
    const clean = couponCode.trim().toUpperCase();
    if (demo && (clean === "SAVE20" || clean === "WELCOME20")) {
      setAppliedCoupon({ code: clean, discount: 20 });
      toast({ type: "success", title: "Promo code · ₵20 off" });
    } else if (demo && (clean === "GHANA40" || clean === "MOMO40")) {
      setAppliedCoupon({ code: clean, discount: 40 });
      toast({ type: "success", title: "Promo code · ₵40 off" });
    } else {
      toast({ type: "error", title: isBn ? "Code no nnyɛ" : "This code is not valid" });
    }
  };

  // Handle Checkout & Order Placement
  const openCheckout = (method?: typeof paymentMethod) => {
    if (customer.name) setCheckoutName(customer.name);
    if (customer.phone) setCheckoutPhone(customer.phone);
    if (customer.address) setCheckoutAddress(customer.address);
    if (method) setPaymentMethod(method);
    setCheckoutStep("details");
    setIsCheckoutOpen(true);
  };

  const handlePlaceOrder = () => {
    if (cart.length === 0) return;
    const name = checkoutName.trim();
    const phone = checkoutPhone.trim();
    const address = checkoutAddress.trim();

    if (!name || !phone || !address) {
      toast({ type: "error", title: isBn ? "Hyɛ nsɛm no mu" : "Add your name, phone and address" });
      return;
    }
    if (!phoneFits(phone, isBn)) return;

    // The shop gets a sale, a parcel to send and word of it
    const sale = placeOnlineOrder({
      customer: name,
      phone,
      address: `${address}, ${checkoutArea}`,
      lines: cart,
      deliveryFee,
      discount: couponDiscount,
      paid: paymentMethod === "bkash",
    });
    setOrderId(sale.invoiceNo);
    setCustomer({ name, phone, address, area: checkoutArea, isRegistered: true });

    if (paymentMethod === "whatsapp") {
      const itemsList = cart.map(i => `• ${i.product.name} (${i.qty}x) = ${formatTaka(i.product.sellPrice * i.qty)}`).join("\n");
      const message = `Hello ${settings.shopName},\nI would like to place an order via your Online Storefront:\n\nOrder: ${sale.invoiceNo}\nCustomer: ${name}\nPhone: ${phone}\nAddress: ${address}, ${checkoutArea}\n\nItems:\n${itemsList}\n\nTotal: ${formatTaka(sale.grandTotal)}`;
      window.open(`https://wa.me/${shopNumber}?text=${encodeURIComponent(message)}`, "_blank", "noopener");
    }

    setPicked([]);
    setAppliedCoupon(null);
    setCouponCode("");
    setCheckoutStep("success");
  };

  const closeCheckout = () => {
    setIsCheckoutOpen(false);
    setCheckoutStep("details");
  };

  // The phone's back button: what is open closes, any other tab goes back to Home
  useBack(activeTab === "home" ? 0 : 1, () => setActiveTab("home"));
  useBack(quickViewProduct ? 1 : 0, () => setQuickViewProduct(null));
  useBack(isLocationModalOpen ? 1 : 0, () => setIsLocationModalOpen(false));
  useBack(isEditProfileOpen ? 1 : 0, () => setIsEditProfileOpen(false));
  useBack(isMediaSearchOpen ? 1 : 0, () => setIsMediaSearchOpen(null));
  useBack(isCheckoutOpen ? 1 : 0, closeCheckout);


  return (
    <div className="own-light min-h-screen bg-white flex flex-col font-sans select-none antialiased text-ink">
      {/* ========================================================================= */}
      {/* MAIN MOBILE WEB CONTAINER                                                 */}
      {/* ========================================================================= */}
      <div className="flex-1 flex justify-center w-full bg-white">
        <div className="w-full max-w-md min-h-screen bg-white flex flex-col shadow-sm relative pb-16">

          {/* ========================================================================= */}
          {/* HEADER (STICKY WITH INTEGRATED TOP-LEFT BACK ARROW)     */}
          {/* ========================================================================= */}
          <header className="bg-gradient-to-r from-em-200 via-em-100 to-em-200 text-ink shadow-xs flex-shrink-0 z-30 sticky top-0">
            {/* Top row: Back arrow, Shop Brand Identity & Search bar */}
            <div className="px-2.5 sm:px-3 pt-2 pb-1.5 flex items-center gap-1.5">
              {/* ALWAYS VISIBLE BACK ARROW BUTTON DIRECTLY IN HEADER */}
              {onBack && (
                <button
                  onClick={onBack}
                  className="w-8 h-8 rounded-lg bg-black/15 hover:bg-black/25 active:bg-black/35 text-ink flex items-center justify-center flex-shrink-0 cursor-pointer shadow-2xs transition-colors"
                  title={isBn ? "San Kɔ Akyi" : "Back to Admin"}
                >
                  <ArrowLeft size={18} />
                </button>
              )}

              {/* Store Name Badge */}
              <div
                onClick={() => setActiveTab("home")}
                className="flex items-center flex-shrink-0 bg-em-950 text-em-300 px-2 py-1.5 rounded-md shadow-xs border border-white/15 cursor-pointer hover:bg-black transition-colors"
                title={settings.shopName}
              >
                <span className="text-xs font-black tracking-tight truncate max-w-[70px] sm:max-w-[100px]">
                  {settings.shopName}
                </span>
              </div>

              {/* Search box with camera & mic */}
              <div className="flex-1 relative min-w-0">
                <div className="flex items-center bg-white rounded-lg shadow-xs border border-nv-300 hover:border-nv-400 focus-within:ring-2 focus-within:ring-em-500 px-2 py-1.5 transition-all">
                  <Search size={15} className="text-ink/65 mr-1.5 flex-shrink-0" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder={
                      isBn
                        ? `Search ${settings.shopName}`
                        : `Search ${settings.shopName}`
                    }
                    className="w-full bg-transparent text-xs text-ink placeholder-gray-500 outline-none font-normal min-w-0"
                  />
                  {searchQuery && (
                    <button onClick={() => setSearchQuery("")} className="text-ink/40 hover:text-ink/75 mr-1">
                      <X size={13} />
                    </button>
                  )}
                  {/* Camera / Scan icon */}
                  <button
                    onClick={() => setIsMediaSearchOpen("camera")}
                    className="p-0.5 text-ink/55 hover:text-ink transition-colors flex-shrink-0"
                    title="Scan image or barcode"
                  >
                    <Camera size={15} />
                  </button>
                  {/* Mic / Alexa icon */}
                  <button
                    onClick={() => setIsMediaSearchOpen("voice")}
                    className="p-0.5 text-ink/55 hover:text-ink transition-colors flex-shrink-0"
                    title="Voice search"
                  >
                    <Mic size={15} />
                  </button>
                </div>
              </div>

              {/* Share Store with native mobile sheet support */}
              <button
                onClick={async () => {
                  const liveCustomerUrl = `${window.location.origin}/?screen=storefront`;
                  if (navigator.share) {
                    try {
                      await navigator.share({
                        title: settings.shopName,
                        text: isBn ? `Tɔ nnoɔma wɔ intanɛte so firi ${settings.shopName}:` : `Shop online from ${settings.shopName}:`,
                        url: liveCustomerUrl,
                      });
                      return;
                    } catch (e) {
                      // user cancelled
                    }
                  }
                  navigator.clipboard.writeText(liveCustomerUrl);
                  toast({ type: "success", title: isBn ? "Wɔakɔpi link no" : "Link copied" });
                }}
                className="w-7 h-7 flex items-center justify-center text-ink hover:text-black flex-shrink-0 cursor-pointer"
                title="Share Store Link"
              >
                <Share2 size={16} />
              </button>
            </div>

            {/* Sub-bar: where to deliver */}
            <div
              onClick={() => setIsLocationModalOpen(true)}
              className="bg-em-100 hover:bg-em-200 px-3 py-1.5 flex items-center justify-between text-xs text-ink cursor-pointer transition-colors border-t border-em-200"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <MapPin size={13} className="text-ink flex-shrink-0" />
                <span className="truncate text-[11px] font-medium">
                  {isBn ? "De kɔ:" : "Deliver to"}{" "}
                  {customer.isRegistered && customer.name ? (
                    <strong className="font-bold">{customer.name.split(" ")[0]} - {selectedLocation}</strong>
                  ) : (
                    <strong className="font-bold">{selectedLocation}</strong>
                  )}
                </span>
                <ChevronDown size={12} className="text-ink/75" />
              </div>

              <div className="flex items-center gap-1 text-[10px] bg-white/70 px-1.5 py-0.5 rounded font-bold text-ink flex-shrink-0">
                <Zap size={10} className="fill-em-500 text-ink" />
                <span>{isBn ? "Dɔnhwerew 45 Express" : "45m Express"}</span>
              </div>
            </div>
          </header>

          {/* ========================================================================= */}
          {/* 4. MAIN SCROLLABLE APP VIEW BODY                                          */}
          {/* ========================================================================= */}
          <main className="flex-1 overflow-y-auto bg-nv-100 scroll-smooth pb-16">
            {/* TAB 1: HOME SCREEN (MAIN SHOPPING FEED) */}
            {activeTab === "home" && (
              <div className="space-y-2.5">
                {/* 4.1 HORIZONTAL CATEGORY STRIP (ROUND BUBBLES) */}
                <div className="bg-white py-3 px-2 shadow-2xs overflow-x-auto scrollbar-none">
                  <div className="flex items-center gap-3 min-w-max px-2">
                    {categories.map(cat => {
                      const isActive = selectedCategory === cat.id;
                      return (
                        <button
                          key={cat.id}
                          onClick={() => setSelectedCategory(cat.id)}
                          className="flex flex-col items-center gap-1 group cursor-pointer"
                        >
                          <div
                            className={`w-14 h-14 rounded-full flex items-center justify-center text-xl shadow-xs transition-all relative ${
                              isActive
                                ? "ring-2 ring-em-500 ring-offset-2 bg-em-50 scale-105"
                                : "bg-nv-100 hover:bg-nv-200"
                            }`}
                          >
                            <span>{cat.icon}</span>
                          </div>
                          <span
                            className={`text-[11px] text-center font-medium max-w-[68px] truncate leading-tight ${
                              isActive ? "text-em-700 font-bold" : "text-ink"
                            }`}
                          >
                            {isBn ? cat.nameBn : cat.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 4.2 HERO PROMO CAROUSEL CARD */}
                <div className="px-2">
                  <div className="bg-gradient-to-r from-em-900 via-em-950 to-em-800 text-white rounded-xl p-4 shadow-sm relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-36 h-36 bg-em-300/15 rounded-full blur-2xl pointer-events-none" />

                    <div className="relative z-10 space-y-1.5">
                      <div className="inline-flex items-center gap-1 bg-em-700 text-white text-[10px] font-black uppercase px-2 py-0.5 rounded">
                        <Tag size={10} />
                        <span>{isBn ? "Intanɛte dukan" : "Online store"}</span>
                      </div>

                      <h2 className="text-base sm:text-lg font-black text-white leading-tight">
                        {(isBn && storefront.heroHeadlineBn) || storefront.heroHeadline || settings.shopName}
                      </h2>

                      <p className="text-[11px] text-em-200 font-medium">
                        {(isBn && storefront.announcementTextBn) || storefront.announcementText || (isBn && storefront.heroSubheadlineBn) || storefront.heroSubheadline}
                      </p>

                      <div className="pt-2 flex items-center gap-2">
                        <button
                          onClick={() => setSelectedCategory("featured")}
                          className="bg-em-300 hover:bg-em-400 text-ink text-xs font-bold px-3.5 py-1.5 rounded-full shadow-xs cursor-pointer"
                        >
                          {isBn ? "Tɔ Nnoɔma Titiriw" : "Shop featured"}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 4.3 FEATURED ITEMS (HORIZONTAL SCROLLER) */}
                <div className="bg-white py-3 px-3 shadow-2xs">
                  <div className="flex items-center justify-between mb-2.5">
                    <div>
                      <h3 className="text-sm font-extrabold text-ink flex items-center gap-1.5">
                        <span className="text-ink">⭐</span>
                        <span>{isBn ? "Nnoɔma Titiriw" : "Featured"}</span>
                      </h3>
                    </div>
                    <button
                      onClick={() => setSelectedCategory("featured")}
                      className="text-xs text-em-700 hover:text-em-700 font-bold cursor-pointer"
                    >
                      {isBn ? "Hwɛ nyinaa >" : "See all >"}
                    </button>
                  </div>

                  <div className="flex items-stretch gap-3 overflow-x-auto pb-2 scrollbar-none">
                    {featured.map(item => (
                      <div
                        key={item.id}
                        className="w-36 flex-shrink-0 bg-white border border-nv-200 rounded-lg p-2.5 flex flex-col justify-between hover:shadow-md transition-shadow relative"
                      >
                        {/* Image Thumbnail */}
                        <div
                          onClick={() => setQuickViewProduct(item)}
                          className="h-24 bg-nv-50 rounded-md flex items-center justify-center text-4xl cursor-pointer mb-2 hover:scale-105 transition-transform overflow-hidden"
                        >
                          {renderProductImage(item.image, "text-4xl")}
                        </div>

                        {/* Title & Price */}
                        <div>
                          <div className="text-[11px] font-semibold text-ink line-clamp-2 leading-tight mb-1">
                            {isBn ? item.nameBn || item.name : item.name}
                          </div>

                          <div className="flex items-baseline gap-1">
                            <span className="text-xs font-bold text-ink">{formatTaka(item.sellPrice)}</span>
                          </div>

                          <div className="text-[9px] text-em-700 font-bold mt-0.5">
                            ✓express Delivery
                          </div>
                        </div>

                        <button
                          onClick={() => addToCart(item, 1)}
                          className="mt-2 w-full bg-em-300 hover:bg-em-400 active:bg-em-400 text-ink text-[11px] font-bold py-1.5 rounded-full border border-em-400 shadow-2xs transition-transform active:scale-95 cursor-pointer"
                        >
                          {isBn ? "Fa Ka Ho" : "Add"}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 4.4 FILTER & SORT BAR */}
                <div className="bg-white px-3 py-2 flex items-center justify-between text-xs border-y border-nv-200">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-ink">
                      {isBn ? `${tNum(filteredProducts.length)} nnoɔma a yɛahunu` : `${filteredProducts.length} Results`}
                    </span>
                    {selectedCategory !== "all" && (
                      <button
                        onClick={() => setSelectedCategory("all")}
                        className="text-[10px] text-em-700 hover:underline"
                      >
                        (Clear filter)
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Sort Selector */}
                    <select
                      value={sortBy}
                      onChange={e => setSortBy(e.target.value as any)}
                      className="bg-nv-100 hover:bg-nv-200 text-ink text-[11px] font-medium py-1 px-2 rounded border border-nv-300 outline-none cursor-pointer"
                    >
                      <option value="featured">{isBn ? "Nea Nnipa Pɛ Pa Ara" : "Featured"}</option>
                      <option value="price-asc">{isBn ? "Boɔ a Ɛba Fam Kane" : "Price: Low to High"}</option>
                      <option value="price-desc">{isBn ? "Boɔ a Ɛkɔ Anim Kane" : "Price: High to Low"}</option>
                      <option value="newest">{isBn ? "Foforɔ" : "Newest"}</option>
                    </select>

                    {/* In Stock toggle */}
                    <button
                      onClick={() => setInStockOnly(!inStockOnly)}
                      className={`px-2 py-1 rounded text-[11px] font-bold border transition-colors cursor-pointer ${
                        inStockOnly
                          ? "bg-em-700 text-white border-em-700"
                          : "bg-white text-ink/75 border-nv-300 hover:bg-nv-50"
                      }`}
                    >
                      {isBn ? "Akorae Wɔ Hɔ" : "In Stock"}
                    </button>
                  </div>
                </div>

                {/* 4.5 MAIN 2-COLUMN PRODUCT FEED */}
                <div className="px-2">
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
                    {filteredProducts.map(product => {
                      const qtyInCart = getCartItemQty(product.id);
                      const isWish = wishlist.includes(product.id);
                      const isBestSeller = bestSellers.includes(product.id);
                      const isStoresChoice = storefront.featuredProductIds.includes(product.id);

                      return (
                        <div
                          key={product.id}
                          className="bg-white rounded-lg border border-nv-200 overflow-hidden flex flex-col justify-between hover:shadow-md transition-shadow relative p-2.5"
                        >
                          {/* Top Badges: Store's Choice / Best Seller */}
                          <div className="flex items-start justify-between gap-1 mb-1 min-h-[22px]">
                            {isStoresChoice ? (
                              <div className="bg-em-900 text-white text-[9px] font-black px-1.5 py-0.5 rounded-xs flex items-center gap-1">
                                <span className="text-em-300">Store's</span>
                                <span>Choice</span>
                              </div>
                            ) : isBestSeller ? (
                              <div className="bg-em-500 text-white text-[9px] font-black px-1.5 py-0.5 rounded-xs">
                                {isBn ? "Ɛtɔn pa ara" : "Best seller"}
                              </div>
                            ) : (
                              <div />
                            )}

                            {/* Wishlist Heart */}
                            <button
                              onClick={() => toggleWishlist(product.id)}
                              className="w-6 h-6 rounded-full flex items-center justify-center text-ink/40 hover:text-ink cursor-pointer"
                              title="Add to Wishlist"
                            >
                              <Heart
                                size={15}
                                className={isWish ? "fill-em-500 text-ink" : "text-ink/40"}
                              />
                            </button>
                          </div>

                          {/* Product Image Box */}
                          <div
                            onClick={() => setQuickViewProduct(product)}
                            className="h-32 bg-nv-50 rounded-md flex items-center justify-center text-5xl relative cursor-pointer group mb-2 overflow-hidden"
                          >
                            {renderProductImage(product.image, "text-5xl group-hover:scale-110 transition-transform duration-200")}
                            {wholeLeft(product) <= 5 && wholeLeft(product) > 0 && (
                              <span className="absolute bottom-1 left-1 bg-em-100 text-ink text-[8px] font-bold px-1 rounded">
                                {isBn ? `${wholeLeft(product)} pɛ na aka` : `Only ${wholeLeft(product)} left`}
                              </span>
                            )}
                          </div>

                          {/* Product Information */}
                          <div className="space-y-1">
                            {/* Brand / Category */}
                            <div className="text-[10px] text-ink/55 uppercase tracking-wider font-semibold truncate">
                              {product.brand || product.category}
                            </div>

                            {/* Product Title */}
                            <h4
                              onClick={() => setQuickViewProduct(product)}
                              className="text-xs font-semibold text-ink line-clamp-2 leading-tight cursor-pointer hover:text-em-700"
                            >
                              {isBn ? product.nameBn || product.name : product.name}
                            </h4>

                            {/* Star rating */}
                            {showRatings && (
                              <div className="flex items-center gap-1 text-[11px]">
                                <div className="flex text-em-600">
                                  {[1, 2, 3, 4, 5].map(n => (
                                    <Star key={n} size={11} className="fill-em-600" />
                                  ))}
                                </div>
                                <span className="text-[10px] text-em-700 font-semibold">({tNum(ratings(product.id))})</span>
                              </div>
                            )}

                            {/* Price Breakdown */}
                            <div className="pt-0.5">
                              <div className="flex items-baseline gap-1 flex-wrap">
                                <span className="text-base font-extrabold text-ink">
                                  {formatTaka(product.sellPrice)}
                                </span>
                              </div>
                            </div>

                            {/* Prime / Express Delivery Badge */}
                            <div className="flex items-center gap-1 text-[10px] text-ink pt-0.5">
                              <span className="text-em-700 font-black italic">✓express</span>
                              <span className="text-ink/65 truncate">{isBn ? "Yɛde bɛbrɛ wo ɔkyena" : "Get it by Tomorrow"}</span>
                            </div>

                            {/* In Stock Tag */}
                            <div className="text-[10px]">
                              {product.stock > 0 ? (
                                <span className="text-em-700 font-bold">{isBn ? "Akorae Wɔ Hɔ" : "In Stock"}</span>
                              ) : (
                                <span className="text-ink font-bold">{isBn ? "Akorae Asa" : "Currently unavailable"}</span>
                              )}
                            </div>
                          </div>

                          {/* Add button or stepper */}
                          <div className="pt-2">
                            {qtyInCart > 0 ? (
                              <div className="flex items-center justify-between bg-nv-100 rounded-full border border-nv-300 p-1">
                                <button
                                  onClick={() => addToCart(product, -1)}
                                  className="w-7 h-7 rounded-full bg-white text-ink/75 hover:bg-nv-200 flex items-center justify-center font-bold shadow-2xs cursor-pointer"
                                >
                                  {qtyInCart === 1 ? <Trash2 size={12} className="text-ink" /> : <Minus size={12} />}
                                </button>
                                <span className="text-xs font-black text-ink">
                                  {tNum(qtyInCart)}
                                </span>
                                <button
                                  onClick={() => addToCart(product, 1)}
                                  className="w-7 h-7 rounded-full bg-em-300 text-black hover:bg-em-400 flex items-center justify-center font-bold shadow-2xs cursor-pointer"
                                >
                                  <Plus size={12} />
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => addToCart(product, 1)}
                                disabled={product.stock <= 0}
                                className={`w-full text-xs font-semibold py-2 px-3 rounded-full shadow-xs transition-transform active:scale-95 flex items-center justify-center gap-1 cursor-pointer ${
                                  product.stock > 0
                                    ? "bg-em-300 hover:bg-em-400 active:bg-em-400 text-ink border border-em-400"
                                    : "bg-nv-200 text-ink/40 border border-nv-300 cursor-not-allowed"
                                }`}
                              >
                                <span>{isBn ? "Fa Gu Kɛntɛn Mu" : "Add to Cart"}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 4.6 TRUST BADGES & VALUE PROPOSITION */}
                <div className="p-3 bg-white mx-2 rounded-xl border border-nv-200 space-y-3 mt-4">
                  <h4 className="text-xs font-bold text-ink uppercase tracking-wider text-center">
                    {isBn ? `Adɛn nti na ɛsɛ sɛ wotɔ nnoɔma wɔ ${settings.shopName}?` : `Why Shop at ${settings.shopName}?`}
                  </h4>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="flex items-center gap-2 p-2 bg-nv-50 rounded-lg">
                      <Truck size={18} className="text-em-700 flex-shrink-0" />
                      <div>
                        <div className="font-bold text-ink">{isBn ? "Delivery Ntɛmntɛm" : "Fast Delivery"}</div>
                        <div className="text-[10px] text-ink/55">{isBn ? "Wɔ simma 45-60 ntam" : "Within 45-60 mins"}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 p-2 bg-nv-50 rounded-lg">
                      <ShieldCheck size={18} className="text-em-700 flex-shrink-0" />
                      <div>
                        <div className="font-bold text-ink">{isBn ? "100% Nnoɔma Pa" : "100% Genuine"}</div>
                        <div className="text-[10px] text-ink/55">{isBn ? "Nnoɔma Pa a Wɔahwɛ Mu" : "Verified Quality"}</div>
                      </div>
                    </div>
                    {storefront.allowCOD && (
                      <div className="flex items-center gap-2 p-2 bg-nv-50 rounded-lg">
                        <CreditCard size={18} className="text-ink flex-shrink-0" />
                        <div>
                          <div className="font-bold text-ink">{isBn ? "Sika Pɔtee Delivery Akyi" : "Cash on Delivery"}</div>
                          <div className="text-[10px] text-ink/55">{isBn ? "Tua sika wɔ wo fie" : "Pay at doorstep"}</div>
                        </div>
                      </div>
                    )}
                    {storefront.showWhatsAppButton && (
                      <div className="flex items-center gap-2 p-2 bg-nv-50 rounded-lg">
                        <MessageCircle size={18} className="text-[#25D366] flex-shrink-0" />
                        <div>
                          <div className="font-bold text-ink">{isBn ? "WhatsApp Nkɔmmɔ" : "WhatsApp Chat"}</div>
                          <div className="text-[10px] text-ink/55">{isBn ? "Mmuaeɛ ntɛm" : "Direct response"}</div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: YOU / ACCOUNT SCREEN (INTELLIGENT GUEST & REGISTERED MODES) */}
            {activeTab === "you" && (
              <div className="p-3 space-y-3">
                {/* 2.1 Customer Profile Header Card */}
                {customer.isRegistered && customer.name ? (
                  // REGISTERED CUSTOMER (Has placed an order or entered name)
                  <div className="bg-gradient-to-r from-em-200 to-em-200 p-4 rounded-xl shadow-xs flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-full bg-em-950 text-em-300 text-xl font-black flex items-center justify-center border border-white/30">
                        {customer.name.slice(0, 1).toUpperCase()}
                      </div>
                      <div>
                        <div className="text-[11px] text-ink font-semibold">{isBn ? "Akwaaba," : "Hello,"}</div>
                        <div className="text-base font-extrabold text-ink leading-tight">{customer.name}</div>
                        <div className="text-[11px] text-ink/75 font-mono mt-0.5">{customer.phone}</div>
                      </div>
                    </div>

                    <button
                      onClick={() => {
                        setTempProfileName(customer.name);
                        setTempProfilePhone(customer.phone);
                        setIsEditProfileOpen(true);
                      }}
                      className="text-xs font-bold text-em-700 bg-white/80 hover:bg-white px-2.5 py-1 rounded-md shadow-2xs cursor-pointer"
                    >
                      {isBn ? "Sesa" : "Edit"}
                    </button>
                  </div>
                ) : (
                  // GUEST SHOPPER BANNER (Zero signup barrier)
                  <div className="bg-gradient-to-r from-em-200 to-em-200 p-4 rounded-xl shadow-xs space-y-2">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-full bg-white text-em-700 text-xl font-bold flex items-center justify-center shadow-xs flex-shrink-0">
                        <User size={24} />
                      </div>
                      <div>
                        <div className="inline-block bg-em-800 text-white text-[9px] font-extrabold px-1.5 py-0.2 rounded uppercase">
                          {isBn ? "Otɔfoɔ a Ɔbaa Kwa" : "Guest Shopper"}
                        </div>
                        <h3 className="text-base font-extrabold text-ink leading-tight">
                          {isBn ? "Akwaaba, Yɛn Otɔfoɔ Pa! 👋" : "Welcome, Guest Customer! 👋"}
                        </h3>
                        <p className="text-[11px] text-ink font-medium leading-snug">
                          {isBn
                            ? "Password anaa sign-up biara nni ho. Tɔ nnoɔma ntɛm pa ara."
                            : "Shop directly without passwords or signup forms."}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* 2.2 4 Quick Action Cards */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => {
                      if (customerOrders.length > 0) {
                        toast({
                          type: "info",
                          title: isBn ? `Ntɔdeɛ ${customerOrders.length} rekɔ so` : `${customerOrders.length} ${customerOrders.length === 1 ? "order" : "orders"} in progress`,
                        });
                      } else {
                        toast({ type: "info", title: isBn ? "Ntɔdeɛ biara nni hɔ seesei" : "No orders yet" });
                      }
                    }}
                    className="p-3 bg-white rounded-lg border border-nv-200 text-left hover:border-nv-400 transition-colors shadow-2xs cursor-pointer"
                  >
                    <div className="text-xs font-extrabold text-ink">{isBn ? "Wo Ntɔdeɛ Nyinaa" : "Your Orders"}</div>
                    <div className="text-[10px] text-ink/55 mt-0.5">
                      {customerOrders.length > 0
                        ? (isBn ? `${customerOrders.length} ntɔdeɛ a ɛrekɔ so` : `${customerOrders.length} active orders`)
                        : (isBn ? "Ntɔdeɛ biara nni hɔ" : "No orders placed yet")}
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      toast({
                        type: "info",
                        title: isBn ? `Nnoɔma a wɔakora so: ${wishlist.length}` : `${wishlist.length} saved ${wishlist.length === 1 ? "item" : "items"}`,
                      });
                    }}
                    className="p-3 bg-white rounded-lg border border-nv-200 text-left hover:border-nv-400 transition-colors shadow-2xs cursor-pointer"
                  >
                    <div className="text-xs font-extrabold text-ink">{isBn ? "Nnoɔma a Wopɛ" : "Your Wishlist"}</div>
                    <div className="text-[10px] text-ink/55 mt-0.5">{wishlist.length} {isBn ? "nnoɔma a wɔakora so" : "saved items"}</div>
                  </button>

                  <button
                    onClick={() => setIsLocationModalOpen(true)}
                    className="p-3 bg-white rounded-lg border border-nv-200 text-left hover:border-nv-400 transition-colors shadow-2xs cursor-pointer"
                  >
                    <div className="text-xs font-extrabold text-ink">{isBn ? "Delivery Beaeɛ" : "Delivery Area"}</div>
                    <div className="text-[10px] text-ink/55 mt-0.5 truncate">{selectedLocation}</div>
                  </button>

                  <button
                    onClick={() => {
                      window.open(`https://wa.me/${shopNumber}?text=${encodeURIComponent(`Hello ${settings.shopName}, I have a question about shopping online!`)}`, "_blank", "noopener");
                    }}
                    className="p-3 bg-white rounded-lg border border-nv-200 text-left hover:border-nv-400 transition-colors shadow-2xs cursor-pointer"
                  >
                    <div className="text-xs font-extrabold text-em-700 flex items-center gap-1">
                      <MessageCircle size={13} />
                      <span>{isBn ? "Otɔfoɔ Nhwɛsoɔ" : "Customer Care"}</span>
                    </div>
                    <div className="text-[10px] text-ink/55 mt-0.5">{isBn ? "WhatsApp Mmoa Pɔtee" : "Direct WhatsApp Help"}</div>
                  </button>
                </div>

                {/* 2.3 Order History Section */}
                <div className="bg-white p-3.5 rounded-xl border border-nv-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-extrabold text-ink flex items-center gap-1.5">
                      <Package size={14} className="text-em-700" />
                      <span>{isBn ? "Wo Ntɔdeɛ Nyinaa" : "Your Orders"}</span>
                    </h4>
                    {customerOrders.length > 0 && (
                      <span className="text-[10px] text-em-700 font-bold bg-em-50 px-2 py-0.5 rounded-full">
                        {tNum(customerOrders.length)} {isBn ? "Ntɔdeɛ Nyinaa" : "Orders"}
                      </span>
                    )}
                  </div>

                  {customerOrders.length > 0 ? (
                    // Customer's ACTUAL orders
                    <div className="space-y-2.5">
                      {customerOrders.map(order => (
                        <div
                          key={order.id}
                          className="p-3 bg-nv-50 rounded-xl border border-nv-200 space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <div className="font-extrabold text-xs text-ink">
                              #{order.id}
                            </div>
                            <span className="text-[10px] text-ink/55 font-mono">
                              {whenText(order.at, isBn)}
                            </span>
                          </div>

                          {/* Live Status Indicator */}
                          <div className="flex items-center gap-1.5 text-xs text-em-700 font-bold bg-em-50/70 p-2 rounded-lg border border-em-200">
                            <span className="w-2 h-2 rounded-full bg-em-600" />
                            <span>{isBn ? ORDER_STATUS[order.status].bn : ORDER_STATUS[order.status].en}</span>
                          </div>

                          {/* Item summary */}
                          <div className="text-xs text-ink/65 space-y-1 pt-1">
                            {order.items.map((item, idx) => (
                              <div key={idx} className="flex justify-between items-center text-[11px]">
                                <span className="truncate max-w-[200px] flex items-center gap-1">
                                  {renderProductImage(item.productId === undefined ? "🚚" : products.find(p => p.id === item.productId)?.image, "text-xs", "w-4 h-4 object-contain inline-block")} {item.name} × {tNum(item.qty)}
                                </span>
                                <span className="font-bold text-ink">
                                  {formatTaka(item.price * item.qty)}
                                </span>
                              </div>
                            ))}
                          </div>

                          <div className="flex items-center justify-between pt-2 border-t border-nv-200">
                            <div className="text-xs font-bold text-ink/75">
                              {isBn ? "Akatua Nyinaa:" : "Total:"}{" "}
                              <span className="text-sm font-black text-ink">{formatTaka(order.total)}</span>
                            </div>

                            <button
                              onClick={() => {
                                // Re-add items
                                order.items.forEach(i => {
                                  const prod = products.find(p => p.id === i.productId);
                                  if (prod) addToCart(prod, i.qty);
                                });
                                setActiveTab("cart");
                              }}
                              className="bg-em-300 hover:bg-em-400 text-ink text-[11px] font-bold px-3 py-1 rounded-full border border-em-400 shadow-2xs"
                            >
                              {isBn ? "San Tɔ Bio" : "Buy Again"}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    // EMPTY ORDERS STATE FOR GUEST
                    <div className="p-4 text-center space-y-2 bg-nv-50 rounded-xl border border-dashed border-nv-300">
                      <div className="text-3xl">📦</div>
                      <div className="text-xs font-bold text-ink">
                        {isBn ? "Ntɔdeɛ biara nni hɔ" : "No orders placed yet"}
                      </div>
                      <p className="text-[11px] text-ink/55 max-w-xs mx-auto">
                        {isBn
                          ? "Fa nnoɔma gu wo kɛntɛn mu na hyɛ ntɔdeɛ aseɛ. Wonhia akawnt biara!"
                          : "Add items to your cart and place an order. No account needed!"}
                      </p>
                      <button
                        onClick={() => setActiveTab("home")}
                        className="mt-1 bg-em-300 hover:bg-em-400 text-ink text-xs font-bold px-4 py-1.5 rounded-full border border-em-400 shadow-2xs cursor-pointer"
                      >
                        {isBn ? "Firi Aseɛ Tɔ Nnoɔma" : "Start Shopping"}
                      </button>
                    </div>
                  )}
                </div>

                {/* 2.4 Track Previous Order with Phone (Guest Convenience) */}
                {!customer.isRegistered && (
                  <div className="bg-white p-3.5 rounded-xl border border-nv-200 space-y-2">
                    <h4 className="text-xs font-extrabold text-ink">
                      {isBn ? "Woahyehyɛ ntɔdeɛ dedaw? Hwɛ gyinabea" : "Already placed an order? Track it"}
                    </h4>
                    <p className="text-[11px] text-ink/55">
                      {isBn
                        ? "Twerɛ wo fon nɔma sɛdeɛ wobɛhunu wo ntɔdeɛ gyinabea:"
                        : "Enter your phone number to look up past order status:"}
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="tel"
                        value={phoneLookupInput}
                        onChange={e => setPhoneLookupInput(e.target.value)}
                        placeholder="024 123 4567"
                        className="flex-1 text-xs p-2 rounded-lg border border-nv-300 outline-none font-mono"
                      />
                      <button
                        onClick={() => {
                          if (!phoneFits(phoneLookupInput, isBn)) return;
                          const known = courierParcels.some(p => samePhone(p.customerPhone, phoneLookupInput) && sales.some(x => x.invoiceNo === p.invoiceNo));
                          if (known) setCustomer(c => ({ ...c, phone: phoneLookupInput.trim() }));
                          toast(
                            known
                              ? { type: "success", title: isBn ? "Yɛanya ntɔdeɛ no" : "Order found" }
                              : { type: "info", title: isBn ? "Ntɔdeɛ biara nni nɔma yi so" : "No order with this number" }
                          );
                        }}
                        className="bg-em-300 hover:bg-em-400 text-ink text-xs font-bold px-3 py-2 rounded-lg border border-em-400"
                      >
                        {isBn ? "Hwɛ Gyinabea" : "Track"}
                      </button>
                    </div>
                  </div>
                )}

                {/* 2.5 Merchant Store Details Card */}
                <div className="bg-white p-3.5 rounded-xl border border-nv-200 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-ink">
                    <Store size={15} className="text-em-700" />
                    <span>{isBn ? "Dukan No Ho Nsɛm" : "About the Store"}</span>
                  </div>
                  <div className="text-xs text-ink/65 leading-relaxed">
                    <p className="font-bold text-ink">{settings.shopName}</p>
                    <p>{settings.address}</p>
                    <p className="font-mono text-[11px] mt-1 text-em-700 font-bold">
                      📞 {settings.phone || storefront.whatsAppNumber}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: CART SCREEN */}
            {activeTab === "cart" && (
              <div className="p-3 space-y-3">
                {/* Subtotal & Proceed to Buy Sticky Block */}
                <div className="bg-white p-4 rounded-xl border border-nv-200 shadow-xs space-y-3">
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm text-ink/75">
                      {isBn ? `Nyinaa Nketewa (Nnoɔma ${totalItemsCount}):` : `Subtotal (${totalItemsCount} ${totalItemsCount === 1 ? "item" : "items"}):`}
                    </span>
                    <span className="text-xl font-black text-ink">
                      {formatTaka(subtotal)}
                    </span>
                  </div>

                  {/* Free Delivery Bar */}
                  {isFreeDelivery ? (
                    <div className="flex items-center gap-1.5 text-xs text-em-700 font-bold bg-em-50 p-2 rounded-lg border border-em-200">
                      <CheckCircle size={14} />
                      <span>{isBn ? "Wo ntɔdeɛ no anya FREE Delivery!" : "Your order qualifies for FREE Delivery!"}</span>
                    </div>
                  ) : (
                    <div className="space-y-1 bg-em-50 p-2.5 rounded-lg border border-em-200 text-xs text-ink">
                      <div className="flex justify-between font-bold text-[11px]">
                        <span>{isBn ? "Fa bi ka ho na wo nsa aka FREE delivery" : "Add more for FREE delivery"}</span>
                        <span>{formatTaka(freeDeliveryThreshold - subtotal)}</span>
                      </div>
                      <div className="w-full bg-em-200 h-2 rounded-full overflow-hidden">
                        <div
                          className="bg-em-500 h-full transition-all duration-300"
                          style={{ width: `${Math.min(100, (subtotal / freeDeliveryThreshold) * 100)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Proceed to buy */}
                  <button
                    onClick={() => openCheckout()}
                    disabled={cart.length === 0}
                    className={`w-full py-3 rounded-full font-bold text-sm shadow-xs transition-transform active:scale-95 cursor-pointer flex items-center justify-center gap-2 ${
                      cart.length > 0
                        ? "bg-em-300 hover:bg-em-400 active:bg-em-400 text-ink border border-em-400"
                        : "bg-nv-200 text-ink/40 border border-nv-300 cursor-not-allowed"
                    }`}
                  >
                    <span>{isBn ? `Tua Ka Seesei (nnoɔma ${tNum(totalItemsCount)})` : `Proceed to Buy (${totalItemsCount} ${totalItemsCount === 1 ? "item" : "items"})`}</span>
                    <ArrowRight size={15} />
                  </button>

                  {/* WhatsApp Quick Order Direct Button */}
                  {storefront.showWhatsAppButton && (
                    <button
                      onClick={() => openCheckout("whatsapp")}
                      disabled={cart.length === 0}
                      className="w-full py-2.5 bg-[#25D366] hover:bg-[#20bd5a] text-white rounded-full font-bold text-xs shadow-xs transition-transform active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <MessageCircle size={15} />
                      <span>{isBn ? "Fa 1-Tap Tɔ wɔ WhatsApp So" : "Order via WhatsApp with 1 Tap"}</span>
                    </button>
                  )}
                </div>

                {/* Promo Code Input Card */}
                <div className="bg-white p-3 rounded-xl border border-nv-200 flex items-center gap-2">
                  <Tag size={15} className="text-ink" />
                  <input
                    type="text"
                    value={couponCode}
                    onChange={e => setCouponCode(e.target.value)}
                    placeholder="Promo code"
                    className="flex-1 text-xs uppercase font-mono text-ink outline-none"
                  />
                  <button
                    onClick={handleApplyCoupon}
                    className="bg-nv-100 hover:bg-nv-200 text-ink text-xs font-bold px-3 py-1.5 rounded-md border border-nv-300 cursor-pointer"
                  >
                    {isBn ? "Fa Yɛ Adwuma" : "Apply"}
                  </button>
                </div>

                {/* Cart Items List */}
                <div className="space-y-2">
                  {cart.length === 0 ? (
                    <div className="bg-white p-8 rounded-xl text-center space-y-3 border border-nv-200">
                      <div className="text-4xl">🛒</div>
                      <div className="font-extrabold text-sm text-ink">
                        {isBn ? "Wo Kɛntɛn da mpan" : "Your cart is empty"}
                      </div>
                      <p className="text-xs text-ink/55">
                        {isBn ? "Fa nnoɔma gu wo kɛntɛn mu." : "Add something from the shop."}
                      </p>
                      <button
                        onClick={() => setActiveTab("home")}
                        className="bg-em-300 hover:bg-em-400 text-ink font-bold text-xs px-4 py-2 rounded-full border border-em-400"
                      >
                        {isBn ? "Toa Ntɔdeɛ So" : "Continue Shopping"}
                      </button>
                    </div>
                  ) : (
                    cart.map(({ product, qty }) => (
                      <div
                        key={product.id}
                        className="bg-white p-3 rounded-xl border border-nv-200 flex gap-3 relative shadow-2xs"
                      >
                        {/* Thumbnail */}
                        <div className="w-20 h-20 bg-nv-50 rounded-lg border border-nv-200 flex items-center justify-center text-3xl flex-shrink-0 overflow-hidden">
                          {renderProductImage(product.image, "text-3xl")}
                        </div>

                        {/* Details */}
                        <div className="flex-1 min-w-0 space-y-1">
                          <h4 className="text-xs font-bold text-ink line-clamp-2 leading-tight">
                            {isBn ? product.nameBn || product.name : product.name}
                          </h4>

                          <div className="text-sm font-extrabold text-ink">
                            {formatTaka(product.sellPrice)}
                          </div>

                          <div className="text-[10px] text-em-700 font-bold">
                            {isBn ? "Akorae Wɔ Hɔ" : "In Stock"}
                          </div>

                          <div className="text-[10px] text-ink/55">
                            Eligible for FREE Shipping
                          </div>

                          {/* Stepper + Delete Action Row */}
                          <div className="pt-2 flex items-center gap-3 flex-wrap">
                            <div className="flex items-center bg-nv-100 rounded-lg border border-nv-300 p-0.5">
                              <button
                                onClick={() => addToCart(product, -1)}
                                className="w-6 h-6 rounded bg-white text-ink/75 hover:bg-nv-200 flex items-center justify-center font-bold text-xs"
                              >
                                {qty === 1 ? <Trash2 size={12} className="text-ink" /> : <Minus size={12} />}
                              </button>
                              <span className="w-7 text-center font-bold text-xs text-ink">
                                {tNum(qty)}
                              </span>
                              <button
                                onClick={() => addToCart(product, 1)}
                                className="w-6 h-6 rounded bg-white text-ink/75 hover:bg-nv-200 flex items-center justify-center font-bold text-xs"
                              >
                                <Plus size={12} />
                              </button>
                            </div>

                            <button
                              onClick={() => removeFromCart(product.id)}
                              className="text-xs text-em-700 hover:underline font-medium"
                            >
                              {isBn ? "Pepa" : "Delete"}
                            </button>

                            <button
                              onClick={() => {
                                toggleWishlist(product.id);
                                removeFromCart(product.id);
                                toast({ type: "success", title: isBn ? "Wɔakora so ma akyire" : "Saved for later" });
                              }}
                              className="text-xs text-em-700 hover:underline font-medium"
                            >
                              {isBn ? "Kora so ma akyire" : "Save for later"}
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: MENU SCREEN (FULL DEPARTMENT MENU) */}
            {activeTab === "menu" && (
              <div className="p-3 space-y-3">
                {/* Menu Header Card */}
                <div className="bg-white p-3.5 rounded-xl border border-nv-200 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-lg bg-em-900 text-em-300 font-bold flex items-center justify-center text-sm">
                      🛍️
                    </div>
                    <div>
                      <div className="text-xs font-bold text-ink">{settings.shopName} Menu</div>
                      <div className="text-[10px] text-ink/55">{isBn ? "Hwɛ dukan no nkyekyɛmu nyinaa" : "Explore all store sections"}</div>
                    </div>
                  </div>
                  <button
                    onClick={() => setLang(l => (l === "bn" ? "en" : "bn"))}
                    className="text-xs font-bold bg-nv-100 hover:bg-nv-200 px-2 py-1 rounded"
                  >
                    🌐 {isBn ? "English" : "Twi (Akan)"}
                  </button>
                </div>

                {/* Explore Departments Grid */}
                <div className="bg-white p-3.5 rounded-xl border border-nv-200 space-y-2">
                  <h4 className="text-xs font-extrabold text-ink uppercase tracking-wider">{isBn ? "Tɔ Nnoɔma Sɛdeɛ Kuw Teɛ" : "Shop by Category"}</h4>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {categories.filter(c => c.id !== "all").map(cat => (
                      <button
                        key={cat.id}
                        onClick={() => {
                          setSelectedCategory(cat.id);
                          setActiveTab("home");
                        }}
                        className="p-2.5 rounded-lg border border-nv-200 hover:border-em-500 bg-nv-50 hover:bg-white text-left transition-all flex items-center gap-2 cursor-pointer"
                      >
                        <span className="text-xl">{cat.icon}</span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-ink truncate">{isBn ? cat.nameBn : cat.name}</div>
                          <div className="text-[9px] text-ink/55">Shop Now →</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Customer Service & Merchant Help */}
                <div className="bg-white p-3.5 rounded-xl border border-nv-200 space-y-2">
                  <h4 className="text-xs font-extrabold text-ink uppercase tracking-wider">{isBn ? "Atɔfoɔ Som & Mmoa" : "Customer Service & Help"}</h4>
                  <div className="divide-y divide-nv-100 text-xs">
                    <button
                      onClick={() => {
                        window.open(`https://wa.me/${shopNumber}`, "_blank", "noopener");
                      }}
                      className="w-full py-2.5 flex items-center justify-between text-ink hover:text-em-700 font-medium"
                    >
                      <span className="flex items-center gap-2">
                        <MessageCircle size={14} className="text-em-600" />
                        <span>{isBn ? "WhatsApp Mmoa Seesei" : "Live WhatsApp Support"}</span>
                      </span>
                      <ChevronRight size={14} className="text-ink/40" />
                    </button>

                    <button
                      onClick={() => {
                        window.open(`tel:${settings.phone || storefront.whatsAppNumber}`);
                      }}
                      className="w-full py-2.5 flex items-center justify-between text-ink hover:text-em-700 font-medium"
                    >
                      <span className="flex items-center gap-2">
                        <Phone size={14} className="text-em-700" />
                        <span>{isBn ? "Frɛ Dukan Fon So" : "Call Store Hotline"}</span>
                      </span>
                      <ChevronRight size={14} className="text-ink/40" />
                    </button>

                    <button
                      onClick={() => {
                        toast({ type: "info", title: isBn ? "Gye foforɔ wɔ delivery bere mu" : "Return or swap on delivery" });
                      }}
                      className="w-full py-2.5 flex items-center justify-between text-ink hover:text-em-700 font-medium"
                    >
                      <span className="flex items-center gap-2">
                        <ShieldCheck size={14} className="text-em-700" />
                        <span>{isBn ? "Sanba & Bɔhyɛ" : "Returns & Guarantees"}</span>
                      </span>
                      <ChevronRight size={14} className="text-ink/40" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </main>

          {/* ========================================================================= */}
          {/* 5. BOTTOM 4-TAB NAVIGATION BAR                          */}
          {/* ========================================================================= */}
          <nav className="fixed bottom-0 max-w-md w-full bg-white border-t border-nv-300 py-1.5 px-3 flex items-center justify-around z-40 shadow-lg select-none">
            {/* Tab 1: Home */}
            <button
              onClick={() => setActiveTab("home")}
              className={`flex flex-col items-center gap-0.5 cursor-pointer flex-1 py-1 transition-colors relative ${
                activeTab === "home" ? "text-em-700 font-black" : "text-ink/65 hover:text-black"
              }`}
            >
              {activeTab === "home" && (
                <span className="absolute -top-1.5 w-8 h-1 bg-em-700 rounded-full" />
              )}
              <Home size={20} className={activeTab === "home" ? "stroke-[2.5]" : "stroke-[1.8]"} />
              <span className="text-[10px] tracking-tight">{isBn ? "Fie (Home)" : "Home"}</span>
            </button>

            {/* Tab 2: You / Profile */}
            <button
              onClick={() => setActiveTab("you")}
              className={`flex flex-col items-center gap-0.5 cursor-pointer flex-1 py-1 transition-colors relative ${
                activeTab === "you" ? "text-em-700 font-black" : "text-ink/65 hover:text-black"
              }`}
            >
              {activeTab === "you" && (
                <span className="absolute -top-1.5 w-8 h-1 bg-em-700 rounded-full" />
              )}
              <User size={20} className={activeTab === "you" ? "stroke-[2.5]" : "stroke-[1.8]"} />
              <span className="text-[10px] tracking-tight">{isBn ? "Wo" : "You"}</span>
            </button>

            {/* Tab 3: Cart with Yellow Badge */}
            <button
              onClick={() => setActiveTab("cart")}
              className={`flex flex-col items-center gap-0.5 cursor-pointer flex-1 py-1 transition-colors relative ${
                activeTab === "cart" ? "text-em-700 font-black" : "text-ink/65 hover:text-black"
              }`}
            >
              {activeTab === "cart" && (
                <span className="absolute -top-1.5 w-8 h-1 bg-em-700 rounded-full" />
              )}
              <div className="relative">
                <ShoppingCart size={20} className={activeTab === "cart" ? "stroke-[2.5]" : "stroke-[1.8]"} />
                {totalItemsCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 bg-em-500 text-black text-[9px] font-black w-4 h-4 rounded-full flex items-center justify-center shadow-xs border border-white">
                    {tNum(totalItemsCount)}
                  </span>
                )}
              </div>
              <span className="text-[10px] tracking-tight">{isBn ? "Kɛntɛn" : "Cart"}</span>
            </button>

            {/* Tab 4: Menu */}
            <button
              onClick={() => setActiveTab("menu")}
              className={`flex flex-col items-center gap-0.5 cursor-pointer flex-1 py-1 transition-colors relative ${
                activeTab === "menu" ? "text-em-700 font-black" : "text-ink/65 hover:text-black"
              }`}
            >
              {activeTab === "menu" && (
                <span className="absolute -top-1.5 w-8 h-1 bg-em-700 rounded-full" />
              )}
              <Menu size={20} className={activeTab === "menu" ? "stroke-[2.5]" : "stroke-[1.8]"} />
              <span className="text-[10px] tracking-tight">{isBn ? "Dwumadie Ahodoɔ" : "Menu"}</span>
            </button>
          </nav>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 6. MODAL: PRODUCT DETAIL / QUICK VIEW (PRODUCT DETAIL SHEET)   */}
      {/* ========================================================================= */}
      {quickViewProduct && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl flex flex-col relative border border-nv-200">
            {/* Close button */}
            <button
              onClick={() => setQuickViewProduct(null)}
              className="absolute top-3 right-3 w-8 h-8 rounded-full bg-nv-100 hover:bg-nv-200 text-ink/75 flex items-center justify-center z-10 cursor-pointer"
            >
              <X size={18} />
            </button>

            <div className="p-4 sm:p-6 space-y-4">
              {/* Product Category & Brand */}
              <div className="text-xs text-ink/55 uppercase tracking-wider font-bold">
                {quickViewProduct.brand || settings.shopName} • {quickViewProduct.category}
              </div>

              {/* Product Big Title */}
              <h3 className="text-base sm:text-lg font-bold text-ink leading-snug">
                {isBn ? quickViewProduct.nameBn || quickViewProduct.name : quickViewProduct.name}
              </h3>

              {/* Star rating */}
              {showRatings && (
                <div className="flex items-center gap-2 text-xs">
                  <div className="flex text-em-600">
                    {[1, 2, 3, 4, 5].map(n => (
                      <Star key={n} size={14} className="fill-em-600" />
                    ))}
                  </div>
                  <span className="text-ink/65">{tNum(ratings(quickViewProduct.id))} ratings</span>
                </div>
              )}

              {/* Product Big Image */}
              <div className="h-48 sm:h-56 bg-nv-50 rounded-xl flex items-center justify-center text-7xl relative shadow-inner overflow-hidden">
                {renderProductImage(quickViewProduct.image, "text-7xl")}
                {storefront.featuredProductIds.includes(quickViewProduct.id) && (
                  <div className="absolute top-2 left-2 bg-em-900 text-white text-[10px] font-black px-2 py-0.5 rounded">
                    Store's Choice
                  </div>
                )}
              </div>

              {/* Price Block */}
              <div className="bg-nv-50 p-3.5 rounded-xl border border-nv-200 space-y-1">
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-black text-ink">
                    {formatTaka(quickViewProduct.sellPrice)}
                  </span>
                </div>
                <div className="text-xs text-ink/75 pt-1 flex items-center gap-1 font-medium">
                  <Truck size={14} className="text-em-700" />
                  <span>{isBn ? "Wobɛtumi anya FREE Express Delivery" : "Eligible for FREE Express Delivery"}</span>
                </div>
              </div>

              {/* Stock status */}
              <div className="text-xs">
                {quickViewProduct.stock > 0 ? (
                  <span className="text-em-700 font-bold text-sm">
                    {isBn ? "Ɛwɔ Hɔ - Tɔ seesei ma delivery ntɛm" : "In Stock - Order now for fast delivery"}
                  </span>
                ) : (
                  <span className="text-ink font-bold">
                    {isBn ? "Seesei nnoɔma no asa wɔ akorae" : "Currently out of stock"}
                  </span>
                )}
              </div>

              {/* Buttons: Add to Cart (Yellow) and Buy Now (Orange) */}
              <div className="space-y-2 pt-2">
                <button
                  onClick={() => {
                    addToCart(quickViewProduct, 1);
                    setQuickViewProduct(null);
                  }}
                  className="w-full py-3 bg-em-300 hover:bg-em-400 active:bg-em-400 text-ink font-bold text-sm rounded-full border border-em-400 shadow-xs cursor-pointer"
                >
                  {isBn ? "Fa Gu Kɛntɛn Mu" : "Add to Cart"}
                </button>

                <button
                  onClick={() => {
                    addToCart(quickViewProduct, 1);
                    setQuickViewProduct(null);
                    openCheckout();
                  }}
                  className="w-full py-3 bg-em-400 hover:bg-em-500 active:bg-em-500 text-ink font-bold text-sm rounded-full border border-em-500 shadow-xs cursor-pointer"
                >
                  {isBn ? "Tɔ Seesei Ara" : "Buy Now"}
                </button>
              </div>

              {/* Secure transaction guarantee */}
              <div className="text-[11px] text-ink/55 text-center flex items-center justify-center gap-1 pt-1">
                <ShieldCheck size={14} className="text-ink/40" />
                <span>
                  {isBn ? "Ahobammbɔ" : "Secure transaction"}
                  {storefront.allowCOD ? (isBn ? " • Sika Pɔtee Delivery Akyi" : " • Cash on Delivery") : ""}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 7. MODAL: LOCATION SELECTOR ("CHOOSE YOUR LOCATION")           */}
      {/* ========================================================================= */}
      {isLocationModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl max-w-sm w-full p-4 space-y-3 shadow-2xl border border-nv-200">
            <div className="flex items-center justify-between pb-2 border-b border-nv-200">
              <h3 className="text-sm font-extrabold text-ink flex items-center gap-1.5">
                <MapPin size={16} className="text-em-700" />
                <span>{isBn ? "Paw wo beaeɛ" : "Choose your location"}</span>
              </h3>
              <button onClick={() => setIsLocationModalOpen(false)} className="text-ink/40 hover:text-black">
                <X size={16} />
              </button>
            </div>

            <p className="text-xs text-ink/65">
              {isBn ? "Paw wo beaeɛ na hunu delivery ntɛmntɛm ne sɛdeɛ ɛwɔ hɔ:" : "Select your area to see accurate delivery speed and availability:"}
            </p>

            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {[
                { name: "Osu / Oxford Street, Accra", time: "30 mins" },
                { name: "East Legon, Accra", time: "40 mins" },
                { name: "Airport Residential, Accra", time: "35 mins" },
                { name: "Cantonments / Labone, Accra", time: "30 mins" },
                { name: "Spintex Road, Accra", time: "45 mins" },
                { name: "Tema Community 1 & 2", time: "50 mins" },
                { name: "Adum Central, Kumasi", time: "45 mins" },
                { name: "Bantama High Street, Kumasi", time: "50 mins" },
              ].map(loc => (
                <button
                  key={loc.name}
                  onClick={() => {
                    setSelectedLocation(loc.name);
                    setCheckoutArea(loc.name);
                    setCustomer(c => ({ ...c, area: loc.name }));
                    setIsLocationModalOpen(false);
                    toast({ type: "success", title: `${isBn ? "Beaeɛ" : "Location"}: ${loc.name}` });
                  }}
                  className={`w-full p-2.5 rounded-lg border text-left flex items-center justify-between text-xs transition-colors cursor-pointer ${
                    selectedLocation === loc.name
                      ? "bg-em-50 border-em-700 font-bold text-em-700"
                      : "bg-nv-50 border-nv-200 hover:bg-nv-100 text-ink"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <MapPin size={13} />
                    <span>{loc.name}</span>
                  </div>
                  <span className="text-[10px] text-ink/55 font-mono">{loc.time}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 8. MODAL: EDIT CUSTOMER PROFILE                                            */}
      {/* ========================================================================= */}
      {isEditProfileOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl border border-nv-200">
            <div className="flex items-center justify-between pb-2 border-b border-nv-200">
              <h3 className="text-sm font-extrabold text-ink">
                {isBn ? "Sesa Otɔfoɔ Ho Nsɛm" : "Edit Customer Profile"}
              </h3>
              <button onClick={() => setIsEditProfileOpen(false)} className="text-ink/40 hover:text-black">
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-ink/75 block mb-1">
                  {isBn ? "Wo Din" : "Your Name"}
                </label>
                <input
                  type="text"
                  value={tempProfileName}
                  onChange={e => setTempProfileName(e.target.value)}
                  className="w-full text-xs p-2 rounded-lg border border-nv-300 outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-ink/75 block mb-1">
                  {isBn ? "Telefon Nɔma" : "Phone Number"}
                </label>
                <input
                  type="tel"
                  value={tempProfilePhone}
                  onChange={e => setTempProfilePhone(e.target.value)}
                  className="w-full text-xs p-2 rounded-lg border border-nv-300 outline-none font-mono"
                />
              </div>

              <button
                onClick={() => {
                  if (tempProfileName.trim() && tempProfilePhone.trim()) {
                    setCustomer(c => ({
                      ...c,
                      name: tempProfileName.trim(),
                      phone: tempProfilePhone.trim(),
                      isRegistered: true,
                    }));
                    setCheckoutName(tempProfileName.trim());
                    setCheckoutPhone(tempProfilePhone.trim());
                    setIsEditProfileOpen(false);
                    toast({ type: "success", title: isBn ? "Wo ho nsɛm ayɛ foforɔ" : "Profile updated" });
                  }
                }}
                className="w-full py-2.5 bg-em-300 hover:bg-em-400 text-ink font-bold text-xs rounded-full border border-em-400 shadow-xs cursor-pointer"
              >
                {isBn ? "Kora Nsesaeɛ So" : "Save Changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 9. MODAL: CAMERA / VOICE SEARCH SIMULATION (FEATURE)           */}
      {/* ========================================================================= */}
      {isMediaSearchOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 text-center space-y-4 shadow-2xl">
            <div className="w-16 h-16 rounded-full bg-em-100 text-em-700 flex items-center justify-center mx-auto text-2xl">
              {isMediaSearchOpen === "camera" ? <Camera size={28} /> : <Mic size={28} />}
            </div>

            <div>
              <h3 className="text-sm font-extrabold text-ink">
                {isMediaSearchOpen === "camera"
                  ? (isBn ? "Mfonyin Nhwehwɛmu" : "Search by photo")
                  : (isBn ? "Nne So Nhwehwɛmu" : "Search by voice")}
              </h3>
              <p className="text-xs text-ink/55 mt-1">
                {isMediaSearchOpen === "camera"
                  ? (isBn ? "Kyerɛ mfonyintwafoɔ kɔ nnoɔma anaa barcode so na hwehwɛ ntɛm" : "Point camera at an item or barcode to search instantly")
                  : (isBn ? "Ka: 'Frytol ngoo' anaa 'Ɛmo'..." : "Say: 'Sunflower cooking oil' or 'Rice'...")}
              </p>
            </div>

            <div className="p-3 bg-nv-100 rounded-lg text-xs font-mono text-ink/75">
              {isMediaSearchOpen === "camera" ? "Scanning active..." : "Listening..."}
            </div>

            <button
              onClick={() => setIsMediaSearchOpen(null)}
              className="w-full py-2 bg-nv-200 hover:bg-nv-300 text-ink font-bold text-xs rounded-full cursor-pointer"
            >
              {isBn ? "To Mu" : "Close"}
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 10. MODAL: 3-STEP GUEST CHECKOUT                             */}
      {/* ========================================================================= */}
      {isCheckoutOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[92vh] overflow-y-auto shadow-2xl flex flex-col border border-nv-200">
            {/* Modal Header */}
            <div className="p-4 bg-em-900 text-white flex items-center justify-between sticky top-0 z-10">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded bg-em-300 text-black font-black text-xs flex items-center justify-center">
                  🛒
                </div>
                <h3 className="font-extrabold text-sm">
                  {checkoutStep === "details"
                    ? (isBn ? "Tua Ka" : "Checkout")
                    : (isBn ? "Order No Ayɛ Yie Pɛpɛɛpɛ!" : "Order Placed Successfully!")}
                </h3>
              </div>
              <button
                onClick={closeCheckout}
                className="text-em-200 hover:text-white p-1 rounded cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {checkoutStep === "details" ? (
              <div className="p-4 sm:p-6 space-y-4">
                {/* Zero-signup notice */}
                <div className="flex items-center gap-1.5 text-xs text-em-800 bg-em-50 p-2 rounded-lg border border-em-200 font-medium">
                  <CheckCircle size={14} className="text-em-600 flex-shrink-0" />
                  <span>{isBn ? "Wonhia sign-up biara: Hyehyɛ address na hyɛ ntɔdeɛ aseɛ ntɛm." : "Zero Sign-up: Enter address & place your order instantly."}</span>
                </div>

                {/* Step 1: Shipping Address */}
                <div className="space-y-2">
                  <div className="text-xs font-black uppercase text-ink/55 tracking-wider flex items-center gap-1">
                    <span className="w-4 h-4 rounded-full bg-em-300 text-black text-[10px] font-bold flex items-center justify-center">1</span>
                    <span>{isBn ? "1. Delivery Beaeɛ" : "1. Shipping Address"}</span>
                  </div>

                  <div className="space-y-2">
                    <div>
                      <label className="text-[11px] font-bold text-ink/75 block mb-0.5">
                        {isBn ? "Wo Din Nyinaa" : "Your Full Name"} *
                      </label>
                      <input
                        type="text"
                        value={checkoutName}
                        onChange={e => setCheckoutName(e.target.value)}
                        placeholder="Kofi Mensah"
                        className="w-full text-xs p-2 rounded-lg border border-nv-300 focus:border-em-500 outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-ink/75 block mb-0.5">
                        {isBn ? "Mobile Telefon Nɔma" : "Mobile Phone Number"} *
                      </label>
                      <input
                        type="tel"
                        value={checkoutPhone}
                        onChange={e => setCheckoutPhone(e.target.value)}
                        placeholder="024 123 4567"
                        className="w-full text-xs p-2 rounded-lg border border-nv-300 focus:border-em-500 outline-none font-mono"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-ink/75 block mb-0.5">
                        {isBn ? "Tempɔn Address / Ofie / Kube" : "Street Address / House / Road"} *
                      </label>
                      <input
                        type="text"
                        value={checkoutAddress}
                        onChange={e => setCheckoutAddress(e.target.value)}
                        placeholder={isBn ? "Ofie Nɔma, Tempɔn, Beaeɛ" : "House #, Road #, Flat #"}
                        className="w-full text-xs p-2 rounded-lg border border-nv-300 focus:border-em-500 outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-ink/75 block mb-0.5">
                        {isBn ? "Mmantam & Kuropɔn" : "Area & City"}
                      </label>
                      <select
                        value={checkoutArea}
                        onChange={e => setCheckoutArea(e.target.value)}
                        className="w-full text-xs p-2 rounded-lg border border-nv-300 focus:border-em-500 outline-none bg-white cursor-pointer"
                      >
                        <option value="Osu / Oxford Street, Accra">Osu / Oxford Street, Accra</option>
                        <option value="East Legon, Accra">East Legon, Accra</option>
                        <option value="Airport Residential, Accra">Airport Residential, Accra</option>
                        <option value="Cantonments / Labone, Accra">Cantonments / Labone, Accra</option>
                        <option value="Spintex Road, Accra">Spintex Road, Accra</option>
                        <option value="Tema Community 1 & 2">Tema Community 1 & 2</option>
                        <option value="Adum Central, Kumasi">Adum Central, Kumasi</option>
                        <option value="Bantama, Kumasi">Bantama, Kumasi</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Step 2: Payment Method */}
                <div className="space-y-2 pt-2 border-t border-nv-200">
                  <div className="text-xs font-black uppercase text-ink/55 tracking-wider flex items-center gap-1">
                    <span className="w-4 h-4 rounded-full bg-em-300 text-black text-[10px] font-bold flex items-center justify-center">2</span>
                    <span>{isBn ? "2. Kwan a Wobɛfa So Atua" : "2. Payment Method"}</span>
                  </div>

                  <div className="space-y-1.5">
                    {/* COD Option */}
                    {storefront.allowCOD && (
                      <label
                        onClick={() => setPaymentMethod("cod")}
                        className={`p-2.5 rounded-lg border flex items-center justify-between text-xs cursor-pointer transition-colors ${
                          paymentMethod === "cod"
                            ? "bg-em-50/50 border-em-500 text-ink font-bold"
                            : "bg-white border-nv-200 text-ink/75 hover:bg-nv-50"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="payment"
                            checked={paymentMethod === "cod"}
                            onChange={() => setPaymentMethod("cod")}
                            className="accent-em-600"
                          />
                          <span>{isBn ? "Sika Pɔtee Delivery Akyi (COD)" : "Cash on Delivery (COD)"}</span>
                        </div>
                        <span className="text-[10px] bg-nv-100 px-1.5 py-0.5 rounded font-normal">Pay cash</span>
                      </label>
                    )}

                    {/* MTN MoMo / Mobile Money Option */}
                    <label
                      onClick={() => setPaymentMethod("bkash")}
                      className={`p-2.5 rounded-lg border flex items-center justify-between text-xs cursor-pointer transition-colors ${
                        paymentMethod === "bkash"
                          ? "bg-em-50/50 border-em-500 text-ink font-bold"
                          : "bg-white border-nv-200 text-ink/75 hover:bg-nv-50"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="payment"
                          checked={paymentMethod === "bkash"}
                          onChange={() => setPaymentMethod("bkash")}
                          className="accent-em-600"
                        />
                        <span>{isBn ? "MTN MoMo / Telecel Cash" : "MTN MoMo / Telecel Cash"}</span>
                      </div>
                      <span className="text-[10px] bg-em-100 text-ink px-1.5 py-0.5 rounded font-bold">Instant</span>
                    </label>

                    {/* WhatsApp Direct Option */}
                    {storefront.showWhatsAppButton && (
                      <label
                        onClick={() => setPaymentMethod("whatsapp")}
                        className={`p-2.5 rounded-lg border flex items-center justify-between text-xs cursor-pointer transition-colors ${
                          paymentMethod === "whatsapp"
                            ? "bg-em-50/50 border-em-500 text-ink font-bold"
                            : "bg-white border-nv-200 text-ink/75 hover:bg-nv-50"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="payment"
                            checked={paymentMethod === "whatsapp"}
                            onChange={() => setPaymentMethod("whatsapp")}
                            className="accent-em-600"
                          />
                          <span>{isBn ? "Si So Dua wɔ WhatsApp Nkɔmmɔ Mu" : "Confirm via WhatsApp Chat"}</span>
                        </div>
                        <span className="text-[10px] bg-em-100 text-em-800 px-1.5 py-0.5 rounded font-bold">1-Click</span>
                      </label>
                    )}
                  </div>
                </div>

                {/* Step 3: Order Summary */}
                <div className="space-y-1.5 pt-2 border-t border-nv-200 text-xs">
                  <div className="flex justify-between text-ink/65">
                    <span>{isBn ? "Nnoɔma Nyinaa:" : "Items Total:"}</span>
                    <span>{formatTaka(subtotal)}</span>
                  </div>

                  <div className="flex justify-between text-ink/65">
                    <span>{isBn ? "Delivery Ka:" : "Delivery Fee:"}</span>
                    <span>{deliveryFee === 0 ? <strong className="text-em-700">FREE</strong> : formatTaka(deliveryFee)}</span>
                  </div>

                  {couponDiscount > 0 && (
                    <div className="flex justify-between text-ink font-bold">
                      <span>{isBn ? "Boɔ So Teɛ:" : "Promo Discount:"}</span>
                      <span>-{formatTaka(couponDiscount)}</span>
                    </div>
                  )}

                  <div className="flex justify-between text-sm font-black text-ink pt-1 border-t border-nv-200">
                    <span>{isBn ? "Order Nyinaa:" : "Order Total:"}</span>
                    <span className="text-base text-ink">{formatTaka(grandTotal)}</span>
                  </div>
                </div>

                {/* Yellow Big Order Button */}
                <button
                  onClick={handlePlaceOrder}
                  className="w-full py-3.5 bg-em-300 hover:bg-em-400 active:bg-em-400 text-ink font-bold text-sm rounded-full border border-em-400 shadow-md transition-transform active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                >
                  <ShieldCheck size={16} />
                  <span>{isBn ? "Hyɛ Wo Ntɔdeɛ Aseɛ" : "Place order"} · {formatTaka(grandTotal)}</span>
                </button>
              </div>
            ) : (
              /* Success Screen */
              <div className="p-6 text-center space-y-4">
                <div className="w-16 h-16 rounded-full bg-em-100 text-em-600 flex items-center justify-center mx-auto">
                  <CheckCircle size={36} />
                </div>

                <div>
                  <h3 className="text-lg font-black text-ink">
                    {isBn ? "Ntɔdeɛ no akɔ, medaase!" : "Order placed, thank you!"}
                  </h3>
                  <p className="text-xs text-ink/55 mt-1">
                    {isBn ? `Ntɔdeɛ ${orderId}` : `Order ${orderId}`}
                  </p>
                </div>

                {/* What happens next */}
                <div className="bg-nv-50 p-4 rounded-xl border border-nv-200 space-y-3 text-left text-xs">
                  <div className="font-bold text-ink/75">{isBn ? "Delivery Gyinabea:" : "Delivery status:"}</div>
                  <div className="space-y-2 font-medium">
                    <div className="flex items-center gap-2 text-em-700 font-bold">
                      <span className="w-2.5 h-2.5 rounded-full bg-em-600" />
                      <span>{isBn ? "Wɔagye ntɔdeɛ no" : "Order received"}</span>
                    </div>
                    <div className="flex items-center gap-2 text-ink/40">
                      <span className="w-2.5 h-2.5 rounded-full bg-nv-300" />
                      <span>{isBn ? `Ɛrehyehyɛ wɔ ${settings.shopName}` : `Packing at ${settings.shopName}`}</span>
                    </div>
                    <div className="flex items-center gap-2 text-ink/40">
                      <span className="w-2.5 h-2.5 rounded-full bg-nv-300" />
                      <span>{isBn ? "Ɛrekɔ delivery" : "Out for delivery"}</span>
                    </div>
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      closeCheckout();
                      setActiveTab("you");
                    }}
                    className="flex-1 py-2.5 bg-nv-100 hover:bg-nv-200 text-ink font-bold text-xs rounded-full border border-nv-300 cursor-pointer"
                  >
                    {isBn ? "Hwɛ Wɔ Wo Ntɔdeɛ Mu" : "View in Your Orders"}
                  </button>
                  <button
                    onClick={() => {
                      closeCheckout();
                      setActiveTab("home");
                    }}
                    className="flex-1 py-2.5 bg-em-300 hover:bg-em-400 text-ink font-bold text-xs rounded-full border border-em-400 cursor-pointer"
                  >
                    {isBn ? "Toa Ntɔdeɛ So" : "Continue Shopping"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
